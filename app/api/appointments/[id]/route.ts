import { Types } from "mongoose";
import Appointment from "@/models/Appointment";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { requireApprovedDoctor } from "@/lib/doctor-auth";
import { fail, isDuplicateKey, json, serverError } from "@/lib/http";
import { toAppointmentDTO } from "@/lib/dto";
import {
  STATUS_CODE,
  isISODate,
  isTime,
  type AppointmentStatus,
  type AppointmentStatusCode,
} from "@/lib/appointments";
import { getScheduleOf, slotsForDate } from "@/lib/schedule";
import Notification from "@/models/Notification";
import { emitBroadcast, emitToUser } from "@/lib/realtime";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

type Body = {
  date?: string;
  time?: string;
  reason?: string;
  status?: AppointmentStatus;
  notes?: string;
  cancelReason?: string;
};

type Ctx = { params: Promise<{ id: string }> };

// Transitions autorisées pour le médecin
const DOCTOR_TRANSITIONS: Record<AppointmentStatusCode, AppointmentStatusCode[]> = {
  PENDING: ["ACCEPTED", "REFUSED", "CANCELLED"],
  ACCEPTED: ["DONE", "CANCELLED"],
  REFUSED: [],
  CANCELLED: [],
  DONE: [],
};

export async function GET(req: Request, { params }: Ctx) {
  const auth = await requireUser(req, ["PATIENT", "DOCTOR"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const { id } = await params;
    if (!Types.ObjectId.isValid(id)) return fail(404, "Rendez-vous introuvable.");

    await connectDB();
    const filter =
      user.role === "DOCTOR"
        ? { _id: id, doctorId: user.id }
        : { _id: id, patientId: user.id };
    const appt = await Appointment.findOne(filter).lean();
    if (!appt) return fail(404, "Rendez-vous introuvable.");
    return json(toAppointmentDTO(appt));
  } catch (e) {
    return serverError(e);
  }
}

export async function PATCH(req: Request, context: Ctx) {
  return updateAppointment(req, context);
}

/** Soft-delete: un rendez-vous annulé reste consultable dans l'historique. */
export async function DELETE(req: Request, context: Ctx) {
  return updateAppointment(req, context, true);
}

async function updateAppointment(req: Request, { params }: Ctx, deleting = false) {
  const auth = await requireUser(req, ["PATIENT", "DOCTOR"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  // Si l'utilisateur agit en tant que médecin, il doit être approuvé.
  if (user.role === "DOCTOR") {
    const doctorAuth = await requireApprovedDoctor(req);
    if (doctorAuth.error) return doctorAuth.error;
  }

  try {
    const { id } = await params;
    if (!Types.ObjectId.isValid(id)) return fail(404, "Rendez-vous introuvable.");

    const body: Body = deleting
      ? {
          ...(req.body ? ((await req.json()) as Body) : {}),
          status: "Annulé",
        }
      : ((await req.json()) as Body);
    await connectDB();

    const appt = await Appointment.findById(id);
    const mine =
      appt && String(user.role === "DOCTOR" ? appt.doctorId : appt.patientId) === user.id;
    if (!appt || !mine) return fail(404, "Rendez-vous introuvable.");

    const requested = body.status ? STATUS_CODE[body.status] : undefined;
    if (body.status && !requested) return fail(400, "Statut invalide.");

    if (user.role === "PATIENT") {
      if (!["PENDING", "ACCEPTED"].includes(appt.status))
        return fail(409, "Ce rendez-vous est clôturé.");
      if (body.notes !== undefined) return fail(403, "Les notes sont réservées au médecin.");

      if (requested) {
        if (requested !== "CANCELLED")
          return fail(403, "Un patient peut seulement annuler son rendez-vous.");
        const why = body.cancelReason?.trim() ?? "";
        if (why.length > 500) return fail(400, "Motif trop long (500 caractères).");
        appt.status = "CANCELLED";
        if (why) appt.cancelReason = why;
      } else {
        const date = body.date ?? appt.date;
        const time = body.time ?? appt.time;
        const reason = (body.reason ?? appt.reason).trim();

        if (!isISODate(date)) return fail(400, "Date invalide.");
        if (!isTime(time)) return fail(400, "Heure invalide.");
        if (reason.length < 5 || reason.length > 500)
          return fail(400, "Le motif doit contenir entre 5 et 500 caractères.");

        const moved = date !== appt.date || time !== appt.time;
        if (moved) {
          const today = new Date();
          const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
          if (date < todayIso) return fail(400, "Cette date est passée.");
          if (date === todayIso) {
            const nowMinutes = today.getHours() * 60 + today.getMinutes();
            const [hour, minute] = time.split(":").map(Number);
            if (hour * 60 + minute <= nowMinutes)
              return fail(400, "Cette heure est déjà passée.");
          }
          const profile = await DoctorProfile.findOne({
            userId: appt.doctorId,
            verificationStatus: "APPROVED",
            verified: true,
          }).lean();
          if (!profile || !slotsForDate(getScheduleOf(profile), date).includes(time))
            return fail(400, "Ce créneau n'est pas proposé par ce médecin ce jour-là.");
          if (appt.status === "ACCEPTED") appt.status = "PENDING";
        }
        appt.date = date;
        appt.time = time;
        appt.reason = reason;
      }
    } else {
      if (body.date !== undefined || body.time !== undefined || body.reason !== undefined)
        return fail(403, "Le médecin ne modifie pas l'horaire ni le motif.");

      if (requested) {
        if (!DOCTOR_TRANSITIONS[appt.status].includes(requested))
          return fail(409, "Changement de statut impossible depuis l'état actuel.");
        appt.status = requested;
      }
      if (body.notes !== undefined) {
        if (!["ACCEPTED", "DONE"].includes(appt.status))
          return fail(409, "Les notes sont possibles après acceptation du rendez-vous.");
        if (body.notes.length > 2000) return fail(400, "Note trop longue (2000 caractères).");
        appt.notes = body.notes;
      }
    }

    try {
      await appt.save();
    } catch (e) {
      if (isDuplicateKey(e)) return fail(409, "Ce créneau est déjà réservé.");
      throw e;
    }

    if (["REFUSED", "CANCELLED", "DONE"].includes(appt.status)) {
      emitBroadcast("availability:updated", {
        doctorId: String(appt.doctorId),
        date: appt.date,
        time: appt.time,
        state: "AVAILABLE",
      });
    }

    let notificationRecipient: string | null = null;
    let notificationType:
      | "APPOINTMENT_ACCEPTED"
      | "APPOINTMENT_REFUSED"
      | "APPOINTMENT_CANCELLED"
      | null = null;
    let notificationTitle = "";
    let notificationMessage = "";

    if (user.role === "PATIENT" && appt.status === "CANCELLED") {
      notificationRecipient = String(appt.doctorId);
      notificationType = "APPOINTMENT_CANCELLED";
      notificationTitle = "Rendez-vous annulé";
      notificationMessage = `${user.name} a annulé le rendez-vous du ${appt.date} à ${appt.time}.`;
    } else if (user.role === "DOCTOR") {
      if (appt.status === "ACCEPTED") {
        notificationRecipient = String(appt.patientId);
        notificationType = "APPOINTMENT_ACCEPTED";
        notificationTitle = "Rendez-vous confirmé";
        notificationMessage = `Votre rendez-vous du ${appt.date} à ${appt.time} avec ${appt.doctorName} est confirmé.`;
      } else if (appt.status === "REFUSED") {
        notificationRecipient = String(appt.patientId);
        notificationType = "APPOINTMENT_REFUSED";
        notificationTitle = "Rendez-vous refusé";
        notificationMessage = `Votre demande de rendez-vous du ${appt.date} à ${appt.time} a été refusée.`;
      } else if (requested === "CANCELLED") {
        notificationRecipient = String(appt.patientId);
        notificationType = "APPOINTMENT_CANCELLED";
        notificationTitle = "Rendez-vous annulé";
        notificationMessage = `Votre rendez-vous du ${appt.date} à ${appt.time} a été annulé par le médecin.`;
      }
    }

    if (notificationRecipient && notificationType) {
      const notification = await Notification.create({
        userId: notificationRecipient,
        type: notificationType,
        title: notificationTitle,
        message: notificationMessage,
        data: { appointmentId: String(appt._id) },
      });
      emitToUser(notificationRecipient, "notification:new", {
        id: String(notification._id),
        userId: notificationRecipient,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        data: notification.data,
        read: false,
        createdAt: notification.createdAt,
        updatedAt: notification.updatedAt,
      });
    }

    return json(toAppointmentDTO(appt.toObject()));
  } catch (e) {
    return serverError(e);
  }
}

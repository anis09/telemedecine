import { Types } from "mongoose";
import Appointment from "@/models/Appointment";
import DoctorProfile from "@/models/DoctorProfile";
import UserModel from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { fail, isDuplicateKey, json, serverError } from "@/lib/http";
import { toAppointmentDTO } from "@/lib/dto";
import { isISODate, isTime, type NewAppointment } from "@/lib/appointments";
import { getScheduleOf, slotsForDate } from "@/lib/schedule";
import Notification from "@/models/Notification";
import { emitBroadcast, emitToUser } from "@/lib/realtime";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

/** Patient : ses rendez-vous. Médecin : ceux pris chez lui. */
export async function GET(req: Request) {
  const auth = await requireUser(req, ["PATIENT", "DOCTOR"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    await connectDB();
    const filter =
      user.role === "DOCTOR" ? { doctorId: user.id } : { patientId: user.id };
    const list = await Appointment.find(filter).sort({ date: -1, time: -1 }).lean();
    return json(list.map(toAppointmentDTO));
  } catch (e) {
    return serverError(e);
  }
}

/** Création : réservée au patient. */
export async function POST(req: Request) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireUser(req, ["PATIENT"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const body = (await req.json()) as Partial<NewAppointment>;
    const reason = body.reason?.trim() ?? "";

    if (!body.doctorId || !Types.ObjectId.isValid(body.doctorId))
      return fail(400, "Médecin invalide.");
    if (!isISODate(body.date)) return fail(400, "Date invalide.");
    if (!isTime(body.time)) return fail(400, "Heure invalide.");
    if (reason.length < 5 || reason.length > 500)
      return fail(400, "Le motif doit contenir entre 5 et 500 caractères.");

    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    if (body.date < todayIso) return fail(400, "Cette date est passée.");
    if (body.date === todayIso) {
      const nowMinutes = today.getHours() * 60 + today.getMinutes();
      const [hour, minute] = body.time.split(":").map(Number);
      if (hour * 60 + minute <= nowMinutes)
        return fail(400, "Cette heure est déjà passée.");
    }

    await connectDB();
    const [profile, doctor] = await Promise.all([
      DoctorProfile.findOne({
        userId: body.doctorId,
        verificationStatus: "APPROVED",
      }).lean(),
      UserModel.findOne({ _id: body.doctorId, role: "DOCTOR", isActive: true })
        .select("name")
        .lean(),
    ]);
    if (!profile || !doctor) return fail(404, "Médecin introuvable.");
    if (!slotsForDate(getScheduleOf(profile), body.date).includes(body.time))
      return fail(400, "Ce créneau n'est pas proposé par ce médecin ce jour-là.");

    try {
      const created = await Appointment.create({
        patientId: user.id,
        patientName: user.name,
        doctorId: body.doctorId,
        doctorName: doctor.name,
        specialty: profile.specialty,
        date: body.date,
        time: body.time,
        reason,
        price: profile.price,
      });
      const notification = await Notification.create({
        userId: body.doctorId,
        type: "APPOINTMENT_REQUEST",
        title: "Nouvelle demande de rendez-vous",
        message: `${user.name} a demandé un rendez-vous le ${body.date} à ${body.time}.`,
        data: { appointmentId: String(created._id) },
      });
      emitToUser(body.doctorId, "notification:new", {
        id: String(notification._id),
        userId: body.doctorId,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        data: notification.data,
        read: false,
        createdAt: notification.createdAt,
        updatedAt: notification.updatedAt,
      });
      emitBroadcast("availability:updated", {
        doctorId: body.doctorId,
        date: body.date,
        time: body.time,
        state: "BOOKED",
      });
      return json(toAppointmentDTO(created.toObject()), 201);
    } catch (e) {
      if (isDuplicateKey(e)) return fail(409, "Ce créneau vient d'être réservé. Choisissez-en un autre.");
      throw e;
    }
  } catch (e) {
    return serverError(e);
  }
}

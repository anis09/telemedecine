import { NextRequest } from "next/server";
import Appointment from "@/models/Appointment";
import Notification from "@/models/Notification";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { fail, json, serverError } from "@/lib/http";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";
import { logAuthEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";
import { emitToUser } from "@/lib/realtime";

/**
 * PATCH /api/admin/appointments/[id]
 * Annule ou modifie un rendez-vous (admin uniquement, CSRF protégé).
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;
  const adminUser = auth.user;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const { id } = await params;
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return fail(400, "Identifiant de rendez-vous invalide.");
    }

    const body = await req.json();
    const { status, cancelReason, date, time, reason } = body;

    await connectDB();

    const appt = await Appointment.findById(id);
    if (!appt) return fail(404, "Rendez-vous introuvable.");

    const updates: Record<string, unknown> = {};
    const changes: string[] = [];

    if (status !== undefined && ["PENDING", "ACCEPTED", "REFUSED", "CANCELLED", "DONE"].includes(status)) {
      if (status !== appt.status) {
        updates.status = status;
        changes.push(`statut: ${appt.status} → ${status}`);
      }
    }

    if (cancelReason !== undefined) {
      updates.cancelReason = cancelReason.trim() || undefined;
      changes.push("motif d'annulation");
    }

    if (date !== undefined) {
      updates.date = date;
      changes.push(`date: ${appt.date} → ${date}`);
    }

    if (time !== undefined) {
      updates.time = time;
      changes.push(`heure: ${appt.time} → ${time}`);
    }

    if (reason !== undefined) {
      updates.reason = reason.trim();
      changes.push("motif");
    }

    if (Object.keys(updates).length === 0) {
      return fail(400, "Aucune modification fournie.");
    }

    await Appointment.updateOne({ _id: id }, { $set: updates });

    await logAuthEvent({
      eventType: "ADMIN_ACTION",
      userId: String(appt.patientId),
      ip,
      userAgent,
      details: {
        adminId: adminUser.id,
        adminName: adminUser.name,
        action: "UPDATE_APPOINTMENT",
        appointmentId: id,
        changes,
      },
      success: true,
    });

    const notificationTitle = "Rendez-vous modifié par l'administration";
    const notificationMessage = `Votre rendez-vous du ${appt.date} à ${appt.time} a été modifié par l'administration.${changes.length ? " Changements : " + changes.join(", ") : ""}`;

    await Promise.all([
      (async () => {
        const n = await Notification.create({
          userId: appt.patientId,
          type: "APPOINTMENT_CANCELLED",
          title: notificationTitle,
          message: notificationMessage,
          data: { appointmentId: id },
        });
        emitToUser(String(appt.patientId), "notification:new", {
          id: String(n._id),
          userId: String(appt.patientId),
          type: n.type,
          title: n.title,
          message: n.message,
          data: n.data,
          read: false,
          createdAt: n.createdAt,
          updatedAt: n.updatedAt,
        });
      })(),
      (async () => {
        const n = await Notification.create({
          userId: appt.doctorId,
          type: "APPOINTMENT_CANCELLED",
          title: notificationTitle,
          message: notificationMessage,
          data: { appointmentId: id },
        });
        emitToUser(String(appt.doctorId), "notification:new", {
          id: String(n._id),
          userId: String(appt.doctorId),
          type: n.type,
          title: n.title,
          message: n.message,
          data: n.data,
          read: false,
          createdAt: n.createdAt,
          updatedAt: n.updatedAt,
        });
      })(),
    ]);

    return json({ message: "Rendez-vous mis à jour.", id, changes });
  } catch (e) {
    return serverError(e);
  }
}

/**
 * DELETE /api/admin/appointments/[id]
 * Annule un rendez-vous (admin uniquement, CSRF protégé).
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;
  const adminUser = auth.user;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const { id } = await params;
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return fail(400, "Identifiant de rendez-vous invalide.");
    }

    await connectDB();

    const appt = await Appointment.findById(id);
    if (!appt) return fail(404, "Rendez-vous introuvable.");

    if (appt.status === "CANCELLED") {
      return fail(409, "Ce rendez-vous est déjà annulé.");
    }

    await Appointment.updateOne({ _id: id }, { $set: { status: "CANCELLED" } });

    await logAuthEvent({
      eventType: "ADMIN_ACTION",
      userId: String(appt.patientId),
      ip,
      userAgent,
      details: {
        adminId: adminUser.id,
        adminName: adminUser.name,
        action: "CANCEL_APPOINTMENT",
        appointmentId: id,
        previousStatus: appt.status,
      },
      success: true,
    });

    for (const userId of [appt.patientId, appt.doctorId]) {
      const n = await Notification.create({
        userId,
        type: "APPOINTMENT_CANCELLED",
        title: "Rendez-vous annulé",
        message: `Votre rendez-vous du ${appt.date} à ${appt.time} avec ${appt.doctorName} a été annulé par l'administration.`,
        data: { appointmentId: id },
      });
      emitToUser(String(userId), "notification:new", {
        id: String(n._id),
        userId: String(userId),
        type: n.type,
        title: n.title,
        message: n.message,
        data: n.data,
        read: false,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      });
    }

    return json({ message: "Rendez-vous annulé.", id });
  } catch (e) {
    return serverError(e);
  }
}

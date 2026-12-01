import { NextRequest } from "next/server";
import FeedbackModel from "@/models/Feedback";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { fail, json, serverError } from "@/lib/http";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";
import { logAuthEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

type FeedbackStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

const NEXT_STATUS: Record<FeedbackStatus, FeedbackStatus | null> = {
  OPEN: "IN_PROGRESS",
  IN_PROGRESS: "RESOLVED",
  RESOLVED: "CLOSED",
  CLOSED: null,
};

/**
 * PATCH /api/admin/feedbacks/[id]
 * Met à jour le statut ou la réponse d'un feedback/réclamation (admin uniquement).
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
    const body = await req.json();
    const { status, response } = body;

    await connectDB();

    const feedback = await FeedbackModel.findOne({ clientId: id });
    if (!feedback) return fail(404, "Feedback introuvable.");

    const updates: Record<string, unknown> = {};
    const changes: string[] = [];

    if (status !== undefined && ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(status)) {
      if (status !== feedback.status) {
        const next = NEXT_STATUS[feedback.status as FeedbackStatus];
        if (next !== status) {
          return fail(409, `Transition de statut invalide : ${feedback.status} → ${status}.`);
        }
        updates.status = status;
        changes.push(`statut: ${feedback.status} → ${status}`);
      }
    }

    if (response !== undefined) {
      updates.response = response.trim();
      changes.push("réponse administrateur");
    }

    if (Object.keys(updates).length === 0) {
      return fail(400, "Aucune modification fournie.");
    }

    await FeedbackModel.updateOne({ clientId: id }, { $set: updates });

    await logAuthEvent({
      eventType: "ADMIN_ACTION",
      userId: String(feedback.userId),
      ip,
      userAgent,
      details: {
        adminId: adminUser.id,
        adminName: adminUser.name,
        action: "UPDATE_FEEDBACK",
        feedbackId: id,
        changes,
      },
      success: true,
    });

    return json({ message: "Feedback mis à jour.", id, changes });
  } catch (e) {
    return serverError(e);
  }
}

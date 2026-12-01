import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import Notification from "@/models/Notification";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { fail, json, serverError } from "@/lib/http";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";
import { logAuthEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";
import { emitToUser } from "@/lib/realtime";

/**
 * POST /api/admin/announcements
 * Envoie une annonce à tous les utilisateurs, à un rôle, ou à des utilisateurs sélectionnés.
 */
export async function POST(req: NextRequest) {
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;
  const adminUser = auth.user;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const body = await req.json();
    const { title, message, targetRole, targetUserIds, type = "SYSTEM" } = body;

    if (!title || !title.trim()) return fail(400, "Le titre est requis.");
    if (!message || !message.trim()) return fail(400, "Le message est requis.");
    if (!targetRole && (!targetUserIds || !Array.isArray(targetUserIds) || targetUserIds.length === 0)) {
      return fail(400, "Précisez un rôle cible ou des utilisateurs.");
    }

    await connectDB();

    let targetUsers: { _id: unknown; id: string }[] = [];

    if (targetRole && ["PATIENT", "DOCTOR", "ADMIN"].includes(targetRole)) {
      const users = await UserModel.find(
        { role: targetRole, isActive: true },
        { _id: 1 }
      ).lean();
      targetUsers = users.map((u) => ({ _id: u._id, id: String(u._id) }));
    } else if (targetUserIds && Array.isArray(targetUserIds)) {
      const validIds = targetUserIds.filter((id: unknown) =>
        typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id)
      );
      const users = await UserModel.find(
        { _id: { $in: validIds }, isActive: true },
        { _id: 1 }
      ).lean();
      targetUsers = users.map((u) => ({ _id: u._id, id: String(u._id) }));
    }

    if (targetUsers.length === 0) {
      return fail(404, "Aucun utilisateur cible trouvé.");
    }

    // Créer les notifications en batch
    const notifications = targetUsers.map((u) => ({
      userId: u._id,
      type,
      title: title.trim(),
      message: message.trim(),
      data: { announcement: true, sentBy: adminUser.id },
    }));

    const created = await Notification.insertMany(notifications);

    // Émettre en temps réel
    for (const n of created) {
      emitToUser(String(n.userId), "notification:new", {
        id: String(n._id),
        userId: String(n.userId),
        type: n.type,
        title: n.title,
        message: n.message,
        data: n.data,
        read: false,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      });
    }

    await logAuthEvent({
      eventType: "ADMIN_ACTION",
      userId: adminUser.id,
      ip,
      userAgent,
      details: {
        adminId: adminUser.id,
        adminName: adminUser.name,
        action: "SEND_ANNOUNCEMENT",
        title: title.trim(),
        targetRole,
        targetUserCount: targetUsers.length,
      },
      success: true,
    });

    return json({
      message: "Annonce envoyée.",
      recipientCount: targetUsers.length,
    }, 201);
  } catch (e) {
    return serverError(e);
  }
}

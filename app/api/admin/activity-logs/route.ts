import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { json, serverError } from "@/lib/http";
import AuthAuditLog from "@/models/AuthAuditLog";
import UserModel from "@/models/User";

/**
 * GET /api/admin/activity-logs
 * Liste les logs d'activité administrative avec filtres et pagination (admin uniquement).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const eventType = searchParams.get("eventType");
  const userId = searchParams.get("userId");
  const page = Math.max(parseInt(searchParams.get("page") ?? "1", 10), 1);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") ?? "50", 10), 1), 200);

  try {
    await connectDB();

    const filter: Record<string, unknown> = {};
    if (eventType) filter.eventType = eventType;
    if (userId) filter.userId = userId;

    const [logs, total] = await Promise.all([
      AuthAuditLog.find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuthAuditLog.countDocuments(filter),
    ]);

    // Récupérer les noms des administrateurs pour les logs ADMIN_ACTION
    const adminIds = new Set<string>();
    for (const log of logs) {
      if (log.details?.adminId) adminIds.add(String(log.details.adminId));
    }
    const admins = await UserModel.find({ _id: { $in: Array.from(adminIds) } }, { name: 1 }).lean();
    const adminMap = new Map(admins.map((a) => [String(a._id), a.name]));

    return json({
      items: logs.map((log) => ({
        id: String(log._id),
        eventType: log.eventType,
        userId: log.userId ? String(log.userId) : undefined,
        email: log.email,
        ip: log.ip,
        userAgent: log.userAgent,
        details: log.details,
        timestamp: log.timestamp,
        success: log.success,
        errorMessage: log.errorMessage,
        adminName: log.details?.adminId ? adminMap.get(String(log.details.adminId)) || "Inconnu" : undefined,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (e) {
    return serverError(e);
  }
}

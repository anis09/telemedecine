import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { json, serverError } from "@/lib/http";
import AuthAuditLog from "@/models/AuthAuditLog";

/** Activité récente pour le tableau de bord admin. */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const limit = parseInt(searchParams.get("limit") ?? "10", 10);

  try {
    await connectDB();

    const logs = await AuthAuditLog.find()
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    const items = logs.map((log) => ({
      id: String(log._id),
      type: log.eventType === "LOGIN_SUCCESS" ? "LOGIN" :
            log.eventType === "REGISTER" ? "REGISTER" :
            log.eventType.startsWith("DOCTOR_VERIFICATION") ? "DOCTOR_VERIFICATION" : "ADMIN_ACTION",
      userName: log.email || "Inconnu",
      userEmail: log.email || "—",
      timestamp: log.timestamp.toISOString(),
      details: log.details ? JSON.stringify(log.details) : undefined,
    }));

    return json({ items });
  } catch (e) {
    return serverError(e);
  }
}
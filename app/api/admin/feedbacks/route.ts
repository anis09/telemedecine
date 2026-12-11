import { NextRequest } from "next/server";
import FeedbackModel from "@/models/Feedback";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { json, serverError } from "@/lib/http";

/**
 * GET /api/admin/feedbacks
 * Liste tous les feedbacks et réclamations avec filtres (admin uniquement).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const type = searchParams.get("type");
  const q = searchParams.get("q")?.trim();
  const page = Math.max(parseInt(searchParams.get("page") ?? "1", 10), 1);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") ?? "20", 10), 1), 100);

  try {
    await connectDB();

    const filter: Record<string, unknown> = {};
    if (status && ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(status)) {
      filter.status = status;
    }
    if (type && ["REVIEW", "COMPLAINT"].includes(type)) {
      filter.type = type;
    }
    if (q) {
      filter.$or = [
        { content: { $regex: q, $options: "i" } },
        { subject: { $regex: q, $options: "i" } },
        { userName: { $regex: q, $options: "i" } },
        { doctorName: { $regex: q, $options: "i" } },
      ];
    }

    const [items, total] = await Promise.all([
      FeedbackModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      FeedbackModel.countDocuments(filter),
    ]);

    return json({
      items: items.map((f) => ({
        id: f.clientId,
        userId: String(f.userId),
        userName: f.userName,
        doctorId: String(f.doctorId),
        doctorName: f.doctorName,
        appointmentId: String(f.appointmentId),
        type: f.type,
        rating: f.rating,
        subject: f.subject,
        content: f.content,
        response: f.response,
        status: f.status,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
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

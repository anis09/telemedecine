import { NextRequest } from "next/server";
import DoctorVerificationApplication from "@/models/DoctorVerificationApplication";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { json, serverError } from "@/lib/http";

/** Liste toutes les demandes de vérification médecin (admin uniquement). */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status");
  const page = parseInt(searchParams.get("page") ?? "1", 10);
  const limit = parseInt(searchParams.get("limit") ?? "20", 10);

  try {
    await connectDB();

    const filter: Record<string, unknown> = {};
    if (statusFilter && ["PENDING", "APPROVED", "REJECTED", "NEEDS_CORRECTION", "SUSPENDED"].includes(statusFilter)) {
      filter.status = statusFilter;
    }

    const [applications, total] = await Promise.all([
      DoctorVerificationApplication.find(filter)
        .populate("userId", "name email role isActive emailVerified")
        .populate("reviewedBy", "name email")
        .sort({ submittedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      DoctorVerificationApplication.countDocuments(filter),
    ]);

    const items = (applications as unknown as { _id: unknown; userId: { _id: unknown; name: string; email: string; role: string; isActive: boolean; emailVerified: boolean }; personalInfo: unknown; professionalInfo: unknown; documents: unknown[]; status: string; submittedAt: unknown; reviewedBy: { _id: unknown; name: string } | null; reviewedAt: unknown; rejectionReason: string | null; verificationHistory: unknown[]; createdAt: unknown; updatedAt: unknown }[]).map((a) => {
      const app = a;
      return {
        id: String(app._id),
        userId: String(app.userId._id),
        userName: app.userId.name,
        email: app.userId.email,
        userRole: app.userId.role,
        isActive: app.userId.isActive,
        emailVerified: app.userId.emailVerified,
        personalInfo: app.personalInfo,
        professionalInfo: app.professionalInfo,
        documents: (app.documents || []).map((d) => {
          const doc = d as { fileName: string; mimeType: string; size: number; uploadedAt: unknown; description: string };
          return {
            fileName: doc.fileName,
            mimeType: doc.mimeType,
            size: doc.size,
            uploadedAt: doc.uploadedAt,
            description: doc.description,
            // storagePath n'est jamais exposé publiquement
          };
        }),
        status: app.status,
        submittedAt: app.submittedAt,
        reviewedBy: app.reviewedBy ? { id: String(app.reviewedBy._id), name: app.reviewedBy.name } : null,
        reviewedAt: app.reviewedAt,
        rejectionReason: app.rejectionReason,
        verificationHistory: app.verificationHistory,
        createdAt: app.createdAt,
        updatedAt: app.updatedAt,
      };
    });

    return json({
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (e) {
    return serverError(e);
  }
}

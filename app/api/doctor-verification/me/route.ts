import { NextRequest } from "next/server";
import DoctorVerificationApplication from "@/models/DoctorVerificationApplication";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { json, serverError } from "@/lib/http";

/** Retourne la demande de vérification médecin de l'utilisateur connecté. */
export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (auth.error) return auth.error;

  try {
    await connectDB();
    const application = await DoctorVerificationApplication.findOne({
      userId: auth.user.id,
    })
      .sort({ submittedAt: -1 })
      .lean();

    if (!application) {
      return json({ status: null, submittedAt: null });
    }

    return json({
      id: String(application._id),
      status: application.status,
      submittedAt: application.submittedAt,
      reviewedAt: application.reviewedAt,
      rejectionReason: application.rejectionReason,
      professionalInfo: application.professionalInfo,
      verificationHistory: application.verificationHistory,
    });
  } catch (e) {
    return serverError(e);
  }
}

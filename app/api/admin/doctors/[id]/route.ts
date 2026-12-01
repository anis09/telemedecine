import { NextRequest } from "next/server";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { fail, json, serverError } from "@/lib/http";
import { Types } from "mongoose";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

type VerificationStatus = "PENDING" | "APPROVED" | "REJECTED" | "NEEDS_CORRECTION";

/** Approuve ou rejette un profil médecin (admin uniquement). */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireUser(req, ["ADMIN"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const { id } = await params;
    const body = (await req.json()) as {
      verificationStatus?: VerificationStatus;
      rejectionReason?: string;
    };

    const { verificationStatus, rejectionReason } = body;

    if (!verificationStatus) {
      return fail(400, "Statut de vérification requis.");
    }

    if (
      !["PENDING", "APPROVED", "REJECTED", "NEEDS_CORRECTION"].includes(
        verificationStatus
      )
    ) {
      return fail(400, "Statut de vérification invalide.");
    }

    await connectDB();
    const profile = await DoctorProfile.findById(id);
    if (!profile) return fail(404, "Profil médecin introuvable.");

    profile.verificationStatus = verificationStatus;
    profile.verified = verificationStatus === "APPROVED";
    profile.verifiedBy = new Types.ObjectId(user.id);
    profile.verifiedAt = new Date();
    if (rejectionReason !== undefined) {
      profile.rejectionReason =
        verificationStatus === "REJECTED" || verificationStatus === "NEEDS_CORRECTION"
          ? rejectionReason
          : undefined;
    }

    await profile.save();

    return json({
      id: String(profile._id),
      verificationStatus: profile.verificationStatus,
      verified: profile.verified,
      verifiedBy: String(profile.verifiedBy),
      verifiedAt: profile.verifiedAt,
      rejectionReason: profile.rejectionReason,
    });
  } catch (e) {
    return serverError(e);
  }
}

import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { json, serverError } from "@/lib/http";

/** Statistiques du tableau de bord admin. */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await connectDB();

    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalDoctors,
      totalPatients,
      totalAdmins,
      pendingVerifications,
      approvedDoctors,
      recentLogins,
      recentRegistrations,
    ] = await Promise.all([
      UserModel.countDocuments({ isActive: true }),
      UserModel.countDocuments({ role: "DOCTOR", isActive: true }),
      UserModel.countDocuments({ role: "PATIENT", isActive: true }),
      UserModel.countDocuments({ role: "ADMIN", isActive: true }),
      DoctorProfile.countDocuments({ verificationStatus: "PENDING" }),
      DoctorProfile.countDocuments({ verificationStatus: "APPROVED", verified: true }),
      // Pour les connexions récentes, on utiliserait un modèle d'audit ou de sessions
      // Ici on simule avec les utilisateurs créés récemment
      UserModel.countDocuments({ createdAt: { $gte: yesterday }, isActive: true }),
      UserModel.countDocuments({ createdAt: { $gte: yesterday }, isActive: true }),
    ]);

    return json({
      totalUsers,
      totalDoctors,
      totalPatients,
      totalAdmins,
      pendingVerifications,
      approvedDoctors,
      recentLogins,
      recentRegistrations,
    });
  } catch (e) {
    return serverError(e);
  }
}
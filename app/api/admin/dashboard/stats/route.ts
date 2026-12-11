import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import DoctorProfile from "@/models/DoctorProfile";
import Appointment from "@/models/Appointment";
import Notification from "@/models/Notification";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { json, serverError } from "@/lib/http";

/** Statistiques complètes du tableau de bord admin. */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await connectDB();

    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    const [
      totalUsers,
      totalDoctors,
      totalPatients,
      totalAdmins,
      suspendedUsers,
      pendingVerifications,
      approvedDoctors,
      rejectedDoctors,
      totalAppointments,
      pendingAppointments,
      acceptedAppointments,
      completedAppointments,
      cancelledAppointments,
      upcomingAppointments,
      totalMessages,
      unreadAdminMessages,
      recentRegistrations,
    ] = await Promise.all([
      UserModel.countDocuments({ isActive: true }),
      UserModel.countDocuments({ role: "DOCTOR", isActive: true }),
      UserModel.countDocuments({ role: "PATIENT", isActive: true }),
      UserModel.countDocuments({ role: "ADMIN", isActive: true }),
      UserModel.countDocuments({ isActive: false }),
      DoctorProfile.countDocuments({ verificationStatus: "PENDING" }),
      DoctorProfile.countDocuments({ verificationStatus: "APPROVED", verified: true }),
      DoctorProfile.countDocuments({ verificationStatus: "REJECTED" }),
      Appointment.countDocuments({}),
      Appointment.countDocuments({ status: "PENDING" }),
      Appointment.countDocuments({ status: "ACCEPTED" }),
      Appointment.countDocuments({ status: "DONE" }),
      Appointment.countDocuments({ status: "CANCELLED" }),
      Appointment.countDocuments({ status: { $in: ["PENDING", "ACCEPTED"] }, date: { $gte: todayIso } }),
      Notification.countDocuments({ type: "CHAT_MESSAGE" }),
      Notification.countDocuments({ userId: { $exists: true }, read: false }),
      UserModel.countDocuments({ createdAt: { $gte: yesterday }, isActive: true }),
    ]);

    return json({
      totalUsers,
      totalDoctors,
      totalPatients,
      totalAdmins,
      suspendedUsers,
      pendingVerifications,
      approvedDoctors,
      rejectedDoctors,
      totalAppointments,
      pendingAppointments,
      acceptedAppointments,
      completedAppointments,
      cancelledAppointments,
      upcomingAppointments,
      totalMessages,
      unreadAdminMessages,
      recentRegistrations,
    });
  } catch (e) {
    return serverError(e);
  }
}

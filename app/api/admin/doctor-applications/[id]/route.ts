import { NextRequest } from "next/server";
import mongoose from "mongoose";
import DoctorVerificationApplication from "@/models/DoctorVerificationApplication";
import UserModel from "@/models/User";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { fail, json, serverError } from "@/lib/http";
import { Types } from "mongoose";
import { getClientIp } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";
import Notification from "@/models/Notification";
import { emitToUser } from "@/lib/realtime";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

type Action = "APPROVE" | "REJECT" | "REQUEST_CORRECTION" | "SUSPEND" | "REINSTATE";

/** Approuve, rejette, demande correction ou suspend une demande de vérification médecin (admin uniquement). */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // CSRF protection pour opération authentifiée et mutante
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
    if (!Types.ObjectId.isValid(id)) {
      return fail(400, "Identifiant de demande invalide.");
    }

    const body = (await req.json()) as {
      action: Action;
      reason?: string;
      notes?: string;
    };

    const { action, reason, notes } = body;

    if (!action || !["APPROVE", "REJECT", "REQUEST_CORRECTION", "SUSPEND", "REINSTATE"].includes(action)) {
      return fail(400, "Action invalide.");
    }

    await connectDB();

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const application = await DoctorVerificationApplication.findById(id).session(session);
      if (!application) {
        await session.abortTransaction();
        session.endSession();
        return fail(404, "Demande de vérification introuvable.");
      }

      const user = await UserModel.findById(application.userId).session(session);
      if (!user) {
        await session.abortTransaction();
        session.endSession();
        return fail(404, "Utilisateur associé introuvable.");
      }

      const now = new Date();
      const historyEntry = {
        action: (action === "APPROVE" ? "APPROVED" : action === "REJECT" ? "REJECTED" : action === "REQUEST_CORRECTION" ? "CORRECTION_REQUESTED" : action === "SUSPEND" ? "SUSPENDED" : "REINSTATED") as "APPROVED" | "REJECTED" | "CORRECTION_REQUESTED" | "SUSPENDED" | "REINSTATED",
        adminId: new Types.ObjectId(adminUser.id),
        adminName: adminUser.name,
        timestamp: now,
        reason: reason || undefined,
        notes: notes || undefined,
      };

      ;(application.verificationHistory as unknown as { push: (entry: unknown) => void }).push(historyEntry);
      application.reviewedBy = new Types.ObjectId(adminUser.id);
      application.reviewedByName = adminUser.name;
      application.reviewedAt = now;

      let newStatus: string;
      let doctorProfileUpdate: Partial<{
        verificationStatus: string;
        verified: boolean;
        verifiedBy: Types.ObjectId;
        verifiedAt: Date;
        rejectionReason: string | undefined;
      }> = {};

      switch (action) {
        case "APPROVE":
          newStatus = "APPROVED";
          application.rejectionReason = undefined;
          doctorProfileUpdate = {
            verificationStatus: "APPROVED",
            verified: true,
            verifiedBy: new Types.ObjectId(adminUser.id),
            verifiedAt: now,
            rejectionReason: undefined,
          };
          break;

        case "REJECT":
          newStatus = "REJECTED";
          application.rejectionReason = reason || "Demande rejetée par l'administrateur.";
          doctorProfileUpdate = {
            verificationStatus: "REJECTED",
            verified: false,
          };
          break;

        case "REQUEST_CORRECTION":
          newStatus = "NEEDS_CORRECTION";
          application.rejectionReason = reason || "Documents ou informations complémentaires requis.";
          doctorProfileUpdate = {
            verificationStatus: "NEEDS_CORRECTION",
            verified: false,
          };
          break;

        case "SUSPEND":
          newStatus = "SUSPENDED";
          application.rejectionReason = reason || "Compte médecin suspendu par l'administrateur.";
          doctorProfileUpdate = {
            verificationStatus: "SUSPENDED",
            verified: false,
          };
          break;

        case "REINSTATE":
          newStatus = "APPROVED";
          application.rejectionReason = undefined;
          doctorProfileUpdate = {
            verificationStatus: "APPROVED",
            verified: true,
            verifiedBy: new Types.ObjectId(adminUser.id),
            verifiedAt: now,
            rejectionReason: undefined,
          };
          break;

        default:
          await session.abortTransaction();
          session.endSession();
          return fail(400, "Action non supportée.");
      }

      application.status = newStatus as "PENDING" | "APPROVED" | "REJECTED" | "NEEDS_CORRECTION" | "SUSPENDED";
      await application.save({ session });

      let profile = await DoctorProfile.findOne({ userId: application.userId }).session(session);
      if (profile) {
        profile.set(doctorProfileUpdate);
        await profile.save({ session });
      } else if (action === "APPROVE" || action === "REINSTATE") {
        const [createdProfile] = await DoctorProfile.create([{
          userId: application.userId,
          specialty: application.professionalInfo!.specialty,
          address: application.professionalInfo!.professionalAddress,
          city: application.professionalInfo!.professionalCity,
          price: 0,
          availableSlots: [],
          verified: true,
          verificationStatus: "APPROVED",
          verifiedBy: new Types.ObjectId(adminUser.id),
          verifiedAt: now,
          licenseNumber: application.professionalInfo!.licenseNumber,
          isModerator: false,
        }], { session });
        profile = createdProfile;
      }

      if (action === "APPROVE" || action === "REINSTATE") {
        user.role = "DOCTOR";
        await user.save({ session });
      }

      await session.commitTransaction();
      session.endSession();

      const notificationMessage =
        action === "APPROVE" || action === "REINSTATE"
          ? "Votre demande de médecin a été approuvée. Vous pouvez désormais accéder à l'espace médecin."
          : action === "REJECT"
          ? `Votre demande de médecin a été rejetée.${reason ? ` Motif : ${reason}` : ""}`
          : action === "REQUEST_CORRECTION"
          ? `Des corrections sont requises pour votre demande de médecin.${reason ? ` Motif : ${reason}` : ""}`
          : "Votre compte médecin a été suspendu par l'administration.";
      const notification = await Notification.create({
        userId: application.userId,
        type: "VERIFICATION_UPDATE",
        title: "Mise à jour de vérification médecin",
        message: notificationMessage,
        data: { applicationId: id, status: newStatus },
      });
      emitToUser(String(application.userId), "notification:new", {
        id: String(notification._id),
        userId: String(application.userId),
        type: notification.type,
        title: notification.title,
        message: notification.message,
        data: notification.data,
        read: false,
        createdAt: notification.createdAt,
        updatedAt: notification.updatedAt,
      });

      // Audit logging
      const auditEventMap: Record<Action, "DOCTOR_VERIFICATION_APPROVED" | "DOCTOR_VERIFICATION_REJECTED" | "DOCTOR_VERIFICATION_SUSPENDED" | "ADMIN_ACTION"> = {
        APPROVE: "DOCTOR_VERIFICATION_APPROVED",
        REJECT: "DOCTOR_VERIFICATION_REJECTED",
        REQUEST_CORRECTION: "ADMIN_ACTION",
        SUSPEND: "DOCTOR_VERIFICATION_SUSPENDED",
        REINSTATE: "DOCTOR_VERIFICATION_APPROVED",
      };

      await logAuthEvent({
        eventType: auditEventMap[action] || "ADMIN_ACTION",
        userId: String(user._id),
        email: user.email,
        ip,
        userAgent,
        details: {
          adminId: adminUser.id,
          adminName: adminUser.name,
          action,
          reason,
          notes,
          applicationId: id,
          previousStatus: application.status,
          newStatus,
        },
        success: true,
      });

      return json({
        id: String(application._id),
        status: application.status,
        userId: String(application.userId),
        userRole: user.role,
        reviewedBy: String(application.reviewedBy),
        reviewedAt: application.reviewedAt,
        rejectionReason: application.rejectionReason,
        message: action === "APPROVE"
          ? "Demande approuvée. Le compte médecin a été activé."
          : action === "REJECT"
          ? "Demande rejetée."
          : action === "REQUEST_CORRECTION"
          ? "Correction demandée."
          : action === "SUSPEND"
          ? "Compte médecin suspendu."
          : "Compte médecin réintégré.",
      });
    } catch (e) {
      await session.abortTransaction();
      session.endSession();
      throw e;
    }
  } catch (e) {
    return serverError(e);
  }
}

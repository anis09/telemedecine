
import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import DoctorVerificationApplication from "@/models/DoctorVerificationApplication";
import { connectDB } from "@/lib/mongodb";
import { fail, json, serverError, isDuplicateKey } from "@/lib/http";
import { hashPassword, validatePasswordStrength } from "@/lib/password";
import { randomToken } from "@/lib/tokens";
import {
  sendMail,
  emailVerificationHtml,
  buildEmailVerificationUrl,
} from "@/lib/mailer";
import { rateLimit, getClientIp, authRateLimiters } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";

/** Inscription (e-mail, mot de passe, rôle). */
export async function POST(req: NextRequest) {
  // Rate limiting
  const rl = rateLimit(req, authRateLimiters.register, "register");
  if (!rl.allowed) return rl.response!;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const body = await req.json();

    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const role = body.role;

    if (!name || !email || !password) {
      await logAuthEvent({
        eventType: "REGISTER",
        email,
        ip,
        userAgent,
        details: { reason: "missing_fields" },
        success: false,
        errorMessage: "Nom, e-mail et mot de passe requis.",
      });
      return fail(400, "Nom, e-mail et mot de passe requis.");
    }

    // L'inscription publique ne peut jamais créer un compte ADMIN ni DOCTOR directement.
    // Le rôle ADMIN est réservé au bootstrap administrateur.
    // Le rôle DOCTOR n'est assigné qu'après approbation d'une demande de vérification.
    if (role === "ADMIN") {
      await logAuthEvent({
        eventType: "REGISTER",
        email,
        ip,
        userAgent,
        details: { reason: "admin_registration_attempt" },
        success: false,
        errorMessage: "Tentative de création de compte admin via inscription publique.",
      });
      return fail(403, "La création de compte administrateur n'est pas autorisée via l'inscription publique.");
    }

    const effectiveRole = role === "DOCTOR" ? "PATIENT" : role;

    if (effectiveRole !== "PATIENT") {
      await logAuthEvent({
        eventType: "REGISTER",
        email,
        ip,
        userAgent,
        details: { reason: "invalid_role", attemptedRole: role },
        success: false,
        errorMessage: "Rôle invalide.",
      });
      return fail(400, "Rôle invalide.");
    }

    const pwError = validatePasswordStrength(password);
    if (pwError) {
      await logAuthEvent({
        eventType: "REGISTER",
        email,
        ip,
        userAgent,
        details: { reason: "weak_password", error: pwError },
        success: false,
        errorMessage: pwError,
      });
      return fail(400, pwError);
    }

    await connectDB();

    const passwordHash = await hashPassword(password);

    // Token de vérification d'e-mail (valable 24h).
    const emailVerificationToken = randomToken();
    const emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    let created;

    try {
      created = await UserModel.create({
        name,
        email,
        passwordHash,
        role: effectiveRole,
        emailVerified: false,
        emailVerificationToken,
        emailVerificationExpires,
      });
    } catch (e) {
      if (isDuplicateKey(e)) {
        await logAuthEvent({
          eventType: "REGISTER",
          email,
          ip,
          userAgent,
          details: { reason: "duplicate_email" },
          success: false,
          errorMessage: "Cet e-mail est déjà utilisé.",
        });
        return fail(409, "Cet e-mail est déjà utilisé.");
      }
      throw e;
    }

    // Si le candidat s'inscrit comme médecin : créer une demande de vérification PENDING.
    // Le rôle reste PATIENT tant que l'administrateur n'a pas approuvé.
    if (role === "DOCTOR") {
      const specialty = String(body.specialty ?? "").trim();
      const licenseNumber = String(body.licenseNumber ?? "").trim();
      const professionalAddress = String(body.professionalAddress ?? "").trim();
      const professionalCity = String(body.professionalCity ?? "").trim();
      const phone = String(body.phone ?? "").trim();
      const birthDate = body.birthDate ? new Date(body.birthDate) : undefined;
      const address = String(body.address ?? "").trim();
      const city = String(body.city ?? "").trim();

      if (!specialty || !licenseNumber || !professionalAddress || !professionalCity) {
        // Nettoyage : supprimer le compte utilisateur créé si la demande est incomplète
        await UserModel.findByIdAndDelete(created._id);
        await logAuthEvent({
          eventType: "REGISTER",
          userId: String(created._id),
          email,
          ip,
          userAgent,
          details: { reason: "incomplete_doctor_info" },
          success: false,
          errorMessage: "Informations professionnelles incomplètes pour demande médecin.",
        });
        return fail(400, "Toutes les informations professionnelles sont requises pour une demande de médecin.");
      }

      try {
        const documents = Array.isArray(body.documents) ? body.documents : [];

        await DoctorVerificationApplication.create({
          userId: created._id,
          status: "PENDING",
          submittedAt: new Date(),
          personalInfo: {
            name,
            phone,
            birthDate: birthDate || new Date(),
            address,
            city,
          },
          professionalInfo: {
            specialty,
            licenseNumber,
            professionalAddress,
            professionalCity,
          },
          documents: (documents || []).map((d: unknown) => {
            const doc = d as { fileName?: unknown; mimeType?: unknown; size?: unknown; storagePath?: unknown; description?: unknown };
            return {
              fileName: String(doc.fileName ?? ""),
              mimeType: String(doc.mimeType ?? "application/octet-stream"),
              size: Number(doc.size ?? 0),
              storagePath: String(doc.storagePath ?? ""),
              description: String(doc.description ?? ""),
            };
          }),
          verificationHistory: [
            {
              action: "SUBMITTED",
              timestamp: new Date(),
              notes: "Demande de vérification soumise par le candidat.",
            },
          ],
        });

        await logAuthEvent({
          eventType: "DOCTOR_VERIFICATION_SUBMITTED",
          userId: String(created._id),
          email,
          ip,
          userAgent,
          details: { specialty, licenseNumber },
          success: true,
        });
      } catch (appError) {
        // En cas d'échec de la demande, supprimer le compte utilisateur créé
        await UserModel.findByIdAndDelete(created._id);
        throw appError;
      }
    }

    // Envoi de l'e-mail de vérification (non bloquant).
    const verifyUrl = buildEmailVerificationUrl(emailVerificationToken);

    sendMail({
      to: email,
      subject: "Vérifiez votre adresse e-mail — RDV Santé",
      html: emailVerificationHtml(name, verifyUrl),
      text: `Vérifiez votre e-mail : ${verifyUrl}`,
    }).catch(() => {});

    const isDoctorApplication = role === "DOCTOR";

    await logAuthEvent({
      eventType: "REGISTER",
      userId: String(created._id),
      email,
      ip,
      userAgent,
      details: { role: effectiveRole, isDoctorApplication },
      success: true,
    });

    // Pas de connexion automatique.
    return json(
      {
        id: String(created._id),
        name: created.name,
        email: created.email,
        role: created.role,
        emailVerified: false,
        requiresEmailVerification: true,
        isDoctorApplication,
        doctorApplicationStatus: isDoctorApplication ? "PENDING" : undefined,
        message: isDoctorApplication
          ? "Votre demande de médecin a été soumise. Elle est en attente de vérification par un administrateur."
          : "Inscription réussie. Vérifiez votre adresse e-mail.",
      },
      201
    );
  } catch (e) {
    return serverError(e);
  }
}

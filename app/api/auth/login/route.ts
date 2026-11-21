import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { fail, json, serverError } from "@/lib/http";
import { verifyPassword } from "@/lib/password";
import { signAccessToken, signRefreshToken } from "@/lib/tokens";
import { setAuthCookies } from "@/lib/cookies";
import { rateLimit, getClientIp, authRateLimiters } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";

/** Connexion par e-mail / mot de passe. */
export async function POST(req: NextRequest) {
  // Rate limiting
  const rl = rateLimit(req, authRateLimiters.login, "login");
  if (!rl.allowed) return rl.response!;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!email || !password) return fail(400, "E-mail et mot de passe requis.");

    await connectDB();
    const user = await UserModel.findOne({ email, isActive: true }).select(
      "+passwordHash +emailVerified"
    );
    if (!user) {
      await logAuthEvent({
        eventType: "LOGIN_FAILED",
        email,
        ip,
        userAgent,
        details: { reason: "user_not_found" },
        success: false,
        errorMessage: "Identifiants invalides.",
      });
      return fail(401, "Identifiants invalides.");
    }

    const passwordHash = user.passwordHash as string;
    const ok = await verifyPassword(password, passwordHash);
    if (!ok) {
      await logAuthEvent({
        eventType: "LOGIN_FAILED",
        userId: String(user._id),
        email,
        ip,
        userAgent,
        details: { reason: "invalid_password" },
        success: false,
        errorMessage: "Identifiants invalides.",
      });
      return fail(401, "Identifiants invalides.");
    }

    // Le compte doit être vérifié avant de pouvoir se connecter.
    if (user.emailVerified !== true) {
      await logAuthEvent({
        eventType: "LOGIN_FAILED",
        userId: String(user._id),
        email,
        ip,
        userAgent,
        details: { reason: "email_not_verified" },
        success: false,
        errorMessage: "E-mail non vérifié.",
      });
      return fail(
        403,
        "Votre adresse e-mail n'est pas encore vérifiée. Suivez le lien reçu par e-mail, ou demandez un nouveau envoi depuis la page de vérification."
      );
    }

    // Si l'utilisateur est médecin, vérifier son statut d'approbation
    if (user.role === "DOCTOR") {
      const profile = await DoctorProfile.findOne({ userId: user._id }).lean();
      if (!profile) {
        await logAuthEvent({
          eventType: "LOGIN_FAILED",
          userId: String(user._id),
          email,
          ip,
          userAgent,
          details: { reason: "doctor_profile_not_found" },
          success: false,
          errorMessage: "Profil médecin introuvable.",
        });
        return fail(403, "Profil médecin introuvable. Accès refusé.");
      }
      if (profile.verificationStatus !== "APPROVED") {
        await logAuthEvent({
          eventType: "LOGIN_FAILED",
          userId: String(user._id),
          email,
          ip,
          userAgent,
          details: { reason: `doctor_verification_${profile.verificationStatus.toLowerCase()}` },
          success: false,
          errorMessage: `Statut médecin: ${profile.verificationStatus}`,
        });
        const statusMessages: Record<string, string> = {
          PENDING: "Votre demande de vérification est en attente d'approbation par un administrateur.",
          REJECTED: "Votre demande de vérification a été rejetée. Vous ne pouvez pas accéder à l'espace médecin.",
          NEEDS_CORRECTION: "Votre demande nécessite des corrections. Veuillez la compléter avant d'accéder à l'espace médecin.",
          SUSPENDED: "Votre compte médecin a été suspendu. Accès refusé.",
        };
        return fail(403, statusMessages[profile.verificationStatus] || "Accès médecin non autorisé.");
      }
      if (!profile.verified) {
        await logAuthEvent({
          eventType: "LOGIN_FAILED",
          userId: String(user._id),
          email,
          ip,
          userAgent,
          details: { reason: "doctor_not_verified" },
          success: false,
          errorMessage: "Profil médecin non vérifié.",
        });
        return fail(403, "Profil médecin non vérifié.");
      }
    }

    const accessToken = signAccessToken({ sub: String(user._id), role: user.role });
    const refreshToken = signRefreshToken({ sub: String(user._id), role: user.role });
    await setAuthCookies(accessToken, refreshToken);

    await logAuthEvent({
      eventType: "LOGIN_SUCCESS",
      userId: String(user._id),
      email,
      ip,
      userAgent,
      details: { role: user.role },
      success: true,
    });

    return json({
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      emailVerified: true,
    });
  } catch (e) {
    return serverError(e);
  }
}
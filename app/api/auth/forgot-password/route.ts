import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { fail, json, serverError } from "@/lib/http";
import { randomToken } from "@/lib/tokens";
import { sendMail, passwordResetHtml, buildPasswordResetUrl } from "@/lib/mailer";
import { rateLimit, getClientIp, authRateLimiters } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";

/** Demande de réinitialisation de mot de passe (« mot de passe oublié »). */
export async function POST(req: NextRequest) {
  // Rate limiting
  const rl = rateLimit(req, authRateLimiters.forgotPassword, "forgot-password");
  if (!rl.allowed) return rl.response!;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!email) {
      await logAuthEvent({
        eventType: "PASSWORD_RESET_REQUEST",
        email,
        ip,
        userAgent,
        details: { reason: "missing_email" },
        success: false,
        errorMessage: "E-mail requis.",
      });
      return fail(400, "E-mail requis.");
    }

    await connectDB();
    const user = await UserModel.findOne({ email, isActive: true });
    // On répond toujours par le même message pour ne pas révéler l'existence du compte.
    if (!user) {
      await logAuthEvent({
        eventType: "PASSWORD_RESET_REQUEST",
        email,
        ip,
        userAgent,
        details: { reason: "user_not_found" },
        success: true, // Succès pour ne pas révéler l'existence
      });
      return json({ ok: true });
    }

    const token = randomToken();
    user.passwordResetToken = token;
    user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000); // 1h
    await user.save();

    const resetUrl = buildPasswordResetUrl(token);
    sendMail({
      to: user.email,
      subject: "Réinitialisation de votre mot de passe — RDV Santé",
      html: passwordResetHtml(user.name, resetUrl),
      text: `Réinitialisez votre mot de passe : ${resetUrl}`,
    }).catch(() => {});

    await logAuthEvent({
      eventType: "PASSWORD_RESET_REQUEST",
      userId: String(user._id),
      email,
      ip,
      userAgent,
      details: {},
      success: true,
    });

    return json({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
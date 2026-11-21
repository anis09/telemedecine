import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { fail, json, serverError } from "@/lib/http";
import { hashPassword, validatePasswordStrength } from "@/lib/password";
import { signAccessToken, signRefreshToken } from "@/lib/tokens";
import { setAuthCookies } from "@/lib/cookies";
import { rateLimit, getClientIp, authRateLimiters } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";

/** Réinitialisation du mot de passe via le token reçu par e-mail. */
export async function POST(req: NextRequest) {
  // Rate limiting
  const rl = rateLimit(req, authRateLimiters.resetPassword, "reset-password");
  if (!rl.allowed) return rl.response!;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const body = await req.json();
    const token = String(body.token ?? "").trim();
    const password = String(body.password ?? "");

    if (!token || !password) {
      await logAuthEvent({
        eventType: "PASSWORD_RESET_FAILED",
        ip,
        userAgent,
        details: { reason: "missing_token_or_password" },
        success: false,
        errorMessage: "Token et mot de passe requis.",
      });
      return fail(400, "Token et mot de passe requis.");
    }

    const pwError = validatePasswordStrength(password);
    if (pwError) {
      await logAuthEvent({
        eventType: "PASSWORD_RESET_FAILED",
        ip,
        userAgent,
        details: { reason: "weak_password", error: pwError },
        success: false,
        errorMessage: pwError,
      });
      return fail(400, pwError);
    }

    await connectDB();
    const user = await UserModel.findOne({
      passwordResetToken: token,
      passwordResetExpires: { $gt: new Date() },
      isActive: true,
    }).select("+passwordHash");
    if (!user) {
      await logAuthEvent({
        eventType: "PASSWORD_RESET_FAILED",
        ip,
        userAgent,
        details: { reason: "invalid_or_expired_token" },
        success: false,
        errorMessage: "Token invalide ou expiré.",
      });
      return fail(400, "Token invalide ou expiré.");
    }

    user.passwordHash = await hashPassword(password);
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save();

    const accessToken = signAccessToken({ sub: String(user._id), role: user.role });
    const refreshToken = signRefreshToken({ sub: String(user._id), role: user.role });
    await setAuthCookies(accessToken, refreshToken);

    await logAuthEvent({
      eventType: "PASSWORD_RESET_SUCCESS",
      userId: String(user._id),
      email: user.email,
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
      emailVerified: user.emailVerified,
    });
  } catch (e) {
    return serverError(e);
  }
}
import { NextRequest } from "next/server";
import { getRefreshCookie } from "@/lib/auth";
import { fail, json, serverError } from "@/lib/http";
import { verifyRefreshToken, signAccessToken, signRefreshToken, hashToken, getTokenExpiry } from "@/lib/tokens";
import { setAuthCookies } from "@/lib/cookies";
import { connectDB } from "@/lib/mongodb";
import RefreshTokenBlacklist from "@/models/RefreshTokenBlacklist";
import { rateLimit, authRateLimiters } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

/** Rafraîchit le token d'accès à partir du refresh token (avec rotation et détection de réutilisation). */
export async function POST(req: NextRequest) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  // Rate limiting
  const rl = rateLimit(req, authRateLimiters.refresh, "refresh");
  if (!rl.allowed) return rl.response!;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const token = getRefreshCookie(req);
    if (!token) {
      await logAuthEvent({
        eventType: "TOKEN_REFRESH_FAILED",
        ip,
        userAgent,
        details: { reason: "no_refresh_token" },
        success: false,
        errorMessage: "Aucun refresh token trouvé.",
      });
      return fail(401, "Non connecté.");
    }

    // Vérifier si le token est blacklisté
    await connectDB();
    const tokenHash = hashToken(token);
    const blacklisted = await RefreshTokenBlacklist.findOne({ tokenHash }).lean();
    if (blacklisted) {
      // Token réutilisé après logout/revocation - invalider toute la session
      await RefreshTokenBlacklist.deleteMany({ tokenHash });
      await logAuthEvent({
        eventType: "TOKEN_REFRESH_FAILED",
        ip,
        userAgent,
        details: { reason: "token_reuse_detected", blacklistReason: blacklisted.reason },
        success: false,
        errorMessage: "Réutilisation de token détectée.",
      });
      return fail(401, "Session invalide. Veuillez vous reconnecter.");
    }

    const payload = verifyRefreshToken(token);
    if (!payload) {
      await logAuthEvent({
        eventType: "TOKEN_REFRESH_FAILED",
        ip,
        userAgent,
        details: { reason: "invalid_or_expired_token" },
        success: false,
        errorMessage: "Token invalide ou expiré.",
      });
      return fail(401, "Session expirée.");
    }

    // Rotation : blacklister l'ancien token et en créer un nouveau
    const expiresAt = getTokenExpiry(token) || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await RefreshTokenBlacklist.create({
      tokenHash,
      expiresAt,
      reason: "ROTATED",
    });

    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);
    await setAuthCookies(accessToken, refreshToken);

    await logAuthEvent({
      eventType: "TOKEN_REFRESH",
      userId: payload.sub,
      ip,
      userAgent,
      details: { role: payload.role },
      success: true,
    });

    return json({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
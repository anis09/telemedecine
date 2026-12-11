import { NextRequest } from "next/server";
import { getRefreshCookie, getAccessCookie } from "@/lib/auth";
import { clearAuthCookies } from "@/lib/cookies";
import { connectDB } from "@/lib/mongodb";
import { hashToken, getTokenExpiry, verifyAccessToken } from "@/lib/tokens";
import RefreshTokenBlacklist from "@/models/RefreshTokenBlacklist";
import { json, serverError } from "@/lib/http";
import { logAuthEvent } from "@/lib/audit";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";
import { Types } from "mongoose";

/** Déconnexion : supprime les cookies de session et blackliste le refresh token. */
export async function POST(req: NextRequest) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  try {
    const refreshToken = getRefreshCookie(req);
    const accessToken = getAccessCookie(req);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
    const userAgent = req.headers.get("user-agent") || undefined;

    let userId: string | undefined;

    // Essayer d'extraire l'userId du access token
    if (accessToken) {
      const payload = verifyAccessToken(accessToken);
      if (payload?.sub) {
        userId = payload.sub;
      }
    }

    // Blacklister le refresh token s'il existe
    if (refreshToken) {
      await connectDB();
      const tokenHash = hashToken(refreshToken);
      const expiresAt = getTokenExpiry(refreshToken) || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await RefreshTokenBlacklist.create({
        tokenHash,
        userId: userId ? new Types.ObjectId(userId) : undefined,
        expiresAt,
        reason: "LOGOUT",
      });
    }

    // Blacklister aussi le token d'accès pour invalider immédiatement la session
    if (accessToken) {
      await connectDB();
      const accessHash = hashToken(accessToken);
      const expiresAt = getTokenExpiry(accessToken) || new Date(Date.now() + 15 * 60 * 1000);

      await RefreshTokenBlacklist.create({
        tokenHash: accessHash,
        userId: userId ? new Types.ObjectId(userId) : undefined,
        expiresAt,
        reason: "LOGOUT",
      });
    }

    await logAuthEvent({
      eventType: "LOGOUT",
      userId,
      ip,
      userAgent,
      details: { hadRefreshToken: !!refreshToken },
      success: true,
    });

    await clearAuthCookies();
    return json({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
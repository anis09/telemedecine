import { NextRequest } from "next/server";
import { randomBytes } from "crypto";

const CSRF_TOKEN_LENGTH = 32;
const CSRF_HEADER_NAME = "x-csrf-token";
const CSRF_COOKIE_NAME = "csrf-token";

/**
 * Génère un token CSRF aléatoire.
 */
export function generateCsrfToken(): string {
  return randomBytes(CSRF_TOKEN_LENGTH).toString("hex");
}

/**
 * Extrait le token CSRF depuis la requête (header ou cookie).
 */
export function getCsrfToken(req: NextRequest): string | null {
  // Priorité au header (pour les appels API)
  const headerToken = req.headers.get(CSRF_HEADER_NAME);
  if (headerToken) return headerToken;

  // Sinon depuis le cookie
  const cookieToken = req.cookies.get(CSRF_COOKIE_NAME)?.value;
  if (cookieToken) return cookieToken;

  return null;
}

/**
 * Vérifie la validité d'un token CSRF.
 * Pour une protection simple, on compare le token du header/cookie avec celui stocké en session.
 * En production, utiliser un store de session (Redis, DB) pour stocker les tokens par session.
 */
export function verifyCsrfToken(req: NextRequest, sessionToken: string): boolean {
  const requestToken = getCsrfToken(req);
  if (!requestToken) return false;
  return requestToken === sessionToken;
}

/**
 * Middleware CSRF pour les routes API state-changing (POST, PUT, PATCH, DELETE).
 * À utiliser dans les routes qui modifient l'état.
 */
export function csrfProtection(req: NextRequest, sessionCsrfToken: string): { valid: boolean; response?: Response } {
  // Ignorer CSRF pour les méthodes safe
  const safeMethods = ["GET", "HEAD", "OPTIONS"];
  if (safeMethods.includes(req.method)) {
    return { valid: true };
  }

  // Pour les mutations, exiger un token CSRF valide
  if (!verifyCsrfToken(req, sessionCsrfToken)) {
    return {
      valid: false,
      response: new Response(
        JSON.stringify({ error: "Token CSRF invalide ou manquant." }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }
      ),
    };
  }

  return { valid: true };
}

/**
 * Génère et retourne un token CSRF pour le client (à stocker en cookie httpOnly).
 */
export function issueCsrfToken(): { token: string; cookieOptions: Record<string, unknown> } {
  const token = generateCsrfToken();
  return {
    token,
    cookieOptions: {
      name: CSRF_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict" as const,
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 jours
    },
  };
}

/**
 * Headers CSRF à ajouter aux réponses pour le client.
 */
export function getCsrfHeaders(token: string) {
  return {
    [CSRF_HEADER_NAME]: token,
    "X-CSRF-Token": token, // Alias pour compatibilité
  };
}
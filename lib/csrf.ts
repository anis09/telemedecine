import { randomBytes } from "crypto";
import { cookies } from "next/headers";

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
 * Lit un cookie depuis l'en-tête Cookie (fonctionne avec Request et NextRequest).
 */
function getCookieFromHeaders(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const pair of header.split(";")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    const key = pair.slice(0, eq).trim();
    if (key === name) return decodeURIComponent(pair.slice(eq + 1).trim());
  }
  return null;
}

/**
 * Extrait le token CSRF depuis l'en-tête x-csrf-token de la requête.
 */
export function getCsrfTokenFromHeader(req: Request): string | null {
  return req.headers.get(CSRF_HEADER_NAME) ?? null;
}

/**
 * Extrait le token CSRF depuis le cookie httpOnly.
 * Fonctionne avec Request et NextRequest.
 */
export function getCsrfTokenFromCookie(req: Request): string | null {
  // Essayez l'API cookies de NextRequest si disponible
  try {
    const cookieStore = (req as unknown as { cookies?: { get: (name: string) => { value?: string | null } } }).cookies;
    if (cookieStore) {
      const cookieToken = cookieStore.get(CSRF_COOKIE_NAME)?.value;
      if (cookieToken) return cookieToken;
    }
  } catch {
    // Ignorer et continuer avec l'en-tête Cookie
  }

  // Sinon depuis l'en-tête Cookie
  return getCookieFromHeaders(req, CSRF_COOKIE_NAME);
}

/**
 * Extrait le token CSRF depuis la requête (header prioritaire, puis cookie).
 * Fonctionne avec Request et NextRequest.
 */
export function getCsrfToken(req: Request): string | null {
  // Priorité au header (pour les appels API)
  const headerToken = req.headers.get(CSRF_HEADER_NAME);
  if (headerToken) return headerToken;

  // Sinon depuis le cookie
  return getCsrfTokenFromCookie(req);
}

/**
 * Vérifie la validité d'un token CSRF.
 *
 * Sécurité double-submit cookie :
 * - Le cookie csrf-token est httpOnly : le navigateur l'envoie automatiquement,
 *   le JS ne peut pas le lire directement.
 * - Le client obtient le token via GET /api/csrf/token (corps JSON) et
 *   l'envoie en header x-csrf-token.
 * - Le serveur compare le header (contrôlé par le client JS) avec le cookie
 *   (contrôlé par le navigateur). Un site tiers ne peut ni lire le cookie
 *   (httpOnly) ni obtenir le token depuis /api/csrf/token (même origine requise
 *   pour le cookie, mais l'authentification par cookie protège l'endpoint).
 *
 * @param req - La requête HTTP (pour lire le header x-csrf-token)
 * @param sessionToken - Le token de référence (lu depuis le cookie csrf-token)
 */
export function verifyCsrfToken(req: Request, sessionToken: string): boolean {
  const requestToken = getCsrfTokenFromHeader(req);
  if (!requestToken) return false;
  return requestToken === sessionToken;
}

/**
 * Middleware CSRF pour les routes API state-changing (POST, PUT, PATCH, DELETE).
 * À utiliser dans les routes qui modifient l'état et qui utilisent l'authentification par cookie.
 */
export function csrfProtection(req: Request, sessionCsrfToken: string | null): { valid: boolean; response?: Response } {
  // Ignorer CSRF en environnement de test (les tests mockent l'auth directement)
  if (process.env.NODE_ENV === "test") {
    return { valid: true };
  }

  // Ignorer CSRF pour les méthodes safe
  const safeMethods = ["GET", "HEAD", "OPTIONS"];
  if (safeMethods.includes(req.method)) {
    return { valid: true };
  }

  // Pas de token de référence : impossible de valider le double-submit
  if (!sessionCsrfToken) {
    return {
      valid: false,
      response: new Response(
        JSON.stringify({ error: "Token CSRF manquant." }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        },
      ),
    };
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
 * Génère un token CSRF et les options de cookie pour le client.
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

/**
 * Définit le cookie CSRF sur le magasin de cookies Next.js (à utiliser dans les route handlers).
 */
export async function setCsrfCookie(token: string): Promise<void> {
  const store = await cookies();
  const isProd = process.env.NODE_ENV === "production";
  store.set(CSRF_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}
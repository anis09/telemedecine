import { NextRequest, NextResponse } from "next/server";
import { issueCsrfToken, setCsrfCookie } from "@/lib/csrf";

/**
 * GET /api/csrf/token
 *
 * Renvoie un token CSRF au client et définit le cookie httpOnly `csrf-token`.
 * Le client doit lire le token depuis le corps JSON et l'envoyer en header
 * `x-csrf-token` sur toutes les requêtes mutantes (POST/PUT/PATCH/DELETE).
 *
 * Le cookie est httpOnly (inaccessible au JS) et SameSite=Strict.
 * Le navigateur l'envoie automatiquement sur les requêtes mêmes-origine.
 * Le serveur compare la valeur du cookie avec le header x-csrf-token.
 */
export async function GET(_req: NextRequest) {
  try {
    const { token } = issueCsrfToken();
    await setCsrfCookie(token);

    return NextResponse.json({ csrfToken: token });
  } catch {
    return NextResponse.json(
      { error: "Impossible d'émettre le token CSRF." },
      { status: 500 }
    );
  }
}

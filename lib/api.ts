"use client";

import { getSessionUser } from "./session";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const CSRF_HEADER = "x-csrf-token";
const CSRF_TOKEN_PATH = "/api/csrf/token";

// Cache du token CSRF en mémoire (côté client uniquement).
let csrfToken: string | null = null;
let csrfPromise: Promise<string | null> | null = null;

/**
 * Récupère un token CSRF depuis l'endpoint dédié.
 * Mise en cache pour éviter les requêtes redondantes.
 */
async function fetchCsrfToken(): Promise<string | null> {
  if (csrfToken) return csrfToken;
  if (csrfPromise) return csrfPromise;

  csrfPromise = (async () => {
    try {
      const res = await fetch(CSRF_TOKEN_PATH, {
        method: "GET",
        credentials: "include",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { csrfToken?: string };
      csrfToken = data.csrfToken ?? null;
      return csrfToken;
    } catch {
      return null;
    } finally {
      csrfPromise = null;
    }
  })();

  return csrfPromise;
}

/**
 * Invalide le token CSRF mis en cache (appelé après une erreur 403).
 */
function invalidateCsrfToken() {
  csrfToken = null;
  csrfPromise = null;
}

/**
 * fetch avec credentials (cookies de session inclus).
 * Ajoute automatiquement le header x-csrf-token sur les méthodes mutantes.
 */
export async function apiFetch(path: string, init: RequestInit = {}) {
  const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(
    (init.method || "GET").toUpperCase()
  );

  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");

  if (isMutation) {
    const token = await fetchCsrfToken();
    if (token) {
      headers.set(CSRF_HEADER, token);
    }
  }

  const res = await fetch(path, { ...init, headers, credentials: "include" });

  // Si le token CSRF est rejeté, on l'invalide et on relance une fois.
  if (isMutation && res.status === 403) {
    try {
      const body = await res.json();
      if (body?.error?.includes?.("CSRF")) {
        invalidateCsrfToken();
        const newToken = await fetchCsrfToken();
        if (newToken) {
          headers.set(CSRF_HEADER, newToken);
          return fetch(path, { ...init, headers, credentials: "include" });
        }
      }
    } catch {
      /* corps non-JSON, on ignore */
    }
  }

  return res;
}

/** Renvoie le JSON, ou lève une ApiError avec le message du serveur. */
export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  if (!res.ok) {
    let message = "Une erreur est survenue.";
    try {
      message = (await res.json()).error ?? message;
    } catch {
      /* corps vide */
    }
    throw new ApiError(message, res.status);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** true si un utilisateur est en cache (session cookie). */
export function isAuthenticated(): boolean {
  return !!getSessionUser();
}

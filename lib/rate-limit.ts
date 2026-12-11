interface RateLimitEntry {
  key: string;
  count: number;
  resetAt: Date;
}

/**
 * Liste des proxys de confiance (CIDRs ou IPs), depuis TRUSTED_PROXY_IPS.
 * Quand non configuré, les en-têtes forwarded sont ignorés (anti-spoofing).
 */
function getTrustedProxies(): string[] {
  const raw = process.env.TRUSTED_PROXY_IPS;
  if (!raw) return [];
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * Rate limiter simple en mémoire avec nettoyage automatique.
 * Pour la production, utiliser Redis ou un store distribué.
 */
export class RateLimiter {
  private store = new Map<string, RateLimitEntry>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(
    private maxRequests: number,
    private windowMs: number
  ) {
    this.startCleanup();
  }

  private startCleanup() {
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of this.store.entries()) {
        if (entry.resetAt.getTime() < now) {
          this.store.delete(key);
        }
      }
    }, this.windowMs);
  }

  stopCleanup() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Vérifie et incrémente le compteur pour une clé.
   * Retourne { allowed: boolean, remaining: number, resetAt: Date }
   */
  check(key: string): { allowed: boolean; remaining: number; resetAt: Date } {
    const now = Date.now();
    const entry = this.store.get(key);

    if (!entry || entry.resetAt.getTime() < now) {
      const resetAt = new Date(now + this.windowMs);
      this.store.set(key, { key, count: 1, resetAt });
      return { allowed: true, remaining: this.maxRequests - 1, resetAt };
    }

    if (entry.count >= this.maxRequests) {
      return { allowed: false, remaining: 0, resetAt: entry.resetAt };
    }

    entry.count++;
    return { allowed: true, remaining: this.maxRequests - entry.count, resetAt: entry.resetAt };
  }
}

/** Limiteurs pour différents types d'endpoints */
export const authRateLimiters = {
  // Connexion : 5 tentatives par 15 min par IP
  login: new RateLimiter(5, 15 * 60 * 1000),
  // Inscription : 3 tentatives par heure par IP
  register: new RateLimiter(3, 60 * 60 * 1000),
  // Mot de passe oublié : 3 tentatives par heure par IP
  forgotPassword: new RateLimiter(3, 60 * 60 * 1000),
  // Vérification email : 5 tentatives par 15 min par IP
  verifyEmail: new RateLimiter(5, 15 * 60 * 1000),
  // Réinitialisation mot de passe : 3 tentatives par heure par IP
  resetPassword: new RateLimiter(3, 60 * 60 * 1000),
  // Rafraîchissement token : 30 par minute par utilisateur
  refresh: new RateLimiter(30, 60 * 1000),
};

/**
 * Extrait l'IP du client depuis la requête.
 * Ne fait confiance aux en-têtes forwarding (x-forwarded-for, x-real-ip)
 * que si le serveur est derrière un proxy de confiance (TRUSTED_PROXY_IPS).
 * Sans proxy configuré, ces en-têtes sont ignorés pour éviter le spoofing d'IP.
 */
export function getClientIp(req: Request): string {
  const trustedProxies = getTrustedProxies();

  // L'IP de connexion directe est la dernière entrée de x-forwarded-for
  // (le proxy directement connecté à nous l'ajoute à la fin de la chaîne).
  // On ne fait confiance aux en-têtes forwarding que si l'IP de connexion
  // directe figure dans la liste des proxys de confiance.
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded && trustedProxies.length > 0) {
    const entries = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    const directIp = entries[entries.length - 1];
    if (trustedProxies.includes(directIp)) {
      return entries[0];
    }
  }

  const realIp = req.headers.get("x-real-ip");
  if (realIp && trustedProxies.length > 0) {
    const entries = realIp.split(",").map((s) => s.trim()).filter(Boolean);
    const directIp = entries[entries.length - 1];
    if (trustedProxies.includes(directIp)) {
      return entries[0];
    }
  }

  return "unknown";
}

/**
 * Middleware de rate limiting pour les routes API.
 * Renvoie une réponse 429 si la limite est dépassée.
 */
export function rateLimit(
  req: Request,
  limiter: RateLimiter,
  keyPrefix: string = ""
): { allowed: boolean; response?: Response } {
  const ip = getClientIp(req);
  const key = `${keyPrefix}:${ip}`;
  const result = limiter.check(key);

  if (!result.allowed) {
    const retryAfter = Math.ceil((result.resetAt.getTime() - Date.now()) / 1000);
    return {
      allowed: false,
      response: new Response(
        JSON.stringify({ error: "Trop de requêtes. Veuillez réessayer plus tard." }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(retryAfter),
            "X-RateLimit-Limit": String(limiter["maxRequests"]),
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Reset": String(Math.ceil(result.resetAt.getTime() / 1000)),
          },
        }
      ),
    };
  }

  return { allowed: true };
}

/**
 * Headers de rate limit à ajouter aux réponses réussies.
 */
export function getRateLimitHeaders(limiter: RateLimiter, result: { remaining: number; resetAt: Date }) {
  return {
    "X-RateLimit-Limit": String(limiter["maxRequests"]),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt.getTime() / 1000)),
  };
}
/**
 * Helpers de validation simples et cohérents pour les corps de requête API.
 * Aucun dépendance externe (pas de zod) : validation manuelle explicite.
 */

export type ValidationResult = { valid: true } | { valid: false; errors: string[] };

/** Vérifie que les champs requis sont présents et non vides. */
export function requiredFields(body: Record<string, unknown>, fields: string[]): ValidationResult {
  const errors: string[] = [];
  for (const field of fields) {
    const value = body[field];
    if (value === undefined || value === null) {
      errors.push(`Le champ "${field}" est requis.`);
    } else if (typeof value === "string" && !value.trim()) {
      errors.push(`Le champ "${field}" ne peut pas être vide.`);
    }
  }
  return errors.length ? { valid: false, errors } : { valid: true };
}

/** Vérifie qu'une chaîne est un email valide (format basique). */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Vérifie qu'une valeur est un ObjectId MongoDB valide. */
export function isValidObjectId(id: unknown): boolean {
  return typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id);
}

/** Sanitize une chaîne en retirant les espaces et limitant la longueur. */
export function sanitizeString(value: unknown, maxLength = 1000): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

import { connectDB } from "@/lib/mongodb";

export type AuthEventType =
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILED"
  | "LOGOUT"
  | "REGISTER"
  | "PASSWORD_RESET_REQUEST"
  | "PASSWORD_RESET_SUCCESS"
  | "PASSWORD_RESET_FAILED"
  | "TOKEN_REFRESH"
  | "TOKEN_REFRESH_FAILED"
  | "EMAIL_VERIFY"
  | "EMAIL_VERIFY_FAILED"
  | "DOCTOR_VERIFICATION_SUBMITTED"
  | "DOCTOR_VERIFICATION_APPROVED"
  | "DOCTOR_VERIFICATION_REJECTED"
  | "DOCTOR_VERIFICATION_SUSPENDED"
  | "ADMIN_ACTION";

export interface AuthAuditLogEntry {
  eventType: AuthEventType;
  userId?: string;
  email?: string;
  ip?: string;
  userAgent?: string;
  details?: Record<string, unknown>;
  timestamp: Date;
  success: boolean;
  errorMessage?: string;
}

/**
 * Enregistre un événement d'audit d'authentification.
 * Non bloquant : les erreurs sont loggées mais n'interrompent pas le flux principal.
 */
export async function logAuthEvent(entry: Omit<AuthAuditLogEntry, "timestamp">): Promise<void> {
  try {
    await connectDB();
    
    // Import dynamique pour éviter les dépendances circulaires
    const { default: AuthAuditLog } = await import("@/models/AuthAuditLog");
    
    await AuthAuditLog.create({
      ...entry,
      timestamp: new Date(),
    });
  } catch (error) {
    // En cas d'échec, on log l'erreur mais on ne fait pas échouer la requête principale
    console.error("[AUDIT] Échec de l'enregistrement:", error);
  }
}

/**
 * Récupère les logs d'audit pour un utilisateur (avec pagination).
 */
export async function getAuthAuditLogs(
  userId: string,
  options: { limit?: number; skip?: number; eventType?: AuthEventType } = {}
) {
  await connectDB();
  const { default: AuthAuditLog } = await import("@/models/AuthAuditLog");
  
  const query: Record<string, unknown> = { userId };
  if (options.eventType) query.eventType = options.eventType;
  
  return AuthAuditLog.find(query)
    .sort({ timestamp: -1 })
    .skip(options.skip || 0)
    .limit(options.limit || 50)
    .lean();
}

/**
 * Récupère les logs d'audit globaux (admin seulement).
 */
export async function getAllAuthAuditLogs(
  options: { limit?: number; skip?: number; eventType?: AuthEventType; userId?: string } = {}
) {
  await connectDB();
  const { default: AuthAuditLog } = await import("@/models/AuthAuditLog");
  
  const query: Record<string, unknown> = {};
  if (options.eventType) query.eventType = options.eventType;
  if (options.userId) query.userId = options.userId;
  
  return AuthAuditLog.find(query)
    .sort({ timestamp: -1 })
    .skip(options.skip || 0)
    .limit(options.limit || 100)
    .lean();
}
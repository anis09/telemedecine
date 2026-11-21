import mongoose, { Document, Schema } from "mongoose";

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

export interface IAuthAuditLog extends Document {
  eventType: AuthEventType;
  userId?: mongoose.Types.ObjectId;
  email?: string;
  ip?: string;
  userAgent?: string;
  details?: Record<string, unknown>;
  timestamp: Date;
  success: boolean;
  errorMessage?: string;
}

const AuthAuditLogSchema = new Schema<IAuthAuditLog>({
  eventType: {
    type: String,
    enum: [
      "LOGIN_SUCCESS",
      "LOGIN_FAILED",
      "LOGOUT",
      "REGISTER",
      "PASSWORD_RESET_REQUEST",
      "PASSWORD_RESET_SUCCESS",
      "PASSWORD_RESET_FAILED",
      "TOKEN_REFRESH",
      "TOKEN_REFRESH_FAILED",
      "EMAIL_VERIFY",
      "EMAIL_VERIFY_FAILED",
      "DOCTOR_VERIFICATION_SUBMITTED",
      "DOCTOR_VERIFICATION_APPROVED",
      "DOCTOR_VERIFICATION_REJECTED",
      "DOCTOR_VERIFICATION_SUSPENDED",
      "ADMIN_ACTION",
    ],
    required: true,
    index: true,
  },
  userId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    index: true,
  },
  email: {
    type: String,
    lowercase: true,
    trim: true,
    index: true,
  },
  ip: {
    type: String,
  },
  userAgent: {
    type: String,
  },
  details: {
    type: Schema.Types.Mixed,
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true,
  },
  success: {
    type: Boolean,
    required: true,
  },
  errorMessage: {
    type: String,
  },
});

// Index composé pour les requêtes fréquentes
AuthAuditLogSchema.index({ userId: 1, timestamp: -1 });
AuthAuditLogSchema.index({ eventType: 1, timestamp: -1 });
AuthAuditLogSchema.index({ email: 1, timestamp: -1 });

// TTL index : suppression automatique après 1 an (365 jours)
AuthAuditLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

export default mongoose.models.AuthAuditLog || mongoose.model<IAuthAuditLog>("AuthAuditLog", AuthAuditLogSchema);
import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema(
  {
    // Hash du token de rafraîchissement (pour ne pas stocker le token en clair)
    tokenHash: { type: String, required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    expiresAt: { type: Date, required: true, index: true },
    reason: { type: String, enum: ["LOGOUT", "REVOKED", "ROTATED", "SUSPENDED"], required: true },
  },
  { timestamps: true }
);

// TTL index pour nettoyage automatique des tokens expirés
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshTokenBlacklistDoc = InferSchemaType<typeof schema>;
export default (
  models.RefreshTokenBlacklist as Model<RefreshTokenBlacklistDoc> ||
  model<RefreshTokenBlacklistDoc>("RefreshTokenBlacklist", schema)
);
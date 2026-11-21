import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "ChatConversation", required: true, index: true },
    initiatorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    roomName: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["VOICE", "VIDEO"], required: true },
    status: { type: String, enum: ["RINGING", "ACTIVE", "ENDED", "REJECTED"], default: "RINGING" },
    startedAt: { type: Date },
    endedAt: { type: Date },
    expiresAt: { type: Date },
    purgeAt: { type: Date, index: { expires: 0 } },
  },
  { timestamps: true },
);

export type CallSessionDoc = InferSchemaType<typeof schema>;
export default (models.CallSession as Model<CallSessionDoc>) ||
  model<CallSessionDoc>("CallSession", schema);

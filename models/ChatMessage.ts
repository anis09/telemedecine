import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "ChatConversation", required: true },
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    senderName: { type: String, required: true },
    senderRole: { type: String, enum: ["PATIENT", "DOCTOR", "ADMIN"], required: true },
    content: { type: String, required: true, maxlength: 5000 },
    type: { type: String, enum: ["TEXT", "SYSTEM", "FILE"], default: "TEXT" },
    readBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
    deliveredTo: [{ type: Schema.Types.ObjectId, ref: "User" }],
    clientMessageId: { type: String, maxlength: 128 },
  },
  { timestamps: true }
);

schema.index({ conversationId: 1, createdAt: 1 });
schema.index({ senderId: 1, createdAt: -1 });
schema.index(
  { senderId: 1, clientMessageId: 1 },
  { unique: true, partialFilterExpression: { clientMessageId: { $type: "string" } } },
);

export type ChatMessageDoc = InferSchemaType<typeof schema>;
export default (models.ChatMessage as Model<ChatMessageDoc>) ||
  model<ChatMessageDoc>("ChatMessage", schema);
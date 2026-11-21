import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema(
  {
    participants: [
      {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        role: { type: String, enum: ["PATIENT", "DOCTOR", "ADMIN"], required: true },
        unreadCount: { type: Number, default: 0 },
        lastReadAt: { type: Date },
      },
    ],
    // Optional: link to appointment that created this conversation
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment" },
    // For admin-initiated conversations
    subject: { type: String, maxlength: 200 },
    lastMessageAt: { type: Date, default: Date.now },
    lastMessagePreview: { type: String, maxlength: 500 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schema.index({ "participants.userId": 1, lastMessageAt: -1 });
schema.index({ appointmentId: 1 }, { unique: true, sparse: true });

export type ChatConversationDoc = InferSchemaType<typeof schema>;
export default (models.ChatConversation as Model<ChatConversationDoc>) ||
  model<ChatConversationDoc>("ChatConversation", schema);
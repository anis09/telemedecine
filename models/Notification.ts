import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: [
        "CHAT_MESSAGE",
        "CALL_INCOMING",
        "APPOINTMENT_REQUEST",
        "APPOINTMENT_ACCEPTED",
        "APPOINTMENT_REFUSED",
        "APPOINTMENT_CANCELLED",
        "APPOINTMENT_REMINDER",
        "VERIFICATION_UPDATE",
        "SYSTEM",
      ],
      required: true,
    },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, required: true, maxlength: 1000 },
    data: { type: Schema.Types.Mixed },
    read: { type: Boolean, default: false },
    readAt: { type: Date },
  },
  { timestamps: true }
);

schema.index({ userId: 1, read: 1, createdAt: -1 });
schema.index({ userId: 1, type: 1 });

export type NotificationDoc = InferSchemaType<typeof schema>;
export default (models.Notification as Model<NotificationDoc>) ||
  model<NotificationDoc>("Notification", schema);
import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const documentSchema = new Schema(
  {
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true }, // octets
    uploadedAt: { type: Date, default: Date.now },
    description: String,
    // Chemin de stockage privé (hors dossier public)
    storagePath: { type: String, required: true },
  },
  { _id: false }
);

const historyEntrySchema = new Schema(
  {
    action: {
      type: String,
      enum: ["SUBMITTED", "APPROVED", "REJECTED", "CORRECTION_REQUESTED", "SUSPENDED", "REINSTATED"],
      required: true,
    },
    adminId: { type: Schema.Types.ObjectId, ref: "User" },
    adminName: String,
    timestamp: { type: Date, default: Date.now },
    reason: String,
    notes: String,
  },
  { _id: false }
);

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // Informations personnelles du candidat
    personalInfo: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      birthDate: { type: Date, required: true },
      address: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
    },
    // Informations professionnelles
    professionalInfo: {
      specialty: { type: String, required: true, trim: true },
      licenseNumber: { type: String, required: true, trim: true },
      professionalAddress: { type: String, required: true, trim: true },
      professionalCity: { type: String, required: true, trim: true },
    },
    // Documents justificatifs (stockage privé, jamais URLs publiques)
    documents: { type: [documentSchema], default: [] },
    // Statut de la demande de vérification
    status: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED", "NEEDS_CORRECTION", "SUSPENDED"],
      default: "PENDING",
      index: true,
    },
    submittedAt: { type: Date, default: Date.now },
    // Décision de l'administrateur
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedByName: String,
    reviewedAt: Date,
    rejectionReason: String,
    // Historique complet des actions de vérification
    verificationHistory: { type: [historyEntrySchema], default: [] },
  },
  { timestamps: true }
);

// Un candidat ne peut avoir qu'une seule demande active (la plus récente)
schema.index({ userId: 1, status: 1 });
schema.index({ licenseNumber: 1 }, { unique: true, partialFilterExpression: { status: { $nin: ["REJECTED"] } } });

export type DoctorVerificationApplicationDoc = InferSchemaType<typeof schema>;
export default (
  models.DoctorVerificationApplication as Model<DoctorVerificationApplicationDoc> ||
  model<DoctorVerificationApplicationDoc>("DoctorVerificationApplication", schema)
);

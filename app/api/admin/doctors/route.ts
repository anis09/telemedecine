import { NextRequest } from "next/server";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { json, serverError } from "@/lib/http";
import { Types } from "mongoose";

interface PopulatedUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  emailVerified: boolean;
}

/** Liste tous les profils médecins avec leur statut de vérification (admin uniquement). */
export async function GET(req: NextRequest) {
  const auth = await requireUser(req, ["ADMIN"]);
  if (auth.error) return auth.error;

  try {
    await connectDB();
    const profiles = await DoctorProfile.find()
      .populate<{ userId: PopulatedUser }>("userId", "name email role isActive emailVerified")
      .sort({ createdAt: -1 })
      .lean();

    const doctors = profiles.map((p) => {
      const u = p.userId;
      return {
        id: String(p._id),
        userId: String(u._id),
        userName: u.name,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        emailVerified: u.emailVerified,
        specialty: p.specialty,
        city: p.city,
        licenseNumber: p.licenseNumber,
        price: p.price,
        verified: p.verified,
        verificationStatus: p.verificationStatus,
        verifiedBy: p.verifiedBy ? String(p.verifiedBy) : null,
        verifiedAt: p.verifiedAt,
        rejectionReason: p.rejectionReason,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
    });

    return json({ doctors });
  } catch (e) {
    return serverError(e);
  }
}

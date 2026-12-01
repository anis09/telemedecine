
import { NextRequest } from "next/server";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { requireApprovedDoctor } from "@/lib/doctor-auth";
import { fail, json, serverError } from "@/lib/http";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

/** Récupérer le profil du médecin connecté (uniquement médecins approuvés). */
export async function GET(req: Request) {
  const auth = await requireApprovedDoctor(req);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    await connectDB();

    const profile = await DoctorProfile.findOne({
      userId: user.id,
    }).lean();

    if (!profile) {
      return fail(404, "Profil médecin introuvable.");
    }

    return json({ profile });
  } catch (e) {
    return serverError(e);
  }
}

/** Modifier le profil médecin existant (uniquement médecins approuvés). */
export async function PUT(req: NextRequest) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireApprovedDoctor(req);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const body = await req.json();

    const specialty = String(body.specialty ?? "").trim();
    const address = String(body.address ?? "").trim();
    const city = String(body.city ?? "").trim();
    const licenseNumber = String(body.licenseNumber ?? "").trim();
    const price = Number(body.price);

    if (!specialty || !address || !city || !licenseNumber) {
      return fail(400, "Veuillez remplir tous les champs obligatoires.");
    }

    if (!Number.isFinite(price) || price < 0) {
      return fail(400, "Le prix de consultation est invalide.");
    }

    await connectDB();

    const profile = await DoctorProfile.findOne({
      userId: user.id,
    });

    if (!profile) {
      return fail(404, "Profil médecin introuvable.");
    }

    profile.set({
      specialty,
      address,
      city,
      price,
      licenseNumber,
    });

    await profile.save();

    return json({
      message: "Profil mis à jour avec succès.",
      profile,
    });
  } catch (e) {
    return serverError(e);
  }
}

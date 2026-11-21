import type { AuthUser } from "@/lib/auth";
import DoctorProfile from "@/models/DoctorProfile";
import { connectDB } from "@/lib/mongodb";
import { fail } from "@/lib/http";

/**
 * Vérifie de manière stricte que l'utilisateur connecté est un médecin
 * pleinement autorisé. Toutes les conditions doivent être remplies :
 *
 * 1. Utilisateur authentifié (cookie access_token valide)
 * 2. Compte actif (isActive === true)
 * 3. Rôle DOCTOR assigné
 * 4. DoctorProfile existe pour cet utilisateur
 * 5. verificationStatus === "APPROVED"
 * 6. verified === true
 *
 * Toute vérification échouée renvoie HTTP 403.
 *
 * Cette fonction est la SEULE source de vérité pour l'accès médecin.
 * Ne jamais faire confiance au rôle envoyé par le frontend.
 */
export type DoctorAuthUser = AuthUser & { doctorProfileId: string };

export async function requireApprovedDoctor(
  req: Request
): Promise<
  | { user: DoctorAuthUser; error?: undefined }
  | { error: Response; user?: undefined }
> {
  // 1. Récupérer l'utilisateur depuis le cookie (vérification côté serveur)
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser(req);
  if (!user) {
    return { error: fail(401, "Non connecté.") };
  }

  // 2. Le compte doit être actif (déjà vérifié par getCurrentUser via isActive: true)
  const userActive = (user as { isActive?: boolean }).isActive !== false;
  if (!userActive) {
    return { error: fail(403, "Compte désactivé.") };
  }

  // 3. Le rôle doit être DOCTOR (jamais confiance au frontend)
  if (user.role !== "DOCTOR") {
    return { error: fail(403, "Accès réservé aux médecins vérifiés.") };
  }

  try {
    await connectDB();

    // 4. Le profil médecin doit exister
    const profile = await DoctorProfile.findOne({ userId: user.id })
      .select("verificationStatus verified isActive")
      .lean();

    if (!profile) {
      return { error: fail(403, "Profil médecin introuvable.") };
    }

    // 5. Le statut de vérification doit être APPROVED
    if (profile.verificationStatus !== "APPROVED") {
      return {
        error: fail(
          403,
          `Votre demande de vérification est ${profile.verificationStatus.toLowerCase()}. Accès médecin bloqué.`
        ),
      };
    }

    // 6. Le profil doit être marqué vérifié
    if (!profile.verified) {
      return { error: fail(403, "Profil médecin non vérifié.") };
    }

    return {
      user: {
        ...user,
        doctorProfileId: String(profile._id),
      } as DoctorAuthUser,
    };
  } catch {
    return { error: fail(500, "Erreur serveur lors de la vérification des permissions.") };
  }
}

/**
 * Vérifie qu'un utilisateur est un administrateur authentifié.
 * Utilisé pour les routes d'administration de vérification.
 */
export async function requireAdmin(
  req: Request
): Promise<
  | { user: AuthUser; error?: undefined }
  | { error: Response; user?: undefined }
> {
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser(req);
  if (!user) {
    return { error: fail(401, "Non connecté.") };
  }
  if (user.role !== "ADMIN") {
    return { error: fail(403, "Accès réservé aux administrateurs.") };
  }
  return { user };
}

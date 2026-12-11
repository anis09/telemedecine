import { NextRequest } from "next/server";
import UserModel from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { fail, json, serverError } from "@/lib/http";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";
import { logAuthEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

/**
 * PATCH /api/admin/users/[id]
 * Active/désactive un compte ou change son rôle (admin uniquement, CSRF protégé).
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;
  const adminUser = auth.user;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const { id } = await params;
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return fail(400, "Identifiant utilisateur invalide.");
    }

    const body = await req.json();
    const { isActive, role } = body;

    await connectDB();

    const user = await UserModel.findById(id);
    if (!user) return fail(404, "Utilisateur introuvable.");

    // Empêcher l'auto-modification du rôle
    if (role !== undefined && role !== user.role && String(user._id) === adminUser.id) {
      return fail(403, "Vous ne pouvez pas modifier votre propre rôle.");
    }

    // Empêcher de retirer le privilège admin du dernier administrateur
    if (role !== undefined && role !== "ADMIN" && user.role === "ADMIN") {
      const adminCount = await UserModel.countDocuments({ role: "ADMIN", isActive: true });
      if (adminCount <= 1) {
        return fail(403, "Impossible de retirer le privilège admin du dernier administrateur.");
      }
    }

    const updates: Record<string, unknown> = {};
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (role !== undefined && ["PATIENT", "DOCTOR", "ADMIN"].includes(role)) {
      updates.role = role;
    }

    if (Object.keys(updates).length === 0) {
      return fail(400, "Aucune modification fournie.");
    }

    await UserModel.updateOne({ _id: id }, { $set: updates });

    await logAuthEvent({
      eventType: "ADMIN_ACTION",
      userId: id,
      email: user.email,
      ip,
      userAgent,
      details: {
        adminId: adminUser.id,
        adminName: adminUser.name,
        action: "UPDATE_USER",
        updates,
      },
      success: true,
    });

    return json({ message: "Utilisateur mis à jour.", id });
  } catch (e) {
    return serverError(e);
  }
}

/**
 * DELETE /api/admin/users/[id]
 * Désactive un compte (soft delete via isActive=false) (admin uniquement, CSRF protégé).
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;
  const adminUser = auth.user;

  const ip = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    const { id } = await params;
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return fail(400, "Identifiant utilisateur invalide.");
    }

    await connectDB();

    const user = await UserModel.findById(id);
    if (!user) return fail(404, "Utilisateur introuvable.");

    // Empêcher l'auto-suppression
    if (String(user._id) === adminUser.id) {
      return fail(403, "Vous ne pouvez pas désactiver votre propre compte.");
    }

    // Empêcher de supprimer le dernier admin
    if (user.role === "ADMIN") {
      const adminCount = await UserModel.countDocuments({ role: "ADMIN", isActive: true });
      if (adminCount <= 1) {
        return fail(403, "Impossible de désactiver le dernier administrateur.");
      }
    }

    await UserModel.updateOne({ _id: id }, { $set: { isActive: false } });

    await logAuthEvent({
      eventType: "ADMIN_ACTION",
      userId: id,
      email: user.email,
      ip,
      userAgent,
      details: {
        adminId: adminUser.id,
        adminName: adminUser.name,
        action: "DEACTIVATE_USER",
      },
      success: true,
    });

    return json({ message: "Compte désactivé.", id });
  } catch (e) {
    return serverError(e);
  }
}

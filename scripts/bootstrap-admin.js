#!/usr/bin/env node
/**
 * Script de bootstrap administrateur pour RDV Santé.
 * Crée le premier compte administrateur si aucun n'existe.
 * 
 * Usage: ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=SecurePass123! node scripts/bootstrap-admin.js
 * Ou avec variables d'environnement : npm run bootstrap:admin
 */

import mongoose from "mongoose";
import { hashPassword, validatePasswordStrength } from "../lib/password";
import { connectDB } from "../lib/mongodb";
import UserModel from "../models/User";

async function bootstrapAdmin() {
  // Variables d'environnement requises
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || "Administrateur";

  if (!email || !password) {
    console.error("❌ Variables d'environnement manquantes :");
    console.error("   ADMIN_EMAIL - E-mail de l'administrateur");
    console.error("   ADMIN_PASSWORD - Mot de passe de l'administrateur (min 12 caractères, majuscule, minuscule, chiffre, spécial)");
    console.error("   ADMIN_NAME (optionnel) - Nom de l'administrateur");
    process.exit(1);
  }

  // Validation du mot de passe
  const pwError = validatePasswordStrength(password);
  if (pwError) {
    console.error(`❌ Mot de passe invalide : ${pwError}`);
    process.exit(1);
  }

  // Validation de l'e-mail
  if (!email.includes("@")) {
    console.error("❌ E-mail invalide");
    process.exit(1);
  }

  try {
    await connectDB();

    // Vérifier si un admin existe déjà
    const existingAdmin = await UserModel.findOne({ role: "ADMIN", isActive: true });
    if (existingAdmin) {
      console.log("✅ Un compte administrateur existe déjà :", existingAdmin.email);
      console.log("   Aucun bootstrap nécessaire.");
      process.exit(0);
    }

    // Vérifier si l'e-mail est déjà utilisé
    const existingUser = await UserModel.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      console.error(`❌ L'e-mail ${email} est déjà utilisé par un compte ${existingUser.role}`);
      process.exit(1);
    }

    // Créer le compte admin
    const passwordHash = await hashPassword(password);

    const admin = await UserModel.create({
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: "ADMIN",
      emailVerified: true,
      isActive: true,
    });

    console.log("✅ Compte administrateur créé avec succès :");
    console.log(`   ID: ${admin._id}`);
    console.log(`   Nom: ${admin.name}`);
    console.log(`   E-mail: ${admin.email}`);
    console.log(`   Rôle: ${admin.role}`);
    console.log("");
    console.log("🔐 Connectez-vous sur /login avec ces identifiants.");

  } catch (error) {
    console.error("❌ Erreur lors du bootstrap :", error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

// Exécution
bootstrapAdmin();
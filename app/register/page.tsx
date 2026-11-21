"use client";

import { useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";

type Role = "PATIENT" | "DOCTOR";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("PATIENT");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [isDoctorApplication, setIsDoctorApplication] = useState(false);

  // Champs spécifiques médecin
  const [specialty, setSpecialty] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [professionalAddress, setProfessionalAddress] = useState("");
  const [professionalCity, setProfessionalCity] = useState("");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload: { name: string; email: string; password: string; role: Role; specialty?: string; licenseNumber?: string; professionalAddress?: string; professionalCity?: string; phone?: string; birthDate?: string; address?: string; city?: string; documents?: unknown[] } = { name, email, password, role };

      if (role === "DOCTOR") {
        payload.specialty = specialty;
        payload.licenseNumber = licenseNumber;
        payload.professionalAddress = professionalAddress;
        payload.professionalCity = professionalCity;
        payload.phone = phone;
        payload.birthDate = birthDate;
        payload.address = address;
        payload.city = city;
        payload.documents = [];
      }

      const res = (await apiJson("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      })) as { isDoctorApplication?: boolean };

      setIsDoctorApplication(role === "DOCTOR" && res.isDoctorApplication === true);
      setDone(true);
    } catch (err) {
      const e = err as Error & { status?: number };
      setError(e.message || "Échec de l'inscription.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1>Inscription</h1>

        {done ? (
          <>
            {isDoctorApplication ? (
              <>
                <p>
                  Votre demande de médecin a été soumise avec succès. Vos
                  qualifications professionnelles sont en attente de vérification
                  par un administrateur.
                </p>
                <p>
                  Vous recevrez une notification dès que votre demande aura été
                  examinée.
                </p>
                <Link href="/login" className="btn-prendre-rdv">
                  Retour à la connexion
                </Link>
              </>
            ) : (
              <>
                <p>
                  Votre compte a été créé. Un e-mail de vérification a été
                  envoyé à <strong>{email}</strong>. Suivez le lien dans cet
                  e-mail pour activer votre compte, puis reconnectez-vous.
                </p>
                <Link href="/login" className="btn-prendre-rdv">
                  Retour à la connexion
                </Link>
              </>
            )}
          </>
        ) : (
          <>
            <p>Créez votre compte RDV Santé.</p>
            <form className="rdv-form" onSubmit={handleSubmit}>
              <div className="form-section">
                <div className="field">
                  <label htmlFor="name">Nom complet</label>
                  <input
                    id="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="email">Adresse e-mail</label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="password">Mot de passe</label>
                  <input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <small className="auth-hint">
                    Au moins 8 caractères, une majuscule et un chiffre.
                  </small>
                </div>
                <div className="field">
                  <label htmlFor="role">Profil</label>
                  <select
                    id="role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                  >
                    <option value="PATIENT">Patient</option>
                    <option value="DOCTOR">Médecin (demande de vérification)</option>
                  </select>
                </div>
              </div>

              {role === "DOCTOR" && (
                <div className="form-section doctor-application">
                  <h2>Informations professionnelles</h2>
                  <p className="auth-hint">
                    Tous les champs sont obligatoires. Votre demande sera
                    examinée par un administrateur avant activation de votre
                    compte médecin.
                  </p>
                  <div className="field">
                    <label htmlFor="specialty">Spécialité médicale</label>
                    <input
                      id="specialty"
                      type="text"
                      required
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="licenseNumber">Numéro de licence / Ordre</label>
                    <input
                      id="licenseNumber"
                      type="text"
                      required
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="professionalAddress">Adresse professionnelle</label>
                    <input
                      id="professionalAddress"
                      type="text"
                      required
                      value={professionalAddress}
                      onChange={(e) => setProfessionalAddress(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="professionalCity">Ville</label>
                    <input
                      id="professionalCity"
                      type="text"
                      required
                      value={professionalCity}
                      onChange={(e) => setProfessionalCity(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="phone">Téléphone professionnel</label>
                    <input
                      id="phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="birthDate">Date de naissance</label>
                    <input
                      id="birthDate"
                      type="date"
                      required
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="address">Adresse postale</label>
                    <input
                      id="address"
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="city">Ville postale</label>
                    <input
                      id="city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {error && <p className="auth-error">{error}</p>}
              <div className="form-section">
                <button type="submit" className="btn-prendre-rdv" disabled={loading}>
                  {loading ? "Création…" : "Créer mon compte"}
                </button>
              </div>
            </form>
            <p className="auth-hint">
              Déjà un compte ? <Link href="/login">Se connecter</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}

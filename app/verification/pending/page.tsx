"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";

export default function PendingVerificationPage() {
  const [status, setStatus] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Récupérer le statut de la demande de vérification du candidat
    apiJson<{ status?: string; submittedAt?: string } | null>("/api/doctor-verification/me")
      .then((data) => {
        if (data) {
          setStatus(data.status ?? null);
          setSubmittedAt(data.submittedAt ?? null);
        }
      })
      .catch(() => {
        // Si l'endpoint n'existe pas encore, on affiche le message par défaut
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="verification-page">
      <div className="verification-card">
        <h1>Votre demande de médecin est en attente</h1>

        {!loading && status && (
          <div className="status-badge status-pending">
            Statut : {status === "PENDING" ? "En attente de vérification" : status}
          </div>
        )}

        {!loading && submittedAt && (
          <p className="submitted-info">
            Soumis le : {new Date(submittedAt).toLocaleDateString("fr-FR")}
          </p>
        )}

        <p>
          Vos qualifications professionnelles sont en cours d&apos;examen par un
          administrateur. Vous ne pouvez pas encore accéder aux fonctionnalités
          réservées aux médecins.
        </p>

        <p>
          Vous recevrez une notification par e-mail dès que votre demande aura
          été approuvée ou rejetée.
        </p>

        <div className="verification-actions">
          <Link href="/patient" className="btn-prendre-rdv">
            Accéder à l&apos;espace patient
          </Link>
          <Link href="/login" className="btn-outline">
            Se déconnecter
          </Link>
        </div>
      </div>
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";

export default function RejectedVerificationPage() {
  const [reason, setReason] = useState<string | null>(null);
  const [reviewedAt, setReviewedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiJson<{ rejectionReason?: string; reviewedAt?: string } | null>(
      "/api/doctor-verification/me"
    )
      .then((data) => {
        if (data) {
          setReason(data.rejectionReason ?? null);
          setReviewedAt(data.reviewedAt ?? null);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="verification-page">
      <div className="verification-card">
        <h1>Votre demande de médecin a été rejetée</h1>

        {!loading && reason && (
          <div className="status-badge status-rejected">
            Statut : Rejeté
          </div>
        )}

        {!loading && reason && (
          <div className="rejection-reason">
            <strong>Motif :</strong> {reason}
          </div>
        )}

        {!loading && reviewedAt && (
          <p className="reviewed-info">
            Décision le : {new Date(reviewedAt).toLocaleDateString("fr-FR")}
          </p>
        )}

        <p>
          Votre demande de vérification professionnelle n&apos;a pas été approuvée.
          Vous conservez l&apos;accès aux fonctionnalités patient, mais vous ne
          pouvez pas accéder aux fonctionnalités réservées aux médecins.
        </p>

        <p>
          Vous pouvez soumettre une nouvelle demande après avoir corrigé les
          points mentionnés ci-dessus.
        </p>

        <div className="verification-actions">
          <Link href="/register" className="btn-prendre-rdv">
            Soumettre une nouvelle demande
          </Link>
          <Link href="/patient" className="btn-outline">
            Accéder à l&apos;espace patient
          </Link>
        </div>
      </div>
    </main>
  );
}

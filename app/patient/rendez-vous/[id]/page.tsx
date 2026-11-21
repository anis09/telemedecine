"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { STATUS_CLASSES } from "@/lib/appointments";
import { useAppointments } from "@/lib/useAppointments";
import { useUser } from "@/lib/session";

const LIST_URL = "/patient/rendez-vous";

export default function ConsulterRDV() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { appointments, loaded } = useAppointments();
  const user = useUser();
  const [messaging, setMessaging] = useState(false);

  const handleMessageDoctor = async () => {
    if (!appointment) return;
    setMessaging(true);
    try {
      const res = await fetch("/api/chat/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: appointment.doctorId, appointmentId: appointment.id }),
      });
      const data = await res.json();
      if (data.conversation) {
        window.location.href = `/patient/chat`;
      } else {
        alert("Impossible de démarrer la conversation");
      }
    } catch (error) {
      console.error("Failed to start conversation:", error);
      alert("Impossible de démarrer la conversation");
    } finally {
      setMessaging(false);
    }
  };

  if (!loaded) {
    return (
      <main className="rdv-page">
        <p>Chargement...</p>
      </main>
    );
  }

  // L'API ne renvoie que les rendez-vous du patient connecté
  const appointment = appointments.find((a) => a.id === id);

  if (!appointment) {
    return (
      <main className="rdv-page">
        <h1>Rendez-vous introuvable</h1>
        <Link href={LIST_URL} className="rdv-back">
          ← Retour à la liste
        </Link>
      </main>
    );
  }

  return (
    <main className="rdv-page">
      <Link href={LIST_URL} className="rdv-back">
        ← Retour à la liste
      </Link>

      <h1>Détail du rendez-vous</h1>

      <article className="rdv-card">
        <h2>{appointment.doctorName}</h2>

        <dl className="rdv-info">
          <div>
            <dt>Spécialité</dt>
            <dd>{appointment.specialty}</dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{appointment.date}</dd>
          </div>
          <div>
            <dt>Heure</dt>
            <dd>{appointment.time}</dd>
          </div>
          <div>
            <dt>Motif</dt>
            <dd>{appointment.reason}</dd>
          </div>
          <div>
            <dt>Statut</dt>
            <dd>
              <span className={`status-badge ${STATUS_CLASSES[appointment.status]}`}>
                {appointment.status}
              </span>
            </dd>
          </div>
          <div>
            <dt>Notes de consultation</dt>
            <dd>{appointment.notes || "Aucune note disponible"}</dd>
          </div>
        </dl>

        <div className="rdv-actions">
          {appointment.status === "En attente" && (
            <Link
              href={`/patient/rendez-vous/${appointment.id}/modifier`}
              className="btn-prendre-rdv"
            >
              Modifier ce rendez-vous
            </Link>
          )}
          {appointment.status === "Accepté" && (
            <>
              <p className="rdv-hint">
                Confirmé par le médecin : l&apos;horaire ne peut plus être modifié. Pour le
                changer, annulez le rendez-vous depuis la liste puis reprenez-en un.
              </p>
              <button
                onClick={handleMessageDoctor}
                disabled={messaging}
                className="btn-secondary"
              >
                {messaging ? "Ouverture..." : "Envoyer un message"}
              </button>
            </>
          )}
          {appointment.status === "Terminé" && (
            <Link href="/patient/feedbacks/form" className="btn-secondary">
              Laisser un avis
            </Link>
          )}
        </div>
      </article>
    </main>
  );
}

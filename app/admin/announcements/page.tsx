"use client";

import { useState } from "react";
import { apiJson } from "@/lib/api";

type TargetOption = "PATIENT" | "DOCTOR" | "ADMIN";

export default function AdminAnnouncementsPage() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetRole, setTargetRole] = useState<TargetOption>("PATIENT");
  const [targetUsers, setTargetUsers] = useState<string[]>([]);
  const [targetMode, setTargetMode] = useState<"role" | "users">("role");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const body: Record<string, unknown> = {
        title: title.trim(),
        message: message.trim(),
        type: "SYSTEM",
      };

      if (targetMode === "role") {
        body.targetRole = targetRole;
      } else {
        body.targetUserIds = targetUsers.filter(Boolean);
      }

      await apiJson("/api/admin/announcements", {
        method: "POST",
        body: JSON.stringify(body),
      });

      setSuccess("Annonce envoyée avec succès.");
      setTitle("");
      setMessage("");
      setTargetUsers([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Échec de l'envoi de l'annonce.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="admin-page">
      <div className="page-header">
        <h1>Centre d&apos;annonces</h1>
        <p className="subtitle">Envoyer des annonces à tous les utilisateurs ou à un groupe ciblé</p>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {success && <div className="success-banner">{success}</div>}

      <div className="card">
        <form onSubmit={handleSubmit} className="announce-form">
          <div className="form-section">
            <div className="field">
              <label>Titre de l&apos;annonce</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Maintenance programmée ce week-end"
              />
            </div>
            <div className="field">
              <label>Message</label>
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Contenu de l'annonce…"
              />
            </div>
          </div>

          <div className="form-section">
            <h3>Destinataires</h3>
            <div className="target-mode">
              <label>
                <input
                  type="radio"
                  checked={targetMode === "role"}
                  onChange={() => setTargetMode("role")}
                />
                Par rôle
              </label>
              <label>
                <input
                  type="radio"
                  checked={targetMode === "users"}
                  onChange={() => setTargetMode("users")}
                />
                Utilisateurs sélectionnés
              </label>
            </div>

            {targetMode === "role" && (
              <div className="field">
                <label>Rôle cible</label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value as TargetOption)}
                  className="filter-select"
                >
                  <option value="PATIENT">Tous les patients</option>
                  <option value="DOCTOR">Tous les médecins</option>
                  <option value="ADMIN">Tous les administrateurs</option>
                </select>
              </div>
            )}

            {targetMode === "users" && (
              <div className="field">
                <label>IDs utilisateurs (séparés par des virgules)</label>
                <input
                  type="text"
                  value={targetUsers.join(",")}
                  onChange={(e) =>
                    setTargetUsers(e.target.value.split(",").map((s) => s.trim()).filter(Boolean))
                  }
                  placeholder="64f7a1b2c3d4e5f6a7b8c9d0, ..."
                />
                <p className="hint">Sélectionnez des utilisateurs spécifiques par leur ID MongoDB.</p>
              </div>
            )}
          </div>

          <div className="form-actions">
            <button
              type="submit"
              disabled={loading}
              className="btn-prendre-rdv"
            >
              {loading ? "Envoi…" : "Envoyer l'annonce"}
            </button>
          </div>
        </form>
      </div>

      <div className="info-panel">
        <h3>Comment ça marche</h3>
        <ul>
          <li>Les annonces sont envoyées en temps réel via Socket.IO aux utilisateurs connectés.</li>
          <li>Chaque destinataire reçoit une notification de type &quot;SYSTEM&quot;.</li>
          <li>L&apos;action est enregistrée dans les journaux d&apos;activité.</li>
        </ul>
      </div>
    </main>
  );
}

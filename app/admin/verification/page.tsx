"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";

type Application = {
  id: string;
  userId: string;
  userName: string;
  email: string;
  userRole: string;
  isActive: boolean;
  emailVerified: boolean;
  personalInfo: {
    name: string;
    phone: string;
    birthDate: string;
    address: string;
    city: string;
  };
  professionalInfo: {
    specialty: string;
    licenseNumber: string;
    professionalAddress: string;
    professionalCity: string;
  };
  documents: Array<{
    fileName: string;
    mimeType: string;
    size: number;
    uploadedAt: string;
    description: string;
  }>;
  status: string;
  submittedAt: string;
  reviewedBy: { id: string; name: string } | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  verificationHistory: Array<{
    action: string;
    adminName: string;
    timestamp: string;
    reason: string | null;
    notes: string | null;
  }>;
};

type Stats = {
  PENDING: number;
  APPROVED: number;
  REJECTED: number;
  NEEDS_CORRECTION: number;
  SUSPENDED: number;
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "En attente",
  APPROVED: "Approuvé",
  REJECTED: "Rejeté",
  NEEDS_CORRECTION: "Correction requise",
  SUSPENDED: "Suspendu",
};

const STATUS_COLOR: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-green-100 text-green-800",
  REJECTED: "bg-red-100 text-red-800",
  NEEDS_CORRECTION: "bg-orange-100 text-orange-800",
  SUSPENDED: "bg-gray-100 text-gray-800",
};

export default function AdminVerificationPage() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [stats, setStats] = useState<Stats>({
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
    NEEDS_CORRECTION: 0,
    SUSPENDED: 0,
  });
  const [filter, setFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({});

  useEffect(() => {
    loadApplications();
  }, []);

  async function loadApplications() {
    setLoading(true);
    try {
      const res = await apiJson<{ items: Application[]; total: number }>(
        `/api/admin/doctor-applications?limit=100`
      );
      setApplications(res.items);
      const counts: Stats = {
        PENDING: 0,
        APPROVED: 0,
        REJECTED: 0,
        NEEDS_CORRECTION: 0,
        SUSPENDED: 0,
      };
      for (const app of res.items) {
        const key = app.status as keyof Stats;
        if (key in counts) counts[key] += 1;
      }
      setStats(counts);
    } catch {
      setError("Impossible de charger les demandes de vérification.");
    } finally {
      setLoading(false);
    }
  }

  const filtered = filter === "ALL" ? applications : applications.filter((a) => a.status === filter);

  async function handleAction(id: string, action: "APPROVE" | "REJECT" | "REQUEST_CORRECTION" | "SUSPEND" | "REINSTATE", reason: string) {
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await apiJson(`/api/admin/doctor-applications/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ action, reason }),
      });
      await loadApplications();
    } catch {
      setError("Échec de l'action de vérification.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  }

  return (
    <main className="admin-verification-page">
      <div className="page-header">
        <h1>Vérification des médecins</h1>
        <p className="subtitle">
          Demandes de vérification professionnelle des médecins
        </p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="stats-grid">
        <div className="stat-card stat-pending">
          <div className="stat-number">{stats.PENDING}</div>
          <div className="stat-label">En attente</div>
        </div>
        <div className="stat-card stat-approved">
          <div className="stat-number">{stats.APPROVED}</div>
          <div className="stat-label">Approuvés</div>
        </div>
        <div className="stat-card stat-rejected">
          <div className="stat-number">{stats.REJECTED}</div>
          <div className="stat-label">Rejetés</div>
        </div>
        <div className="stat-card stat-correction">
          <div className="stat-number">{stats.NEEDS_CORRECTION}</div>
          <div className="stat-label">Correction requise</div>
        </div>
        <div className="stat-card stat-suspended">
          <div className="stat-number">{stats.SUSPENDED}</div>
          <div className="stat-label">Suspendus</div>
        </div>
      </div>

      <div className="filter-bar">
        <label>Filtrer par statut :</label>
        {"PENDING|APPROVED|REJECTED|NEEDS_CORRECTION|SUSPENDED".split("|").map((s) => (
          <button
            key={s}
            className={`filter-btn ${filter === s ? "active" : ""}`}
            onClick={() => setFilter(s === "ALL" ? "ALL" : s)}
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
        <button
          className={`filter-btn ${filter === "ALL" ? "active" : ""}`}
          onClick={() => setFilter("ALL")}
        >
          Tous
        </button>
      </div>

      <div className="applications-table">
        <table>
          <thead>
            <tr>
              <th>Candidat</th>
              <th>E-mail</th>
              <th>Spécialité</th>
              <th>Licence</th>
              <th>Statut</th>
              <th>Soumis le</th>
              <th>Décision</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8}>Chargement…</td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={8}>Aucune demande trouvée.</td>
              </tr>
            ) : (
              filtered.map((app) => (
                <tr key={app.id}>
                  <td>
                    <div className="app-candidate">
                      <strong>{app.userName}</strong>
                      <br />
                      <small>{app.personalInfo.phone}</small>
                    </div>
                  </td>
                  <td>{app.email}</td>
                  <td>{app.professionalInfo.specialty}</td>
                  <td>{app.professionalInfo.licenseNumber}</td>
                  <td>
                    <span className={`status-badge ${STATUS_COLOR[app.status]}`}>
                      {STATUS_LABEL[app.status] || app.status}
                    </span>
                  </td>
                  <td>{new Date(app.submittedAt).toLocaleDateString("fr-FR")}</td>
                  <td>
                    {app.reviewedBy ? (
                      <div>
                        {app.reviewedBy.name}<br />
                        <small>
                          {app.reviewedAt ? new Date(app.reviewedAt).toLocaleDateString("fr-FR") : ""}
                        </small>
                      </div>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="actions-cell">
                    {app.status === "PENDING" || app.status === "NEEDS_CORRECTION" || app.status === "SUSPENDED" ? (
                      <>
                        <button
                          className="btn-approve"
                          disabled={actionLoading[app.id]}
                          onClick={() => {
                            const r = window.prompt("Motif d'approbation (optionnel) :");
                            if (r !== null) handleAction(app.id, "APPROVE", r);
                          }}
                        >
                          {actionLoading[app.id] ? "…" : "Approuver"}
                        </button>
                        <button
                          className="btn-reject"
                          disabled={actionLoading[app.id]}
                          onClick={() => {
                            const r = window.prompt("Motif du rejet :");
                            if (r !== null) handleAction(app.id, "REJECT", r);
                          }}
                        >
                          {actionLoading[app.id] ? "…" : "Rejeter"}
                        </button>
                        <button
                          className="btn-correction"
                          disabled={actionLoading[app.id]}
                          onClick={() => {
                            const r = window.prompt("Informations complémentaires requises :");
                            if (r !== null) handleAction(app.id, "REQUEST_CORRECTION", r);
                          }}
                        >
                          {actionLoading[app.id] ? "…" : "Correction"}
                        </button>
                      </>
                    ) : app.status === "APPROVED" ? (
                      <button
                        className="btn-suspend"
                        disabled={actionLoading[app.id]}
                        onClick={() => {
                          const r = window.prompt("Motif de suspension :");
                          if (r !== null) handleAction(app.id, "SUSPEND", r);
                        }}
                      >
                        {actionLoading[app.id] ? "…" : "Suspendre"}
                      </button>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="history-panel">
        <h3>Historique des vérifications</h3>
        {filtered.length > 0 && (
          <ul>
            {filtered.flatMap((app) =>
              app.verificationHistory.map((h) => ({
                ...h,
                applicationId: app.id,
                candidateName: app.userName,
              }))
            ).map((h) => (
              <li key={`${h.applicationId}-${h.timestamp}`}>
                <strong>{h.adminName}</strong>{" "}
                {h.action === "APPROVED"
                  ? "a approuvé"
                  : h.action === "REJECTED"
                  ? "a rejeté"
                  : h.action === "CORRECTION_REQUESTED"
                  ? "a demandé une correction"
                  : h.action === "SUSPENDED"
                  ? "a suspendu"
                  : h.action === "REINSTATED"
                  ? "a réintégré"
                  : h.action}
                {" "}
                pour <strong>{h.candidateName}</strong>
                <br />
                <small>
                  {new Date(h.timestamp).toLocaleString("fr-FR")}{" "}
                  {h.reason ? `— ${h.reason}` : ""}
                </small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

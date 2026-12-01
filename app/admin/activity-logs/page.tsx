"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import KpiCard from "@/components/KpiCard";

type LogItem = {
  id: string;
  eventType: string;
  userId?: string;
  email?: string;
  ip?: string;
  userAgent?: string;
  details?: Record<string, unknown>;
  timestamp: string;
  success: boolean;
  errorMessage?: string;
  adminName?: string;
};

type EventFilter = "ALL" | "ADMIN_ACTION" | "LOGIN_SUCCESS" | "LOGIN_FAILED" | "DOCTOR_VERIFICATION_APPROVED" | "DOCTOR_VERIFICATION_REJECTED" | "REGISTER";

const EVENT_LABEL: Record<string, string> = {
  ADMIN_ACTION: "Action admin",
  LOGIN_SUCCESS: "Connexion",
  LOGIN_FAILED: "Échec connexion",
  DOCTOR_VERIFICATION_APPROVED: "Médecin approuvé",
  DOCTOR_VERIFICATION_REJECTED: "Médecin rejeté",
  REGISTER: "Inscription",
};

export default function AdminActivityLogsPage() {
  const [items, setItems] = useState<LogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(50);
  const [eventFilter, setEventFilter] = useState<EventFilter>("ALL");
  const [userIdFilter, setUserIdFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (eventFilter !== "ALL") params.set("eventType", eventFilter);
        if (userIdFilter) params.set("userId", userIdFilter);

        const res = await apiJson<{
          items: LogItem[];
          total: number;
        }>(`/api/admin/activity-logs?${params.toString()}`);
        if (!cancelled) {
          setItems(res.items);
          setTotal(res.total);
        }
      } catch {
        if (!cancelled) setError("Impossible de charger les journaux d'activité.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [page, eventFilter, userIdFilter, limit]);

  const totalPages = Math.ceil(total / limit);

  return (
    <main className="admin-page">
      <div className="page-header">
        <h1>Journaux d&apos;activité</h1>
        <p className="subtitle">Trace des actions administratives et d&apos;authentification</p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="toolbar">
        <div className="filter-group">
          <label>Type d&apos;événement</label>
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value as EventFilter)}
            className="filter-select"
          >
            <option value="ALL">Tous les événements</option>
            <option value="ADMIN_ACTION">Action admin</option>
            <option value="LOGIN_SUCCESS">Connexion réussie</option>
            <option value="LOGIN_FAILED">Échec de connexion</option>
            <option value="DOCTOR_VERIFICATION_APPROVED">Médecin approuvé</option>
            <option value="DOCTOR_VERIFICATION_REJECTED">Médecin rejeté</option>
            <option value="REGISTER">Inscription</option>
          </select>
        </div>
        <div className="filter-group">
          <label>Utilisateur (email)</label>
          <input
            type="text"
            placeholder="Email ou ID utilisateur"
            value={userIdFilter}
            onChange={(e) => setUserIdFilter(e.target.value)}
            className="filter-input"
          />
        </div>
      </div>

      <div className="stats-summary">
        <KpiCard label="Total événements" value={total} tone="teal" />
        <KpiCard
          label="Actions admin"
          value={items.filter((l) => l.eventType === "ADMIN_ACTION").length}
          tone="slate"
        />
        <KpiCard
          label="Échecs de connexion"
          value={items.filter((l) => l.eventType === "LOGIN_FAILED").length}
          tone="red"
        />
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Horodatage</th>
              <th>Événement</th>
              <th>Utilisateur</th>
              <th>Admin</th>
              <th>Détails</th>
              <th>Statut</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6}>Chargement&hellip;</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6}>Aucun journal trouv&eacute;.</td>
              </tr>
            ) : (
              items.map((log) => (
                <tr key={log.id}>
                  <td>
                    <span className="date">{new Date(log.timestamp).toLocaleDateString("fr-FR")}</span>
                    <br />
                    <span className="time" style={{ fontSize: "0.8rem", color: "#64748b" }}>
                      {new Date(log.timestamp).toLocaleTimeString("fr-FR")}
                    </span>
                  </td>
                  <td>
                    <span className={`status-badge ${log.success ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                      {EVENT_LABEL[log.eventType] || log.eventType}
                    </span>
                  </td>
                  <td>
                    {log.email || "—"}
                    {log.userId && <br />}
                    <span className="user-id" style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                      {log.userId || ""}
                    </span>
                  </td>
                  <td>{log.adminName || "—"}</td>
                  <td>
                    {log.details && (
                      <details className="details-expand">
                        <summary style={{ cursor: "pointer", color: "#087f8c", fontSize: "0.85rem" }}>
                          Voir détails
                        </summary>
                        <pre style={{ fontSize: "0.75rem", marginTop: "6px", color: "#64748b" }}>
                          {JSON.stringify(log.details, null, 2)}
                        </pre>
                      </details>
                    )}
                  </td>
                  <td>
                    <span className={`status-badge ${log.success ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                      {log.success ? "Succès" : "Échec"}
                    </span>
                    {log.errorMessage && (
                      <span className="error-msg" style={{ fontSize: "0.75rem", color: "#b42335", display: "block", marginTop: "2px" }}>
                        {log.errorMessage}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="pagination">
          <button
            disabled={page === 1 || loading}
            onClick={() => setPage(page - 1)}
            className="page-btn"
          >
            Précédent
          </button>
          <span className="page-info">Page {page} sur {totalPages}</span>
          <button
            disabled={page >= totalPages || loading}
            onClick={() => setPage(page + 1)}
            className="page-btn"
          >
            Suivant
          </button>
        </div>
      )}
    </main>
  );
}

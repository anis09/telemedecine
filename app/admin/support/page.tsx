"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import KpiCard from "@/components/KpiCard";

type FeedbackItem = {
  id: string;
  userId: string;
  userName: string;
  doctorId: string;
  doctorName: string;
  appointmentId: string;
  type: string;
  rating?: number;
  subject?: string;
  content: string;
  response?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
};

type StatusFilter = "ALL" | "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
type TypeFilter = "ALL" | "REVIEW" | "COMPLAINT";

const TYPE_LABEL: Record<string, string> = {
  REVIEW: "Avis",
  COMPLAINT: "Réclamation",
};

const TYPE_COLOR: Record<string, string> = {
  REVIEW: "bg-blue-100 text-blue-800",
  COMPLAINT: "bg-rose-100 text-rose-800",
};

const STATUS_COLOR: Record<string, string> = {
  OPEN: "bg-amber-100 text-amber-800",
  IN_PROGRESS: "bg-blue-100 text-blue-800",
  RESOLVED: "bg-green-100 text-green-800",
  CLOSED: "bg-gray-100 text-gray-800",
};

export default function AdminSupportPage() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (typeFilter !== "ALL") params.set("type", typeFilter);
        if (q) params.set("q", q);

        const res = await apiJson<{
          items: FeedbackItem[];
          total: number;
        }>(`/api/admin/feedbacks?${params.toString()}`);
        if (!cancelled) {
          setItems(res.items);
          setTotal(res.total);
        }
      } catch {
        if (!cancelled) setError("Impossible de charger les réclamations et avis.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [page, statusFilter, typeFilter, q, limit]);

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await apiJson(`/api/admin/feedbacks/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (typeFilter !== "ALL") params.set("type", typeFilter);
        if (q) params.set("q", q);
        const res = await apiJson<{
          items: FeedbackItem[];
          total: number;
        }>(`/api/admin/feedbacks?${params.toString()}`);
        setItems(res.items);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    } catch {
      setError("Échec de la mise à jour du statut.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <main className="admin-page">
      <div className="page-header">
        <h1>Support et réclamations</h1>
        <p className="subtitle">Avis patients et réclamations à traiter</p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="toolbar">
        <div className="search-box">
          <input
            type="text"
            placeholder="Rechercher par contenu, sujet, utilisateur…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="search-input"
          />
        </div>
        <div className="filter-group">
          <label>Type</label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            className="filter-select"
          >
            <option value="ALL">Tous les types</option>
            <option value="REVIEW">Avis</option>
            <option value="COMPLAINT">Réclamation</option>
          </select>
        </div>
        <div className="filter-group">
          <label>Statut</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="filter-select"
          >
            <option value="ALL">Tous les statuts</option>
            <option value="OPEN">Ouvert</option>
            <option value="IN_PROGRESS">En cours</option>
            <option value="RESOLVED">Résolu</option>
            <option value="CLOSED">Fermé</option>
          </select>
        </div>
      </div>

      <div className="stats-summary">
        <KpiCard label="Total" value={total} tone="teal" />
        <KpiCard label="Réclamations" value={items.filter((f) => f.type === "COMPLAINT").length} tone="red" />
        <KpiCard label="Ouverts" value={items.filter((f) => f.status === "OPEN").length} tone="amber" />
        <KpiCard label="En cours" value={items.filter((f) => f.status === "IN_PROGRESS").length} tone="green" />
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Utilisateur</th>
              <th>Médecin concerné</th>
              <th>Type</th>
              <th>Contenu</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6}>Chargement&hellip;</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6}>Aucune réclamation ou avis trouv&eacute;.</td>
              </tr>
            ) : (
              items.map((f) => (
                <tr key={f.id}>
                  <td>
                    <div className="user-cell">
                      <div className="user-avatar">{f.userName.charAt(0).toUpperCase()}</div>
                      <div>
                        <strong>{f.userName}</strong>
                      </div>
                    </div>
                  </td>
                  <td>{f.doctorName}</td>
                  <td>
                    <span className={`status-badge ${TYPE_COLOR[f.type]}`}>
                      {TYPE_LABEL[f.type] || f.type}
                    </span>
                    {f.rating && <span className="rating" style={{ marginLeft: "6px", fontSize: "0.85rem" }}>{f.rating}/5</span>}
                  </td>
                  <td>
                    <div className="content-preview">
                      {f.subject ? <strong>{f.subject}</strong> : ""}
                      {f.subject && <br />}
                      {f.content.length > 100 ? f.content.slice(0, 100) + "&hellip;" : f.content}
                    </div>
                    {f.response && (
                      <div className="response-preview" style={{ marginTop: "6px", fontSize: "0.85rem", color: "#087f8c" }}>
                        Réponse: {f.response}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`status-badge ${STATUS_COLOR[f.status]}`}>
                      {f.status}
                    </span>
                  </td>
                  <td className="actions-cell">
                    <select
                      disabled={actionLoading[f.id]}
                      value={f.status}
                      onChange={(e) => handleUpdateStatus(f.id, e.target.value)}
                      className="status-select"
                    >
                      <option value="OPEN">Ouvert</option>
                      <option value="IN_PROGRESS">En cours</option>
                      <option value="RESOLVED">Résolu</option>
                      <option value="CLOSED">Fermé</option>
                    </select>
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

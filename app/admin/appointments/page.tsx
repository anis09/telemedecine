"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import KpiCard from "@/components/KpiCard";

type AppointmentItem = {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  date: string;
  time: string;
  reason: string;
  status: string;
  notes: string;
  cancelReason?: string;
};

type StatusFilter = "ALL" | "PENDING" | "ACCEPTED" | "REFUSED" | "CANCELLED" | "DONE";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "En attente",
  ACCEPTED: "Accepté",
  REFUSED: "Refus&eacute;",
  CANCELLED: "Annul&eacute;",
  DONE: "Termin&eacute;",
};

const STATUS_COLOR: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  ACCEPTED: "bg-green-100 text-green-800",
  REFUSED: "bg-red-100 text-red-800",
  CANCELLED: "bg-gray-100 text-gray-800",
  DONE: "bg-teal-100 text-teal-800",
};

export default function AdminAppointmentsPage() {
  const [items, setItems] = useState<AppointmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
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
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);
        if (q) params.set("q", q);

        const res = await apiJson<{
          items: AppointmentItem[];
          total: number;
        }>(`/api/admin/appointments?${params.toString()}`);
        if (!cancelled) {
          setItems(res.items);
          setTotal(res.total);
        }
      } catch {
        if (!cancelled) setError("Impossible de charger les rendez-vous.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [page, statusFilter, dateFrom, dateTo, q, limit]);

  const handleCancel = async (id: string) => {
    if (!window.confirm("Confirmez l&apos;annulation de ce rendez-vous ?")) return;
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await apiJson(`/api/admin/appointments/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);
        if (q) params.set("q", q);
        const res = await apiJson<{
          items: AppointmentItem[];
          total: number;
        }>(`/api/admin/appointments?${params.toString()}`);
        setItems(res.items);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    } catch {
      setError("Échec de l&apos;annulation du rendez-vous.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await apiJson(`/api/admin/appointments/${encodeURIComponent(id)}`, {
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
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);
        if (q) params.set("q", q);
        const res = await apiJson<{
          items: AppointmentItem[];
          total: number;
        }>(`/api/admin/appointments?${params.toString()}`);
        setItems(res.items);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    } catch {
      setError("Échec de la modification du statut.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <main className="admin-page">
      <div className="page-header">
        <h1>Gestion des rendez-vous</h1>
        <p className="subtitle">Tous les rendez-vous de la plateforme</p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="toolbar">
        <div className="search-box">
          <input
            type="text"
            placeholder="Rechercher patient, médecin, spécialité…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="search-input"
          />
        </div>
        <div className="filter-group">
          <label>Statut</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="filter-select"
          >
            <option value="ALL">Tous les statuts</option>
            <option value="PENDING">En attente</option>
            <option value="ACCEPTED">Accept&eacute;</option>
            <option value="REFUSED">Refus&eacute;</option>
            <option value="CANCELLED">Annul&eacute;</option>
            <option value="DONE">Termin&eacute;</option>
          </select>
        </div>
        <div className="filter-group">
          <label>Du</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="filter-input"
          />
        </div>
        <div className="filter-group">
          <label>Au</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="filter-input"
          />
        </div>
      </div>

      <div className="stats-summary">
        <KpiCard label="Total" value={total} tone="teal" />
        <KpiCard label="En attente" value={items.filter((a) => a.status === "PENDING").length} tone="amber" />
        <KpiCard label="Accept&eacute;s" value={items.filter((a) => a.status === "ACCEPTED").length} tone="green" />
        <KpiCard label="Termin&eacute;s" value={items.filter((a) => a.status === "DONE").length} tone="slate" />
        <KpiCard label="Annul&eacute;s" value={items.filter((a) => a.status === "CANCELLED").length} tone="red" />
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Patient</th>
              <th>Médecin</th>
              <th>Spécialité</th>
              <th>Date / Heure</th>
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
                <td colSpan={6}>Aucun rendez-vous trouv&eacute;.</td>
              </tr>
            ) : (
              items.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div className="user-cell">
                      <div className="user-avatar">{a.patientName.charAt(0).toUpperCase()}</div>
                      <div>
                        <strong>{a.patientName}</strong>
                      </div>
                    </div>
                  </td>
                  <td>{a.doctorName}</td>
                  <td>{a.specialty}</td>
                  <td>
                    <strong>{a.date}</strong> <br />
                    <span className="time">{a.time}</span>
                  </td>
                  <td>
                    <span className={`status-badge ${STATUS_COLOR[a.status]}`}>
                      {STATUS_LABEL[a.status] || a.status}
                    </span>
                  </td>
                  <td className="actions-cell">
                    {a.status !== "CANCELLED" && (
                      <button
                        type="button"
                        disabled={actionLoading[a.id]}
                        onClick={() => handleCancel(a.id)}
                        className="action-btn btn-cancel"
                      >
                        {actionLoading[a.id] ? "&hellip;" : "Annuler"}</button>
                    )}
                    <select
                      disabled={actionLoading[a.id] || a.status === "CANCELLED"}
                      value={a.status}
                      onChange={(e) => handleStatusChange(a.id, e.target.value)}
                      className="role-select"
                    >
                      <option value="PENDING">En attente</option>
                      <option value="ACCEPTED">Accept&eacute;</option>
                      <option value="REFUSED">Refus&eacute;</option>
                      <option value="CANCELLED">Annul&eacute;</option>
                      <option value="DONE">Termin&eacute;</option>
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
            Pr&eacute;c&eacute;dent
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

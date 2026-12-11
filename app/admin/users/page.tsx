"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import KpiCard from "@/components/KpiCard";

type UserItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  emailVerified: boolean;
  phone?: string;
  birthDate?: string;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
};

type RoleFilter = "ALL" | "PATIENT" | "DOCTOR" | "ADMIN";
type StatusFilter = "ALL" | "ACTIVE" | "SUSPENDED";

const ROLE_LABEL: Record<string, string> = {
  PATIENT: "Patient",
  DOCTOR: "Médecin",
  ADMIN: "Administrateur",
};

const ROLE_COLOR: Record<string, string> = {
  PATIENT: "bg-blue-100 text-blue-800",
  DOCTOR: "bg-green-100 text-green-800",
  ADMIN: "bg-purple-100 text-purple-800",
};

export default function AdminUsersPage() {
  const [items, setItems] = useState<UserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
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
        if (q) params.set("q", q);
        if (roleFilter !== "ALL") params.set("role", roleFilter);
        if (statusFilter !== "ALL") params.set("isActive", statusFilter === "ACTIVE" ? "true" : "false");

        const res = await apiJson<{ items: UserItem[]; total: number }>(
          `/api/admin/users?${params.toString()}`
        );
        if (!cancelled) {
          setItems(res.items);
          setTotal(res.total);
        }
      } catch {
        if (!cancelled) setError("Impossible de charger les utilisateurs.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [page, q, roleFilter, statusFilter, limit]);

  const handleToggleActive = async (id: string, current: boolean) => {
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await apiJson(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !current }),
      });
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (q) params.set("q", q);
        if (roleFilter !== "ALL") params.set("role", roleFilter);
        if (statusFilter !== "ALL") params.set("isActive", statusFilter === "ACTIVE" ? "true" : "false");
        const res = await apiJson<{ items: UserItem[]; total: number }>(
          `/api/admin/users?${params.toString()}`
        );
        setItems(res.items);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    } catch {
      setError("Échec de la modification du compte.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleChangeRole = async (id: string, newRole: string) => {
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await apiJson(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ role: newRole }),
      });
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (q) params.set("q", q);
        if (roleFilter !== "ALL") params.set("role", roleFilter);
        if (statusFilter !== "ALL") params.set("isActive", statusFilter === "ACTIVE" ? "true" : "false");
        const res = await apiJson<{ items: UserItem[]; total: number }>(
          `/api/admin/users?${params.toString()}`
        );
        setItems(res.items);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    } catch {
      setError("Échec de la modification du rôle.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <main className="admin-page">
      <div className="page-header">
        <h1>Gestion des utilisateurs</h1>
        <p className="subtitle">Comptes patients, médecins et administrateurs</p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="toolbar">
        <div className="search-box">
          <input
            type="text"
            placeholder="Rechercher par nom, email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="search-input"
          />
        </div>
        <div className="filter-group">
          <label>Rôle</label>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            className="filter-select"
          >
            <option value="ALL">Tous les rôles</option>
            <option value="PATIENT">Patient</option>
            <option value="DOCTOR">Médecin</option>
            <option value="ADMIN">Administrateur</option>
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
            <option value="ACTIVE">Actifs</option>
            <option value="SUSPENDED">Suspendus</option>
          </select>
        </div>
      </div>

      <div className="stats-summary">
        <KpiCard label="Utilisateurs totaux" value={total} tone="teal" />
        <KpiCard label="Actifs" value={items.filter((u) => u.isActive).length} tone="green" />
        <KpiCard label="Suspendus" value={items.filter((u) => !u.isActive).length} tone="red" />
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Utilisateur</th>
              <th>Email</th>
              <th>Rôle</th>
              <th>Statut</th>
              <th>Inscription</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6}>Chargement…</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6}>Aucun utilisateur trouvé.</td>
              </tr>
            ) : (
              items.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="user-cell">
                      <div className="user-avatar">{u.name.charAt(0).toUpperCase()}</div>
                      <div>
                        <strong>{u.name}</strong>
                        <br />
                        <span className="user-id">ID: {u.id}</span>
                      </div>
                    </div>
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <span className={`status-badge ${ROLE_COLOR[u.role]}`}>
                      {ROLE_LABEL[u.role] || u.role}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`status-badge ${
                        u.isActive ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                      }`}
                    >
                      {u.isActive ? "Actif" : "Suspendu"}
                    </span>
                  </td>
                  <td>{new Date(u.createdAt).toLocaleDateString("fr-FR")}</td>
                  <td className="actions-cell">
                    <button
                      type="button"
                      disabled={actionLoading[u.id]}
                      onClick={() => handleToggleActive(u.id, u.isActive)}
                      className={`action-btn ${
                        u.isActive ? "btn-suspend" : "btn-restore"
                      }`}
                    >
                      {actionLoading[u.id] ? "…" : u.isActive ? "Suspendre" : "Restaurer"}
                    </button>
                    {u.role !== "ADMIN" && (
                      <select
                        disabled={actionLoading[u.id]}
                        value={u.role}
                        onChange={(e) => handleChangeRole(u.id, e.target.value)}
                        className="role-select"
                      >
                        <option value="PATIENT">Patient</option>
                        <option value="DOCTOR">Médecin</option>
                        <option value="ADMIN">Administrateur</option>
                      </select>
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

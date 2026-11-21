"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";

type DashboardStats = {
  totalUsers: number;
  totalDoctors: number;
  totalPatients: number;
  totalAdmins: number;
  pendingVerifications: number;
  approvedDoctors: number;
  recentLogins: number;
  recentRegistrations: number;
};

type RecentActivity = {
  id: string;
  type: "LOGIN" | "REGISTER" | "DOCTOR_VERIFICATION" | "ADMIN_ACTION";
  userName: string;
  userEmail: string;
  timestamp: string;
  details?: string;
};

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activities, setActivities] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadDashboard() {
    setLoading(true);
    try {
      const [statsRes, activityRes] = await Promise.all([
        apiJson<DashboardStats>("/api/admin/dashboard/stats"),
        apiJson<{ items: RecentActivity[] }>("/api/admin/dashboard/activity?limit=10"),
      ]);
      setStats(statsRes);
      setActivities(activityRes.items);
    } catch {
      setError("Impossible de charger le tableau de bord.");
    } finally {
      setLoading(false);
    }
  }

  const statCards = [
    { label: "Utilisateurs totaux", value: stats?.totalUsers ?? 0, color: "stat-blue", icon: "👥" },
    { label: "Médecins vérifiés", value: stats?.approvedDoctors ?? 0, color: "stat-green", icon: "🩺" },
    { label: "Patients", value: stats?.totalPatients ?? 0, color: "stat-purple", icon: "👤" },
    { label: "Demandes en attente", value: stats?.pendingVerifications ?? 0, color: "stat-amber", icon: "⏳" },
    { label: "Administrateurs", value: stats?.totalAdmins ?? 0, color: "stat-red", icon: "🛡️" },
    { label: "Connexions (24h)", value: stats?.recentLogins ?? 0, color: "stat-teal", icon: "🔐" },
    { label: "Inscriptions (24h)", value: stats?.recentRegistrations ?? 0, color: "stat-indigo", icon: "📝" },
  ];

  return (
    <main className="admin-dashboard">
      <div className="page-header">
        <h1>Tableau de bord administrateur</h1>
        <p className="subtitle">Vue d'ensemble de la plateforme RDV Santé</p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="stats-grid">
        {statCards.map((card) => (
          <div key={card.label} className={`stat-card ${card.color}`}>
            <div className="stat-icon">{card.icon}</div>
            <div className="stat-number">{card.value}</div>
            <div className="stat-label">{card.label}</div>
          </div>
        ))}
      </div>

      <div className="dashboard-sections">
        <section className="section-card">
          <h2>Actions rapides</h2>
          <div className="quick-actions">
            <Link href="/admin/verification" className="action-btn">
              <span className="action-icon">✅</span>
              <div>
                <strong>Vérification médecins</strong>
                <br />
                <small>Gérer les demandes en attente</small>
              </div>
            </Link>
            <Link href="/admin/users" className="action-btn">
              <span className="action-icon">👥</span>
              <div>
                <strong>Gestion utilisateurs</strong>
                <br />
                <small>Voir et modifier les comptes</small>
              </div>
            </Link>
            <Link href="/admin/audit-logs" className="action-btn">
              <span className="action-icon">📋</span>
              <div>
                <strong>Journaux d'audit</strong>
                <br />
                <small>Activité d'authentification</small>
              </div>
            </Link>
            <Link href="/admin/settings" className="action-btn">
              <span className="action-icon">⚙️</span>
              <div>
                <strong>Paramètres</strong>
                <br />
                <small>Configuration de la plateforme</small>
              </div>
            </Link>
            <Link href="/admin/chat" className="action-btn">
              <span className="action-icon">✉</span>
              <div>
                <strong>Messages</strong>
                <br />
                <small>Communiquer avec les utilisateurs</small>
              </div>
            </Link>
          </div>
        </section>

        <section className="section-card">
          <h2>Activité récente</h2>
          {loading ? (
            <div className="loading">Chargement…</div>
          ) : activities.length === 0 ? (
            <div className="empty-state">Aucune activité récente.</div>
          ) : (
            <ul className="activity-list">
              {activities.map((activity) => (
                <li key={activity.id} className="activity-item">
                  <div className="activity-icon">
                    {activity.type === "LOGIN" && "🔐"}
                    {activity.type === "REGISTER" && "📝"}
                    {activity.type === "DOCTOR_VERIFICATION" && "✅"}
                    {activity.type === "ADMIN_ACTION" && "🛡️"}
                  </div>
                  <div className="activity-content">
                    <div className="activity-header">
                      <strong>{activity.userName}</strong>
                      <span className="activity-time">
                        {new Date(activity.timestamp).toLocaleString("fr-FR")}
                      </span>
                    </div>
                    <div className="activity-details">
                      {activity.userEmail}
                      {activity.details && ` — ${activity.details}`}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
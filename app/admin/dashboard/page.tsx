"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import Link from "next/link";
import KpiCard from "@/components/KpiCard";

type DashboardStats = {
  totalUsers: number;
  totalDoctors: number;
  totalPatients: number;
  totalAdmins: number;
  suspendedUsers: number;
  pendingVerifications: number;
  approvedDoctors: number;
  rejectedDoctors: number;
  totalAppointments: number;
  pendingAppointments: number;
  acceptedAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  upcomingAppointments: number;
  totalMessages: number;
  unreadAdminMessages: number;
  recentRegistrations: number;
};

type RecentActivity = {
  id: string;
  eventType: string;
  userName?: string;
  email: string;
  timestamp: string;
  details?: Record<string, unknown>;
  success: boolean;
  adminName?: string;
};

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activities, setActivities] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [statsRes, activityRes] = await Promise.all([
          apiJson<DashboardStats>("/api/admin/dashboard/stats"),
          apiJson<{ items: RecentActivity[] }>("/api/admin/activity-logs?limit=10"),
        ]);
        if (!cancelled) {
          setStats(statsRes);
          setActivities(activityRes.items);
        }
      } catch {
        if (!cancelled) setError("Impossible de charger le tableau de bord.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const statCards = [
    { label: "Utilisateurs totaux", value: stats?.totalUsers ?? 0, tone: "teal" as const, icon: "👥" },
    { label: "Patients", value: stats?.totalPatients ?? 0, tone: "slate" as const, icon: "👤" },
    { label: "Médecins", value: stats?.totalDoctors ?? 0, tone: "green" as const, icon: "🩺" },
    { label: "Administrateurs", value: stats?.totalAdmins ?? 0, tone: "slate" as const, icon: "🛡️" },
    { label: "Suspendus", value: stats?.suspendedUsers ?? 0, tone: "red" as const, icon: "⏸️" },
    { label: "Demandes en attente", value: stats?.pendingVerifications ?? 0, tone: "amber" as const, icon: "⏳" },
    { label: "Rendez-vous totaux", value: stats?.totalAppointments ?? 0, tone: "teal" as const, icon: "📅" },
    { label: "Rendez-vous à venir", value: stats?.upcomingAppointments ?? 0, tone: "slate" as const, icon: "⏰" },
    { label: "Messages", value: stats?.totalMessages ?? 0, tone: "green" as const, icon: "✉️" },
    { label: "Non lus", value: stats?.unreadAdminMessages ?? 0, tone: "red" as const, icon: "🔔" },
  ];

  return (
    <main className="admin-page">
      <div className="page-header">
        <h1>Tableau de bord administrateur</h1>
        <p className="subtitle">Vue d&apos;ensemble de la plateforme RDV Santé</p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="kpi-grid">
        {statCards.map((card) => (
          <KpiCard
            key={card.label}
            label={card.label}
            value={card.value}
            tone={card.tone}
          />
        ))}
      </div>

      <div className="dashboard-sections">
        <section className="section-card">
          <h2>Actions rapides</h2>
          <div className="quick-actions">
            <Link href="/admin/verification" className="action-btn">
              <span className="action-icon">✅</span>
              <div>
                <strong>V&eacute;rification m&eacute;decins</strong>
                <br />
                <small>{stats?.pendingVerifications} demande(s) en attente</small>
              </div>
            </Link>
            <Link href="/admin/users" className="action-btn">
              <span className="action-icon">👥</span>
              <div>
                <strong>Gestion utilisateurs</strong>
                <br />
                <small>{stats?.totalUsers} compte(s) au total</small>
              </div>
            </Link>
            <Link href="/admin/appointments" className="action-btn">
              <span className="action-icon">📅</span>
              <div>
                <strong>Rendez-vous</strong>
                <br />
                <small>{stats?.pendingAppointments} en attente</small>
              </div>
            </Link>
            <Link href="/admin/activity-logs" className="action-btn">
              <span className="action-icon">📋</span>
              <div>
                <strong>Journaux d&apos;activit&eacute;</strong>
                <br />
                <small>Trace des actions admin</small>
              </div>
            </Link>
            <Link href="/admin/announcements" className="action-btn">
              <span className="action-icon">✉</span>
              <div>
                <strong>Annonces</strong>
                <br />
                <small>Communiquer avec les utilisateurs</small>
              </div>
            </Link>
            <Link href="/admin/support" className="action-btn">
              <span className="action-icon">🎧</span>
              <div>
                <strong>Support &amp; r&eacute;clamations</strong>
                <br />
                <small>Gérer les avis et plaintes</small>
              </div>
            </Link>
            <Link href="/admin/chat" className="action-btn">
              <span className="action-icon">💬</span>
              <div>
                <strong>Messagerie</strong>
                <br />
                <small>{stats?.unreadAdminMessages} message(s) non lu(s)</small>
              </div>
            </Link>
          </div>
        </section>

        <section className="section-card">
          <h2>Activit&eacute; r&eacute;cente</h2>
          {loading ? (
            <div className="loading">Chargement&hellip;</div>
          ) : activities.length === 0 ? (
            <div className="empty-state">Aucune activit&eacute; r&eacute;cente.</div>
          ) : (
            <ul className="activity-list">
              {activities.map((activity) => (
                <li key={activity.id} className="activity-item">
                  <div className="activity-icon">
                    {activity.eventType === "LOGIN_SUCCESS" && "🔐"}
                    {activity.eventType === "REGISTER" && "📝"}
                    {activity.eventType?.startsWith("DOCTOR_VERIFICATION") && "✅"}
                    {activity.eventType === "ADMIN_ACTION" && "🛡️"}
                    {activity.eventType === "LOGIN_FAILED" && "❌"}
                  </div>
                  <div className="activity-content">
                    <div className="activity-header">
                      <strong>{activity.adminName || activity.userName || "Inconnu"}</strong>
                      <span className="activity-time">
                        {new Date(activity.timestamp).toLocaleString("fr-FR")}
                      </span>
                    </div>
                    <div className="activity-details">
                      {activity.email}
                      {activity.details && ` &mdash; ${JSON.stringify(activity.details).slice(0, 100)}`}
                    </div>
                  </div>
                  <span
                    className={`status-badge ${
                      activity.success ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                    }`}
                  >
                    {activity.success ? "OK" : "ÉCHEC"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

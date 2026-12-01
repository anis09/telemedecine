"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { clearSession, useSession } from "@/lib/session";
import { SEGMENT_BY_ROLE, SPACE_LABEL, segmentFromPath, type RoleSegment } from "@/lib/roles";
import { apiFetch } from "@/lib/api";
import OnlineBadge from "./OnlineBadge";
import InstallButton from "./InstallButton";
import { useEffect, useState } from "react";
import { useSocket } from "@/components/chat/SocketProvider";

type MenuItem = {
  label: string;
  href: string;
  match?: string;
  exact?: boolean;
  icon: string;
};

const MENUS: Record<RoleSegment, MenuItem[]> = {
  patient: [
    { label: "Médecins", href: "/patient", exact: true, icon: "▦" },
    { label: "Mes rendez-vous", href: "/patient/rendez-vous", icon: "▣" },
    { label: "Mes ordonnances", href: "/patient/ordonnances", icon: "📄" },
    {
      label: "Mes réclamations & feedback",
      href: "/patient/feedbacks/dashboard",
      match: "/patient/feedbacks",
      icon: "✎",
    },
    { label: "Forum patients", href: "/patient/forum", icon: "❝" },
    { label: "Messages", href: "/patient/chat", icon: "✉" },
    { label: "Notifications", href: "/patient/notifications", icon: "🔔" },
  ],
  medecin: [
    { label: "Tableau de bord", href: "/medecin", exact: true, icon: "▦" },
    { label: "Profile", href: "/medecin/profil", icon: "▣" },
    { label: "Rendez-vous patients", href: "/medecin/rendez-vous", icon: "▣" },
    {
      label: "Gestion des ordonnances",
      href: "/medecin/ordonnances",
      match: "/medecin/ordonnances",
      icon: "📄",
    },
    {
      label: "Médicaments",
      href: "/medecin/medicaments",
      match: "/medecin/medicaments",
      icon: "💊",
    },
    {
      label: "Gestion du stock",
      href: "/medecin/stock",
      match: "/medecin/stock",
      icon: "📦",
    },
    {
      label: "Réclamations & feedback",
      href: "/medecin/feedbacks/dashboard",
      match: "/medecin/feedbacks",
      icon: "✎",
    },
    { label: "Forum patients", href: "/medecin/forum", icon: "❝" },
    { label: "Messages", href: "/medecin/chat", icon: "✉" },
    { label: "Notifications", href: "/medecin/notifications", icon: "🔔" },
  ],
  admin: [
    { label: "Tableau de bord", href: "/admin/dashboard", exact: true, icon: "▦" },
    { label: "Utilisateurs", href: "/admin/users", icon: "👥" },
    { label: "Rendez-vous", href: "/admin/appointments", icon: "📅" },
    { label: "Vérification médecins", href: "/admin/verification", icon: "✅" },
    { label: "Profils médecins", href: "/admin/doctors", icon: "👨‍⚕️" },
    { label: "Journaux d'activité", href: "/admin/activity-logs", icon: "📋" },
    { label: "Annonces", href: "/admin/announcements", icon: "✉" },
    { label: "Support & réclamations", href: "/admin/support", icon: "🎧" },
    { label: "Messages", href: "/admin/chat", icon: "💬" },
    { label: "Notifications", href: "/admin/notifications", icon: "🔔" },
  ],
};

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useSession();
  const { onNotification } = useSocket();
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    if (!user) return;
    fetch("/api/chat/notifications?unreadOnly=true&limit=100")
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (typeof data?.unreadCount === "number") setUnreadNotifications(data.unreadCount);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!user) return;
    return onNotification(() => setUnreadNotifications((count) => count + 1));
  }, [user, onNotification]);

  const segment: RoleSegment =
    segmentFromPath(pathname) ?? (user ? SEGMENT_BY_ROLE[user.role] : "patient");

  const isActive = (item: MenuItem) => {
    if (item.exact) return pathname === item.href;
    const prefix = item.match ?? item.href;
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  };

  return (
    <aside className="sidebar">
      <Link href={`/${segment}`} className="sidebar-brand">
        <Image src="/med.png" alt="Logo RDV Santé" width={44} height={44} priority />
        <span>
          <strong>RDV Santé</strong>
          <br />
          <small>{SPACE_LABEL[segment]}</small>
        </span>
      </Link>

      <nav className="sidebar-nav" aria-label="Navigation principale">
        {MENUS[segment].map((item) => {
          const active = isActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`sidebar-link ${active ? "active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <span className="sidebar-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              {item.label === "Notifications" && unreadNotifications > 0 && (
                <span className="ml-auto min-w-5 rounded-full bg-red-500 px-1.5 py-0.5 text-center text-xs font-bold text-white">
                  {unreadNotifications > 99 ? "99+" : unreadNotifications}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-status">
          <OnlineBadge />
          <InstallButton />
        </div>
        {user && (
          <div className="sidebar-user">
            <span className="sidebar-user-name">{user.name}</span>
            <span className="sidebar-user-role">{SPACE_LABEL[segment]}</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await apiFetch("/api/auth/logout", { method: "POST" });
                } catch {
                  // Ignorer l'échec CSRF/serveur : on déconnecte localement de toute façon.
                }
                clearSession();
                router.replace("/login");
              }}
              className="sidebar-logout"
            >
              Déconnexion
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

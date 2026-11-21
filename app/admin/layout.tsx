import type { ReactNode } from "react";
import RoleGuard from "@/components/RoleGuard";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RoleGuard segment="admin">{children}</RoleGuard>;
}
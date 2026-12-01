import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { markAllNotificationsAsRead } from "@/lib/chat/service";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

export async function POST(request: NextRequest) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(request);
  const csrf = csrfProtection(request, sessionToken);
  if (!csrf.valid) return csrf.response!;

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    await markAllNotificationsAsRead({ id: user.id, name: user.name, role: user.role });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST /api/chat/notifications/read-all error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

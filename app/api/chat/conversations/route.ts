import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getConversations, getOrCreateConversation } from "@/lib/chat/service";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const conversations = await getConversations({
      id: user.id,
      name: user.name,
      role: user.role,
    });

    return NextResponse.json({ conversations });
  } catch (error) {
    console.error("GET /api/chat/conversations error:", error);
    if (error instanceof Error && "code" in error) {
      const chatError = error as { code: string; message: string };
      return NextResponse.json({ error: chatError.message }, { status: chatError.code === "FORBIDDEN" ? 403 : 400 });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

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

    const body = await request.json();
    const { targetUserId, appointmentId, subject } = body;

    if (!targetUserId) {
      return NextResponse.json({ error: "ID utilisateur cible requis" }, { status: 400 });
    }

    const conversation = await getOrCreateConversation(
      { id: user.id, name: user.name, role: user.role },
      targetUserId,
      appointmentId,
      subject,
    );

    return NextResponse.json({ conversation });
  } catch (error) {
    console.error("POST /api/chat/conversations error:", error);
    if (error instanceof Error && "code" in error) {
      const chatError = error as { code: string; message: string };
      return NextResponse.json({ error: chatError.message }, { status: chatError.code === "FORBIDDEN" ? 403 : 400 });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getConversationMessages, sendMessage } from "@/lib/chat/service";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get("limit") || "50");
    const before = searchParams.get("before") ? new Date(searchParams.get("before")!) : undefined;

    const messages = await getConversationMessages(
      { id: user.id, name: user.name, role: user.role },
      id,
      limit,
      before,
    );

    return NextResponse.json({ messages });
  } catch (error) {
    console.error("GET /api/chat/conversations/[id]/messages error:", error);
    if (error instanceof Error && "code" in error) {
      const chatError = error as { code: string; message: string };
      return NextResponse.json({ error: chatError.message }, { status: chatError.code === "FORBIDDEN" ? 403 : 404 });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(request);
  const csrf = csrfProtection(request, sessionToken);
  if (!csrf.valid) return csrf.response!;

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json() as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Corps de requête invalide." }, { status: 400 });
    }
    const content = body.content;
    const type = body.type;
    const clientMessageId = body.clientMessageId;

    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "Contenu requis" }, { status: 400 });
    }
    if (content.trim().length > 5000) {
      return NextResponse.json({ error: "Le message ne doit pas dépasser 5000 caractères" }, { status: 400 });
    }
    if (type !== undefined && type !== "TEXT" && type !== "FILE") {
      return NextResponse.json({ error: "Type de message invalide" }, { status: 400 });
    }
    if (
      clientMessageId !== undefined &&
      (typeof clientMessageId !== "string" || clientMessageId.length < 1 || clientMessageId.length > 128)
    ) {
      return NextResponse.json({ error: "Identifiant de message invalide." }, { status: 400 });
    }

    const message = await sendMessage(
      { id: user.id, name: user.name, role: user.role },
      id,
      content.trim(),
      type || "TEXT",
      clientMessageId,
    );

    return NextResponse.json({ message });
  } catch (error) {
    console.error("POST /api/chat/conversations/[id]/messages error:", error);
    if (error instanceof Error && "code" in error) {
      const chatError = error as { code: string; message: string };
      const status = {
        VALIDATION: 400,
        UNAUTHENTICATED: 401,
        FORBIDDEN: 403,
        NOT_FOUND: 404,
        CONFLICT: 409,
      }[chatError.code as "VALIDATION" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT"] || 500;
      return NextResponse.json({ error: chatError.message }, { status });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { markMessagesAsRead } from "@/lib/chat/service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const { id } = await params;

    await markMessagesAsRead(
      { id: user.id, name: user.name, role: user.role },
      id,
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST /api/chat/conversations/[id]/read error:", error);
    if (error instanceof Error && "code" in error) {
      const chatError = error as { code: string; message: string };
      return NextResponse.json({ error: chatError.message }, { status: chatError.code === "FORBIDDEN" ? 403 : 404 });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { markNotificationAsRead } from "@/lib/chat/service";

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

    await markNotificationAsRead(
      { id: user.id, name: user.name, role: user.role },
      id,
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST /api/chat/notifications/[id]/read error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
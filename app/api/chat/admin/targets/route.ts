import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAdminChatTargets } from "@/lib/chat/service";

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Accès réservé aux administrateurs" }, { status: 403 });
    }

    const targets = await getAdminChatTargets();
    return NextResponse.json({ targets });
  } catch (error) {
    console.error("GET /api/chat/admin/targets error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
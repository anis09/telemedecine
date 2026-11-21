import { NextRequest, NextResponse } from "next/server";
import CallSession from "@/models/CallSession";
import ChatConversation from "@/models/ChatConversation";
import User from "@/models/User";
import { getCurrentUser } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  try {
    await connectDB();
    const call = await CallSession.findOne({
      recipientId: user.id,
      status: "RINGING",
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 }).lean();
    if (!call) return NextResponse.json({ call: null });
    if (!call.expiresAt || call.expiresAt.getTime() <= Date.now()) {
      return NextResponse.json({ call: null });
    }

    const conversation = await ChatConversation.findOne({
      _id: call.conversationId,
      "participants.userId": user.id,
      isActive: true,
    }).select("_id").lean();
    if (!conversation) return NextResponse.json({ call: null });

    const initiator = await User.findById(call.initiatorId).select("name").lean();
    if (!initiator) return NextResponse.json({ call: null });

    return NextResponse.json({
      call: {
        callId: String(call._id),
        conversationId: String(call.conversationId),
        roomName: call.roomName,
        kind: call.kind,
        initiatorName: initiator.name,
        expiresAt: call.expiresAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("GET pending chat call error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

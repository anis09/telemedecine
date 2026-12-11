import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import ChatConversation from "@/models/ChatConversation";
import CallSession, { type CallSessionDoc } from "@/models/CallSession";
import Notification from "@/models/Notification";
import { connectDB } from "@/lib/mongodb";
import { getCurrentUser } from "@/lib/auth";
import { emitToUser } from "@/lib/realtime";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

const RING_TIMEOUT_MS = 60_000;
const MAX_CALL_DURATION_MS = 8 * 60 * 60 * 1000;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(request);
  const csrf = csrfProtection(request, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const user = await getCurrentUser(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  try {
    const { id } = await params;
    if (!Types.ObjectId.isValid(id))
      return NextResponse.json({ error: "Conversation invalide" }, { status: 400 });

    const body = await request.json() as { kind?: unknown };
    if (!body || typeof body !== "object" || Array.isArray(body))
      return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 });
    const kind = body.kind === "VOICE" ? "VOICE" : body.kind === "VIDEO" ? "VIDEO" : null;
    if (!kind) return NextResponse.json({ error: "Type d'appel invalide" }, { status: 400 });

    await connectDB();
    const conversation = await ChatConversation.findById(id).lean();
    if (!conversation) return NextResponse.json({ error: "Conversation introuvable" }, { status: 404 });

    const participant = conversation.participants.find(
      (entry) => entry.userId.toString() === user.id,
    );
    if (!participant)
      return NextResponse.json({ error: "Vous n'êtes pas participant à cette conversation" }, { status: 403 });

    const recipient = conversation.participants.find(
      (entry) => entry.userId.toString() !== user.id,
    );
    if (!recipient)
      return NextResponse.json({ error: "Destinataire introuvable" }, { status: 404 });

    const participantIds = [user.id, recipient.userId.toString()];
    const staleCalls = await CallSession.find({
      status: "RINGING",
      createdAt: { $lte: new Date(Date.now() - RING_TIMEOUT_MS) },
      $or: [
        { initiatorId: { $in: participantIds } },
        { recipientId: { $in: participantIds } },
      ],
    }).select("_id initiatorId recipientId");
    if (staleCalls.length) {
      await CallSession.updateMany(
        { _id: { $in: staleCalls.map((call) => call._id) }, status: "RINGING" },
        { $set: {
          status: "ENDED",
          endedAt: new Date(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          purgeAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        } },
      );
      for (const staleCall of staleCalls) {
        await Notification.updateOne(
          { type: "CALL_INCOMING", "data.callId": staleCall._id.toString(), read: false },
          { $set: { read: true, readAt: new Date() } },
        );
        emitToUser(staleCall.initiatorId.toString(), "call:ended", { callId: staleCall._id.toString() });
        emitToUser(staleCall.recipientId.toString(), "call:ended", { callId: staleCall._id.toString() });
      }
    }

    const activeCall = await CallSession.findOne({
      status: { $in: ["RINGING", "ACTIVE"] },
      $or: [
        { initiatorId: { $in: participantIds } },
        { recipientId: { $in: participantIds } },
      ],
    }).lean();
    if (activeCall)
      return NextResponse.json({ error: "Un participant est déjà en appel." }, { status: 409 });

    const roomName = `rdv-${crypto.randomBytes(18).toString("hex")}`;
    const expiresAt = new Date(Date.now() + RING_TIMEOUT_MS);
    const call = await CallSession.create({
      conversationId: id,
      initiatorId: user.id,
      recipientId: recipient.userId,
      roomName,
      kind,
      status: "RINGING",
      expiresAt,
      purgeAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const payload = {
      callId: String(call._id),
      conversationId: id,
      roomName,
      kind,
      initiatorName: user.name,
      expiresAt: expiresAt.toISOString(),
    };
    const notification = await Notification.create({
      userId: recipient.userId,
      type: "CALL_INCOMING",
      title: "Appel entrant",
      message: `${user.name} vous appelle.`,
      data: { callId: String(call._id), conversationId: id, kind },
    });
    emitToUser(recipient.userId.toString(), "notification:new", {
      id: String(notification._id),
      userId: recipient.userId.toString(),
      type: notification.type,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      read: notification.read,
      createdAt: notification.createdAt.toISOString(),
      updatedAt: notification.updatedAt.toISOString(),
    });
    emitToUser(recipient.userId.toString(), "call:incoming", payload);

    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    console.error("POST conversation call error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(request);
  const csrf = csrfProtection(request, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const user = await getCurrentUser(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  try {
    const { id } = await params;
    if (!Types.ObjectId.isValid(id))
      return NextResponse.json({ error: "Conversation invalide" }, { status: 400 });

    const body = await request.json() as { action?: unknown; callId?: unknown };
    if (!body || typeof body !== "object" || Array.isArray(body))
      return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 });
    const action = body.action;
    if (action !== "ACCEPT" && action !== "REJECT" && action !== "END")
      return NextResponse.json({ error: "Action invalide" }, { status: 400 });
    if (typeof body.callId !== "string" || !Types.ObjectId.isValid(body.callId))
      return NextResponse.json({ error: "Appel invalide" }, { status: 400 });

    await connectDB();
    const call = await CallSession.findOne({
      _id: body.callId,
      conversationId: id,
    });
    if (!call) return NextResponse.json({ error: "Appel introuvable" }, { status: 404 });

    const initiatorId = call.initiatorId.toString();
    const recipientId = call.recipientId.toString();
    const isInitiator = initiatorId === user.id;
    const isRecipient = recipientId === user.id;
    if (!isInitiator && !isRecipient)
      return NextResponse.json({ error: "Appel non autorisé" }, { status: 403 });
    if (action !== "END" && !isRecipient)
      return NextResponse.json({ error: "Seul le destinataire peut répondre à cet appel." }, { status: 403 });
    const now = new Date();
    const otherId = isInitiator ? recipientId : initiatorId;
    const callExpired = call.expiresAt
      ? call.expiresAt.getTime() <= now.getTime()
      : now.getTime() - call.createdAt.getTime() > RING_TIMEOUT_MS;
    if (action === "ACCEPT" && callExpired) {
      const expiredCall = await CallSession.findOneAndUpdate(
        { _id: call._id, status: "RINGING", expiresAt: { $lte: now } },
        { $set: {
          status: "ENDED",
          endedAt: now,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          purgeAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        } },
        { new: true },
      );
      if (expiredCall) {
        await Notification.updateOne(
          { userId: recipientId, type: "CALL_INCOMING", "data.callId": String(call._id), read: false },
          { $set: { read: true, readAt: now } },
        );
        emitToUser(initiatorId, "call:ended", { callId: String(call._id) });
        emitToUser(recipientId, "call:ended", { callId: String(call._id) });
      }
      return NextResponse.json({ error: "L'appel a expiré ou n'est plus en attente." }, { status: 410 });
    }

    const statusFilter: CallSessionDoc["status"] | { $in: CallSessionDoc["status"][] } =
      action === "END" ? { $in: ["RINGING", "ACTIVE"] } : "RINGING";
    const update: Partial<CallSessionDoc> =
      action === "ACCEPT"
        ? {
          status: "ACTIVE",
          startedAt: now,
          expiresAt: new Date(now.getTime() + MAX_CALL_DURATION_MS),
          purgeAt: new Date(now.getTime() + MAX_CALL_DURATION_MS + 24 * 60 * 60 * 1000),
        }
        : {
          status: action === "REJECT" ? "REJECTED" : "ENDED",
          endedAt: now,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          purgeAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        };
    const updatedCall = await CallSession.findOneAndUpdate(
      {
        _id: call._id,
        status: statusFilter,
        ...(action === "END" ? {} : { recipientId: user.id }),
      },
      { $set: update },
      { new: true },
    );
    if (!updatedCall)
      return NextResponse.json({ error: "L'appel n'est plus dans un état permettant cette action." }, { status: 409 });

    if (action === "ACCEPT") {
      await Notification.updateOne(
        { userId: user.id, type: "CALL_INCOMING", "data.callId": String(updatedCall._id), read: false },
        { $set: { read: true, readAt: now } },
      );
      emitToUser(initiatorId, "call:accepted", { callId: String(updatedCall._id), roomName: updatedCall.roomName });
      emitToUser(recipientId, "call:accepted", { callId: String(updatedCall._id), roomName: updatedCall.roomName });
    } else if (action === "REJECT") {
      await Notification.updateOne(
        { userId: recipientId, type: "CALL_INCOMING", "data.callId": String(updatedCall._id), read: false },
        { $set: { read: true, readAt: now } },
      );
      emitToUser(initiatorId, "call:rejected", { callId: String(updatedCall._id) });
      emitToUser(recipientId, "call:rejected", { callId: String(updatedCall._id) });
    } else {
      await Notification.updateOne(
        { userId: recipientId, type: "CALL_INCOMING", "data.callId": String(updatedCall._id), read: false },
        { $set: { read: true, readAt: now } },
      );
      emitToUser(otherId, "call:ended", { callId: String(updatedCall._id) });
      emitToUser(user.id, "call:ended", { callId: String(updatedCall._id) });
    }

    return NextResponse.json({ success: true, status: updatedCall.status });
  } catch (error) {
    console.error("PATCH conversation call error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

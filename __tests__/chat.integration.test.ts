import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDB } from "@/lib/mongodb";
import { markMessagesAsRead, sendMessage, type Actor } from "@/lib/chat/service";
import ChatConversation from "@/models/ChatConversation";
import ChatMessage from "@/models/ChatMessage";
import Notification from "@/models/Notification";
import User from "@/models/User";

vi.mock("@/lib/realtime", () => ({
  emitToUser: vi.fn(),
  emitToConversation: vi.fn(),
  emitBroadcast: vi.fn(),
}));

function findSystemMongoBinary(): string | undefined {
  if (process.platform !== "win32") return undefined;
  const serverDirectory = join(process.env.ProgramFiles || "C:\\Program Files", "MongoDB", "Server");
  if (!existsSync(serverDirectory)) return undefined;
  const versions = readdirSync(serverDirectory).sort().reverse();
  return versions
    .map((version) => join(serverDirectory, version, "bin", "mongod.exe"))
    .find(existsSync);
}

describe("chat message delivery", () => {
  let mongo: MongoMemoryServer | undefined;
  const originalMongoUri = process.env.MONGODB_URI;

  beforeAll(async () => {
    const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || findSystemMongoBinary();
    mongoose.set("autoIndex", false);
    mongo = await MongoMemoryServer.create(
      systemBinary ? { binary: { systemBinary } } : undefined,
    );
    process.env.MONGODB_URI = mongo.getUri("rdv-chat-test");
    await connectDB();
  }, 300_000);

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    await Promise.all([
      ChatConversation.syncIndexes(),
      ChatMessage.syncIndexes(),
      Notification.syncIndexes(),
      User.syncIndexes(),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
    if (originalMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = originalMongoUri;

    const cache = globalThis as typeof globalThis & {
      _mongoose?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
    };
    if (cache._mongoose) {
      cache._mongoose.conn = null;
      cache._mongoose.promise = null;
    }
  });

  it("persists one message for a retried send and marks it read for the recipient", async () => {
    const patient = await User.create({
      name: "Synthetic Patient",
      email: "patient@example.test",
      role: "PATIENT",
    });
    const doctor = await User.create({
      name: "Synthetic Doctor",
      email: "doctor@example.test",
      role: "DOCTOR",
    });
    const conversation = await ChatConversation.create({
      participants: [
        { userId: patient._id, role: "PATIENT", unreadCount: 0 },
        { userId: doctor._id, role: "DOCTOR", unreadCount: 0 },
      ],
    });
    const patientActor: Actor = {
      id: String(patient._id),
      name: patient.name,
      role: "PATIENT",
    };
    const doctorActor: Actor = {
      id: String(doctor._id),
      name: doctor.name,
      role: "DOCTOR",
    };
    const clientMessageId = "retry-safe-message-1";

    const first = await sendMessage(
      patientActor,
      String(conversation._id),
      "Bonjour",
      "TEXT",
      clientMessageId,
    );
    const retry = await sendMessage(
      patientActor,
      String(conversation._id),
      "Bonjour",
      "TEXT",
      clientMessageId,
    );

    expect(retry.id).toBe(first.id);
    expect(await ChatMessage.countDocuments({ conversationId: conversation._id })).toBe(1);
    expect(await Notification.countDocuments({ userId: doctor._id, type: "CHAT_MESSAGE" })).toBe(1);
    let updatedConversation = await ChatConversation.findById(conversation._id).lean();
    expect(updatedConversation?.participants.find((participant) =>
      participant.userId.toString() === String(doctor._id),
    )?.unreadCount).toBe(1);

    await markMessagesAsRead(doctorActor, String(conversation._id));
    const storedMessage = await ChatMessage.findById(first.id).lean();
    updatedConversation = await ChatConversation.findById(conversation._id).lean();
    expect(storedMessage?.readBy.map(String)).toContain(String(doctor._id));
    expect(updatedConversation?.participants.find((participant) =>
      participant.userId.toString() === String(doctor._id),
    )?.unreadCount).toBe(0);
  });

  it("rejects non-participants and conflicting reuse of an idempotency key", async () => {
    const patient = await User.create({
      name: "Synthetic Patient",
      email: "patient@example.test",
      role: "PATIENT",
    });
    const doctor = await User.create({
      name: "Synthetic Doctor",
      email: "doctor@example.test",
      role: "DOCTOR",
    });
    const conversation = await ChatConversation.create({
      participants: [
        { userId: patient._id, role: "PATIENT" },
        { userId: doctor._id, role: "DOCTOR" },
      ],
    });
    const actor: Actor = { id: String(patient._id), name: patient.name, role: "PATIENT" };
    const outsider: Actor = {
      id: new Types.ObjectId().toString(),
      name: "Synthetic Outsider",
      role: "PATIENT",
    };

    await expect(sendMessage(
      outsider,
      String(conversation._id),
      "Unauthorized",
      "TEXT",
      "outsider-message",
    )).rejects.toMatchObject({ code: "FORBIDDEN" });

    await sendMessage(actor, String(conversation._id), "Original", "TEXT", "reused-key");
    await expect(sendMessage(
      actor,
      String(conversation._id),
      "Changed payload",
      "TEXT",
      "reused-key",
    )).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await ChatMessage.countDocuments({ conversationId: conversation._id })).toBe(1);
  });
});

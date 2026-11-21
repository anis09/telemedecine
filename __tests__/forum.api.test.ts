import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDB } from "@/lib/mongodb";
import { requireUser, type AuthUser } from "@/lib/auth";
import ForumComment from "@/models/ForumComment";
import ForumPost from "@/models/ForumPost";
import { GET as getForum } from "@/app/api/forum/questions/route";
import {
  DELETE as deleteQuestion,
  PUT as saveQuestion,
} from "@/app/api/forum/questions/[id]/route";
import { PUT as saveReply } from "@/app/api/forum/replies/[id]/route";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));

function findSystemMongoBinary(): string | undefined {
  if (process.platform !== "win32") return undefined;
  const serverDirectory = join(process.env.ProgramFiles || "C:\\Program Files", "MongoDB", "Server");
  if (!existsSync(serverDirectory)) return undefined;
  const versions = readdirSync(serverDirectory).sort().reverse();
  return versions
    .map((version) => join(serverDirectory, version, "bin", "mongod.exe"))
    .find(existsSync);
}

describe("forum API", () => {
  let mongo: MongoMemoryServer | undefined;
  const originalMongoUri = process.env.MONGODB_URI;
  const patient: AuthUser = {
    id: new Types.ObjectId().toString(),
    name: "Synthetic Patient",
    role: "PATIENT",
  };
  const doctor: AuthUser = {
    id: new Types.ObjectId().toString(),
    name: "Synthetic Doctor",
    role: "DOCTOR",
  };

  beforeAll(async () => {
    const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || findSystemMongoBinary();
    mongoose.set("autoIndex", false);
    mongo = await MongoMemoryServer.create(
      systemBinary ? { binary: { systemBinary } } : undefined,
    );
    process.env.MONGODB_URI = mongo.getUri("rdv-forum-test");
    await connectDB();
  }, 300_000);

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    vi.mocked(requireUser).mockResolvedValue({ user: patient });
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

  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  const request = (url: string, method: string, body?: unknown) =>
    new Request(`http://localhost${url}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it("persists questions/replies, closes after a doctor reply, and soft-deletes history", async () => {
    const questionId = "forum-question-1";
    const createdQuestion = await saveQuestion(
      request(`/api/forum/questions/${questionId}`, "PUT", {
        title: "Question de suivi",
        content: "Comment préparer mon prochain rendez-vous médical ?",
      }),
      context(questionId),
    );
    expect(createdQuestion.status).toBe(201);

    vi.mocked(requireUser).mockResolvedValue({ user: doctor });
    const replyId = "forum-doctor-reply-1";
    const createdReply = await saveReply(
      request(`/api/forum/replies/${replyId}`, "PUT", {
        questionId,
        content: "Apportez vos documents médicaux récents.",
      }),
      context(replyId),
    );
    expect(createdReply.status).toBe(201);

    vi.mocked(requireUser).mockResolvedValue({ user: patient });
    const rejectedReply = await saveReply(
      request("/api/forum/replies/forum-patient-reply-1", "PUT", {
        questionId,
        content: "Merci pour votre réponse.",
      }),
      context("forum-patient-reply-1"),
    );
    expect(rejectedReply.status).toBe(409);

    const snapshot = await getForum(request("/api/forum/questions", "GET"));
    const data = await snapshot.json();
    expect(data.questions[0].isClosed).toBe(true);
    expect(data.replies[0].author_role).toBe("DOCTOR");

    const deleted = await deleteQuestion(
      request(`/api/forum/questions/${questionId}`, "DELETE"),
      context(questionId),
    );
    expect(deleted.status).toBe(204);
    expect(await ForumPost.countDocuments({ clientId: questionId, status: "DELETED" })).toBe(1);
    expect(await ForumComment.countDocuments({ status: "DELETED" })).toBe(1);
  });

  it("does not allow another patient to edit a question", async () => {
    const questionId = "forum-question-owned";
    await saveQuestion(
      request(`/api/forum/questions/${questionId}`, "PUT", {
        title: "Question de suivi",
        content: "Comment préparer mon prochain rendez-vous médical ?",
      }),
      context(questionId),
    );

    vi.mocked(requireUser).mockResolvedValue({
      user: { ...patient, id: new Types.ObjectId().toString() },
    });
    const response = await saveQuestion(
      request(`/api/forum/questions/${questionId}`, "PUT", {
        title: "Question modifiée",
        content: "Comment préparer mon prochain rendez-vous médical ?",
      }),
      context(questionId),
    );
    expect(response.status).toBe(403);
  });
});

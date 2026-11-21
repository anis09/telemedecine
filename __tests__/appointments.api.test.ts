import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDB } from "@/lib/mongodb";
import { requireUser, type AuthUser } from "@/lib/auth";
import Appointment from "@/models/Appointment";
import { DELETE, GET } from "@/app/api/appointments/[id]/route";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/realtime", () => ({
  emitToUser: vi.fn(),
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

describe("appointment record API", () => {
  let mongo: MongoMemoryServer | undefined;
  const originalMongoUri = process.env.MONGODB_URI;
  const patient: AuthUser = {
    id: new Types.ObjectId().toString(),
    name: "Synthetic Patient",
    role: "PATIENT",
  };
  const doctorId = new Types.ObjectId();

  beforeAll(async () => {
    const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || findSystemMongoBinary();
    mongoose.set("autoIndex", false);
    mongo = await MongoMemoryServer.create(
      systemBinary ? { binary: { systemBinary } } : undefined,
    );
    process.env.MONGODB_URI = mongo.getUri("rdv-appointments-test");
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

  async function createAppointment(patientId = patient.id) {
    return Appointment.create({
      patientId: new Types.ObjectId(patientId),
      doctorId,
      patientName: "Synthetic Patient",
      doctorName: "Synthetic Doctor",
      specialty: "General",
      date: "2030-01-15",
      time: "10:00",
      reason: "Consultation de contrôle",
    });
  }

  it("only lets the appointment's patient consult its record", async () => {
    const appointment = await createAppointment();
    const request = new Request(`http://localhost/api/appointments/${appointment.id}`);

    const ownResponse = await GET(request, {
      params: Promise.resolve({ id: String(appointment._id) }),
    });
    expect(ownResponse.status).toBe(200);
    expect((await ownResponse.json()).id).toBe(String(appointment._id));

    vi.mocked(requireUser).mockResolvedValue({
      user: { ...patient, id: new Types.ObjectId().toString() },
    });
    const otherResponse = await GET(request, {
      params: Promise.resolve({ id: String(appointment._id) }),
    });
    expect(otherResponse.status).toBe(404);
  });

  it("cancels without deleting the appointment record", async () => {
    const appointment = await createAppointment();
    const request = new Request(`http://localhost/api/appointments/${appointment.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cancelReason: "Je ne peux plus venir." }),
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: String(appointment._id) }),
    });

    expect(response.status).toBe(200);
    const cancelled = await Appointment.findById(appointment._id);
    expect(cancelled?.status).toBe("CANCELLED");
    expect(cancelled?.cancelReason).toBe("Je ne peux plus venir.");
    expect(await Appointment.countDocuments({ _id: appointment._id })).toBe(1);
  });
});

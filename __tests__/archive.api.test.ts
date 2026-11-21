import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDB } from "@/lib/mongodb";
import { requireApprovedDoctor } from "@/lib/doctor-auth";
import Medication from "@/models/Medication";
import StockItem from "@/models/StockItem";
import StockMovement from "@/models/StockMovement";
import { DELETE as archiveMedication } from "@/app/api/medications/[id]/route";
import { GET as listStock } from "@/app/api/stock/route";
import { DELETE as deleteStockItem } from "@/app/api/stock/[id]/route";

vi.mock("@/lib/doctor-auth", () => ({ requireApprovedDoctor: vi.fn() }));

function findSystemMongoBinary(): string | undefined {
  if (process.platform !== "win32") return undefined;
  const serverDirectory = join(process.env.ProgramFiles || "C:\\Program Files", "MongoDB", "Server");
  if (!existsSync(serverDirectory)) return undefined;
  const versions = readdirSync(serverDirectory).sort().reverse();
  return versions
    .map((version) => join(serverDirectory, version, "bin", "mongod.exe"))
    .find(existsSync);
}

describe("archive API", () => {
  let mongo: MongoMemoryServer | undefined;
  const originalMongoUri = process.env.MONGODB_URI;
  const doctor = {
    id: new Types.ObjectId().toString(),
    name: "Synthetic Doctor",
    role: "DOCTOR" as const,
  };

  beforeAll(async () => {
    const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || findSystemMongoBinary();
    mongoose.set("autoIndex", false);
    mongo = await MongoMemoryServer.create(
      systemBinary ? { binary: { systemBinary } } : undefined,
    );
    process.env.MONGODB_URI = mongo.getUri("rdv-archive-test");
    await connectDB();
  }, 300_000);

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    vi.mocked(requireApprovedDoctor).mockResolvedValue({ user: doctor });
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

  it("archives catalog medications without removing prescription references", async () => {
    const medication = await Medication.create({ name: "Synthetic Medication" });
    const response = await archiveMedication(
      new Request(`http://localhost/api/medications/${medication.id}`, { method: "DELETE" }),
      context(String(medication._id)),
    );

    expect(response.status).toBe(200);
    const archived = await Medication.findById(medication._id);
    expect(archived?.isActive).toBe(false);
  });

  it("archives stock items while retaining their movement journal", async () => {
    const medication = await Medication.create({ name: "Stock Medication" });
    const item = await StockItem.create({
      doctorId: new Types.ObjectId(doctor.id),
      medicationId: medication._id,
      quantity: 3,
    });
    await StockMovement.create({
      stockItemId: item._id,
      doctorId: new Types.ObjectId(doctor.id),
      type: "IN",
      quantity: 3,
      reason: "Initial",
      createdBy: new Types.ObjectId(doctor.id),
    });

    const response = await deleteStockItem(
      new Request(`http://localhost/api/stock/${item.id}`, { method: "DELETE" }),
      context(String(item._id)),
    );

    expect(response.status).toBe(200);
    expect((await StockItem.findById(item._id))?.isActive).toBe(false);
    expect(await StockMovement.countDocuments({ stockItemId: item._id })).toBe(1);

    const listResponse = await listStock(new Request("http://localhost/api/stock"));
    expect((await listResponse.json()).items).toHaveLength(0);
  });
});

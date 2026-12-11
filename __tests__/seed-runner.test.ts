import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { assertSafeSeedEnvironment, runSeedOnce } from "@/lib/seed-runner";
import { connectDB } from "@/lib/mongodb";

function findSystemMongoBinary(): string | undefined {
  if (process.platform !== "win32") return undefined;
  const serverDirectory = join(process.env.ProgramFiles || "C:\\Program Files", "MongoDB", "Server");
  if (!existsSync(serverDirectory)) return undefined;
  const versions = readdirSync(serverDirectory).sort().reverse();
  return versions.map((version) => join(serverDirectory, version, "bin", "mongod.exe")).find(existsSync);
}

describe("safe seed runner", () => {
  let mongo: MongoMemoryServer | undefined;
  const originalMongoUri = process.env.MONGODB_URI;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSeedConfirm = process.env.SEED_CONFIRM;

  beforeAll(async () => {
    const systemBinary = process.env.MONGOMS_SYSTEM_BINARY || findSystemMongoBinary();
    mongo = await MongoMemoryServer.create(systemBinary ? { binary: { systemBinary } } : undefined);
    process.env.MONGODB_URI = mongo.getUri("rdv-seed-test");
    process.env.SEED_CONFIRM = "demo";
    process.env.NODE_ENV = "test";
    await connectDB();
  }, 300_000);

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
    if (originalMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = originalMongoUri;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalSeedConfirm === undefined) delete process.env.SEED_CONFIRM;
    else process.env.SEED_CONFIRM = originalSeedConfirm;
  });

  it("runs a demo seed once and skips a repeated run", async () => {
    let executions = 0;
    const options = { key: "seed-test-v1", confirm: "demo" };

    const first = await runSeedOnce(options, async () => {
      executions += 1;
    });
    const second = await runSeedOnce(options, async () => {
      executions += 1;
    });

    expect(first.seeded).toBe(true);
    expect(second.seeded).toBe(false);
    expect(executions).toBe(1);
  });

  it("refuses production and missing explicit confirmation", () => {
    const oldEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    expect(() => assertSafeSeedEnvironment({ key: "seed-test", confirm: "demo" }))
      .toThrow("forbidden in production");
    process.env.NODE_ENV = oldEnv;

    expect(() => assertSafeSeedEnvironment({ key: "seed-test", confirm: "" }))
      .toThrow("explicitly");
  });
});

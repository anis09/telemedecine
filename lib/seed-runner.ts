import mongoose from "mongoose";

export type SeedOptions = {
  key: string;
  confirm: string;
};

export function assertSafeSeedEnvironment(options: SeedOptions): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Seeding is forbidden in production.");
  }
  if (options.confirm !== "demo" && options.confirm !== "isolated") {
    throw new Error(
      "Refusing to seed: set SEED_CONFIRM=demo or SEED_CONFIRM=isolated explicitly."
    );
  }
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required.");
  }
}

export async function runSeedOnce(
  options: SeedOptions,
  seed: () => Promise<void>
): Promise<{ seeded: boolean }> {
  assertSafeSeedEnvironment(options);

  const collection = mongoose.connection.collection("_seed_runs");
  const existing = await collection.findOne({ key: options.key, status: "complete" });
  if (existing) {
    return { seeded: false };
  }

  await collection.updateOne(
    { key: options.key },
    {
      $set: {
        status: "running",
        startedAt: new Date(),
        confirmation: options.confirm,
      },
    },
    { upsert: true }
  );

  try {
    await seed();
    await collection.updateOne(
      { key: options.key },
      {
        $set: {
          status: "complete",
          completedAt: new Date(),
        },
      }
    );
    return { seeded: true };
  } catch (error) {
    await collection.updateOne(
      { key: options.key },
      {
        $set: {
          status: "failed",
          failedAt: new Date(),
          error: error instanceof Error ? error.message : String(error),
        },
      }
    );
    throw error;
  }
}

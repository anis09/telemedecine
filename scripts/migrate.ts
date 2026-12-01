import mongoose from "mongoose";
import { connectDB } from "../lib/mongodb";
import stockIndexesMigration from "./migrations/20261201180000-stock-indexes";

type Migration = {
  id: string;
  up: () => Promise<void>;
  down: () => Promise<void>;
  describe: string | (() => string);
};

const migrations: Migration[] = [stockIndexesMigration];

async function main() {
  await connectDB();
  const action = process.argv[2] || "up";
  const collection = mongoose.connection.collection("_migration_history");

  if (action === "status") {
    const applied = await collection.find({}).sort({ appliedAt: 1 }).toArray();
    console.log(JSON.stringify(applied, null, 2));
    return;
  }

  if (action === "up") {
    for (const migration of migrations) {
      const existing = await collection.findOne({ id: migration.id, status: "applied" });
      if (existing) {
        console.log(`skip ${migration.id}: already applied`);
        continue;
      }
      const description =
        typeof migration.describe === "function"
          ? migration.describe()
          : migration.describe;
      console.log(`apply ${migration.id}: ${description}`);
      await migration.up();
      await collection.updateOne(
        { id: migration.id },
        { $set: { id: migration.id, status: "applied", appliedAt: new Date() } },
        { upsert: true }
      );
    }
    return;
  }

  if (action === "down") {
    const migration = migrations.at(-1);
    if (!migration) throw new Error("No migration is available.");
    await migration.down();
    await collection.updateOne(
      { id: migration.id },
      { $set: { id: migration.id, status: "rolled_back", rolledBackAt: new Date() } }
    );
    return;
  }

  throw new Error(`Unknown migration action: ${action}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

import mongoose from "mongoose";

export class TransactionNotSupportedError extends Error {
  constructor() {
    super(
      "MongoDB transactions require a replica-set or Atlas deployment; no partial write was applied."
    );
    this.name = "TransactionNotSupportedError";
  }
}

async function requireTransactionTopology(): Promise<void> {
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
  if (!hello || (!hello.setName && hello.msg !== "isdbgrid")) {
    throw new TransactionNotSupportedError();
  }
}

export async function runMongoTransaction<T>(
  operation: (session: mongoose.ClientSession) => Promise<T>
): Promise<T> {
  await requireTransactionTopology();
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const result = await operation(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }
}

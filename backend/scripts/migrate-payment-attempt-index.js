import "dotenv/config";
import mongoose from "mongoose";

const run = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("Database configuration is missing.");
  }
  await mongoose.connect(process.env.MONGO_URI);

  const paymentCollectionExists = await mongoose.connection.db
    .listCollections({ name: "payments" }, { nameOnly: true })
    .hasNext();
  if (!paymentCollectionExists) {
    await mongoose.connection.createCollection("payments");
  }
  const collection = mongoose.connection.collection("payments");
  const indexes = await collection.indexes();
  const legacyUniqueOrderIndex = indexes.find((index) => {
    const entries = Object.entries(index.key || {});
    return index.unique === true && entries.length === 1 && entries[0][0] === "order" && entries[0][1] === 1;
  });

  if (legacyUniqueOrderIndex) {
    await collection.dropIndex(legacyUniqueOrderIndex.name);
    console.log("Removed the legacy unique payment-per-order index; payment history was preserved.");
  } else {
    console.log("No legacy unique payment-per-order index was found.");
  }

  const hasAttemptIndex = indexes.some((index) => {
    const entries = Object.entries(index.key || {});
    return entries.length === 2 && entries[0][0] === "order" && entries[0][1] === 1 &&
      entries[1][0] === "createdAt" && entries[1][1] === -1;
  });
  if (!hasAttemptIndex) {
    await collection.createIndex({ order: 1, createdAt: -1 }, { name: "order_1_createdAt_-1" });
  }

  const hasActiveAttemptIndex = indexes.some((index) =>
    index.unique === true &&
    index.key?.order === 1 &&
    index.key?.provider === 1 &&
    index.partialFilterExpression?.activeAttempt === true,
  );
  if (!hasActiveAttemptIndex) {
    await collection.createIndex(
      { order: 1, provider: 1 },
      {
        name: "order_1_provider_1_activeAttempt_unique",
        unique: true,
        partialFilterExpression: { activeAttempt: true },
      },
    );
  }
  console.log("Payment attempt index is ready.");
};

try {
  await run();
} catch (error) {
  console.error("Payment index migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}

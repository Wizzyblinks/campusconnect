import mongoose from "mongoose";

export const getMongoUri = (environment = process.env) => {
  const uri = environment.MONGO_URI;
  if (typeof uri !== "string" || !uri.trim()) {
    throw new Error("MongoDB configuration is missing (MONGO_URI).");
  }
  return uri;
};

const connectDB = async (options = {}) => {
  try {
    await mongoose.connect(getMongoUri(), options);
  } catch {
    console.error("MongoDB connection failed.");
    throw new Error("MongoDB connection failed.");
  }
};

export const connectDBWithoutAutomaticSchemaWrites = () => connectDB({
  autoIndex: false,
  autoCreate: false,
});

export default connectDB;

import mongoose from "mongoose";

export const connectDatabase = async () => {
  const mongoDbUri = process.env.MONGO_URI;

  if (!mongoDbUri) {
    throw new Error("MONGO_URI is required to connect to MongoDB.");
  }

  try {
    await mongoose.connect(mongoDbUri, {
      serverSelectionTimeoutMS: 10000,
    });
    console.log("Database connected successfully");
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    throw error;
  }
};

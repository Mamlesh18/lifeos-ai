import mongoose from "mongoose";

const DB_NAME = "lifeos";

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };

// Reuse one connection across hot reloads and warm serverless invocations.
const g = globalThis as unknown as { _mongoose?: Cache };
const cache: Cache = g._mongoose ?? (g._mongoose = { conn: null, promise: null });

export async function connectDB() {
  if (cache.conn) return cache.conn;
  const url = process.env.MONGODB_URL;
  if (!url) throw new Error("MONGODB_URL is not set");
  if (!cache.promise) {
    cache.promise = mongoose.connect(url, { dbName: DB_NAME, bufferCommands: false });
  }
  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null;
    throw err;
  }
  return cache.conn;
}

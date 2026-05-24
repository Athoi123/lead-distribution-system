/**
 * lib/mongoose.ts
 *
 * Singleton Mongoose connection for Next.js.
 * Next.js in development hot-reloads modules, which would create a new
 * connection on every reload without this caching pattern.
 * On Vercel (production), serverless functions share the global object
 * across warm invocations, so we reuse the cached connection.
 */
import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI as string;

if (!MONGODB_URI) {
  throw new Error(
    "Please define the MONGODB_URI environment variable in .env.local"
  );
}

/**
 * Cache the connection on the Node.js global object so it survives
 * hot-reload in development and is reused across serverless invocations.
 */
declare global {
  // eslint-disable-next-line no-var
  var _mongooseCache: {
    conn: typeof mongoose | null;
    promise: Promise<typeof mongoose> | null;
  };
}

let cached = global._mongooseCache;

if (!cached) {
  cached = global._mongooseCache = { conn: null, promise: null };
}

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI, {
      // Required for MongoDB Atlas multi-document transactions
      // (replica set / Atlas cluster supports sessions by default)
      bufferCommands: false,
    });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

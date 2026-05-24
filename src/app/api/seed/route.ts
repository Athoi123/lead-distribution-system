/**
 * GET /api/seed
 *
 * Idempotently seeds the database with Services, Providers, and
 * AllocationState cursors. Safe to call multiple times — uses $setOnInsert
 * so existing data (including the cursor nextIndex) is never overwritten.
 *
 * Called once from the app on first load, and exposed as a GET endpoint
 * for manual triggering during development/deployment verification.
 */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import { seedDatabase } from "@/lib/allocation";

export async function GET() {
  try {
    await connectDB();
    await seedDatabase();
    return NextResponse.json({ ok: true, message: "Database seeded successfully." });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[/api/seed] Error:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

// Also support POST for flexibility
export const POST = GET;

/**
 * GET /api/services
 *
 * Returns all available services for the enquiry form dropdown.
 * Seeds the DB on cold start if needed.
 */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import { seedDatabase } from "@/lib/allocation";
import Service from "@/lib/models/Service";

export async function GET() {
  try {
    await connectDB();
    await seedDatabase();
    const services = await Service.find().sort({ serviceNumber: 1 }).lean();
    return NextResponse.json({ ok: true, services });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

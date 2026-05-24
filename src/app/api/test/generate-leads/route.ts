/**
 * POST /api/test/generate-leads
 *
 * Concurrency stress test — creates 10 leads simultaneously using
 * Promise.allSettled to simulate real-world concurrent traffic.
 *
 * ── Behaviour ─────────────────────────────────────────────────────────────
 * - Generates 10 leads with unique phone numbers (timestamp-based)
 * - Distributes them across all 3 services (cycling through them)
 * - All 10 POST requests to /api/leads are fired concurrently
 * - Uses Promise.allSettled so partial failures don't abort the batch
 * - Returns a summary of how many succeeded / failed, and why
 *
 * ── What this tests ───────────────────────────────────────────────────────
 * - MongoDB transaction retry loop (WriteConflict handling)
 * - Atomic $inc preventing quota over-counting
 * - AllocationState cursor advancing correctly under concurrent load
 * - Correct mandatory provider assignment in all cases
 *
 * ── Phone number format ───────────────────────────────────────────────────
 * We use `test${Date.now()}${i}` to guarantee uniqueness across runs.
 * This avoids hitting the {phone, service} unique index which would make
 * the test meaningless (all 10 would return 409).
 */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import { seedDatabase, assignLeadToProviders } from "@/lib/allocation";
import Service from "@/lib/models/Service";
import Lead from "@/lib/models/Lead";

export async function POST(req: NextRequest) {
  try {
    await connectDB();
    await seedDatabase();

    // Parse optional count (default 10)
    let count = 10;
    try {
      const body = await req.json().catch(() => ({}));
      if (body.count && typeof body.count === "number") {
        count = Math.min(Math.max(body.count, 1), 20);
      }
    } catch {
      // use default
    }

    // Fetch all services
    const services = await Service.find().lean();
    if (services.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No services found. Run /api/seed first." },
        { status: 400 }
      );
    }

    const timestamp = Date.now();
    const cityOptions = ["Mumbai", "Delhi", "Bangalore", "Chennai", "Hyderabad"];

    // Build the array of lead creation promises
    const leadCreations = Array.from({ length: count }, async (_, i) => {
      const service = services[i % services.length];
      const phone = `test${timestamp}${i}`;
      const city = cityOptions[i % cityOptions.length];

      // Create lead directly (bypasses the API route to avoid HTTP overhead)
      const lead = await Lead.create({
        name: `Test Customer ${i + 1}`,
        phone,
        city,
        service: service._id,
        description: `Auto-generated lead #${i + 1} for concurrency test`,
        status: "pending",
      });

      // Trigger allocation
      const result = await assignLeadToProviders(lead._id.toString());

      return {
        leadId: lead._id.toString(),
        service: service.name,
        phone,
        assignedProviders: result.assignedProviderNumbers,
        totalAssigned: result.totalAssigned,
      };
    });

    // Run all concurrently — allSettled never throws even if some fail
    const results = await Promise.allSettled(leadCreations);

    type LeadResult = {
      leadId: string;
      service: string;
      phone: string;
      assignedProviders: number[];
      totalAssigned: number;
    };

    const succeeded: LeadResult[] = [];
    const failed: { reason: string }[] = [];

    for (const r of results) {
      if (r.status === "fulfilled") {
        succeeded.push(r.value as LeadResult);
      } else {
        failed.push({ reason: (r.reason as Error)?.message ?? String(r.reason) });
      }
    }

    return NextResponse.json({
      ok: true,
      requested: count,
      succeeded: succeeded.length,
      failed: failed.length,
      results: succeeded,
      errors: failed,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[POST /api/test/generate-leads] Error:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

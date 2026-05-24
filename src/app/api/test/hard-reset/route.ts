/**
 * POST /api/test/hard-reset
 *
 * Full dev/test database wipe. Deletes all leads and assignments,
 * zeros out provider quotas, and resets allocation cursors.
 *
 * Does NOT touch: Services, Providers (only resets leadsReceived),
 * AllocationState pool definitions, or WebhookEvent records.
 */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import Lead from "@/lib/models/Lead";
import LeadAssignment from "@/lib/models/LeadAssignment";
import Provider from "@/lib/models/Provider";
import AllocationState from "@/lib/models/AllocationState";

export async function POST() {
  try {
    await connectDB();

    // Run all four operations in parallel for speed
    const [leads, assignments, providers, cursors] = await Promise.all([
      Lead.deleteMany({}),
      LeadAssignment.deleteMany({}),
      Provider.updateMany({}, { $set: { leadsReceived: 0, quotaResetAt: null } }),
      AllocationState.updateMany({}, { $set: { nextIndex: 0 } }),
    ]);

    return NextResponse.json({
      ok: true,
      message: "Hard reset complete. Database is clean.",
      deleted: {
        leads: leads.deletedCount,
        assignments: assignments.deletedCount,
      },
      reset: {
        providers: providers.modifiedCount,
        allocationCursors: cursors.modifiedCount,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[POST /api/test/hard-reset] Error:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

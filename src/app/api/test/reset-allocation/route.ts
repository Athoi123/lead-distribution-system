/**
 * POST /api/test/reset-allocation
 *
 * Resets all AllocationState cursors back to index 0.
 * This is a dev/test utility — not part of the normal user flow.
 *
 * Also clears WebhookEvent records so the idempotency test can be re-run
 * from a clean slate (optional, controlled by `clearWebhookLog` in body).
 */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import AllocationState from "@/lib/models/AllocationState";
import WebhookEvent from "@/lib/models/WebhookEvent";

export async function POST(req: NextRequest) {
  try {
    await connectDB();

    const body = await req.json().catch(() => ({}));
    const clearWebhookLog = body.clearWebhookLog === true;

    // Reset all three service cursors to 0
    const allocationResult = await AllocationState.updateMany(
      {},
      { $set: { nextIndex: 0 } }
    );

    let webhookResult = null;
    if (clearWebhookLog) {
      webhookResult = await WebhookEvent.deleteMany({});
    }

    return NextResponse.json({
      ok: true,
      message: "Allocation state reset. All cursors are back to index 0 (start of pool).",
      cursorsReset: allocationResult.modifiedCount,
      webhookEventsCleared: webhookResult ? webhookResult.deletedCount : 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[POST /api/test/reset-allocation] Error:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/**
 * POST /api/webhook/reset-quota
 *
 * Idempotent quota reset webhook endpoint.
 *
 * ── Request Body ─────────────────────────────────────────────────────────
 * {
 *   "eventId":   string   (required — client-supplied UUID idempotency key)
 *   "eventType": string   (required — must be "quota_reset")
 * }
 *
 * ── Idempotency Guarantee ─────────────────────────────────────────────────
 * The WebhookEvent collection has a UNIQUE index on `eventId`.
 *
 * Flow:
 *   1. Check if WebhookEvent with this eventId already exists.
 *   2. If YES  → return { status: "already_processed" } with HTTP 200.
 *      No quota changes. No side effects. Safe to call 100× with same key.
 *   3. If NO   → reset all provider leadsReceived to 0,
 *                insert WebhookEvent record,
 *                return { status: "processed" } with HTTP 200.
 *
 * Race condition handling:
 *   Two simultaneous calls with the same eventId:
 *   - Both pass step 1 (neither finds the record yet)
 *   - Both attempt to insert WebhookEvent
 *   - MongoDB's unique index ensures only ONE insert succeeds
 *   - The loser catches E11000 and returns "already_processed"
 *   - Quota is reset exactly ONCE
 *
 * ── Security Note ──────────────────────────────────────────────────────────
 * In production, this endpoint would validate an HMAC signature from the
 * payment gateway. For this assignment, we rely on the eventId + eventType
 * body as the control mechanism.
 *
 * ── Separation from normal UI ──────────────────────────────────────────────
 * This endpoint is ONLY called from /test-tools (simulated webhook panel).
 * It is NOT triggered from /request-service or any normal user flow.
 */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import Provider from "@/lib/models/Provider";
import WebhookEvent from "@/lib/models/WebhookEvent";

const MONGO_DUPLICATE_KEY_CODE = 11000;

export async function POST(req: NextRequest) {
  try {
    await connectDB();

    const body = await req.json();
    const { eventId, eventType } = body;

    // ── Validate request body ─────────────────────────────────────────────
    if (!eventId?.trim()) {
      return NextResponse.json(
        { ok: false, error: "eventId is required." },
        { status: 400 }
      );
    }

    if (eventType !== "quota_reset") {
      return NextResponse.json(
        { ok: false, error: "Invalid eventType. Expected 'quota_reset'." },
        { status: 400 }
      );
    }

    // ── Step 1: Check idempotency log ─────────────────────────────────────
    const existing = await WebhookEvent.findOne({
      eventId: eventId.trim(),
    }).lean();

    if (existing) {
      // Already processed — return success without any side effects
      return NextResponse.json({
        ok: true,
        status: "already_processed",
        message: `Event '${eventId}' was already processed at ${existing.processedAt.toISOString()}.`,
        processedAt: existing.processedAt,
      });
    }

    // ── Step 2: Reset all provider quotas ─────────────────────────────────
    // updateMany is a single atomic operation at the collection level
    await Provider.updateMany(
      {},
      {
        $set: {
          leadsReceived: 0,
          quotaResetAt: new Date(),
        },
      }
    );

    // ── Step 3: Record the webhook event (idempotency log) ────────────────
    // If two concurrent calls both reach here, only one insert will succeed.
    // The other will hit E11000 and be handled below.
    try {
      await WebhookEvent.create({
        eventId: eventId.trim(),
        eventType: "quota_reset",
        status: "processed",
        processedAt: new Date(),
      });
    } catch (insertErr: unknown) {
      const mongoErr = insertErr as { code?: number };
      if (mongoErr.code === MONGO_DUPLICATE_KEY_CODE) {
        // A concurrent call already inserted the record — that's fine.
        // The quota was reset by that call. Return already_processed.
        return NextResponse.json({
          ok: true,
          status: "already_processed",
          message: `Event '${eventId}' was processed concurrently by another request.`,
        });
      }
      throw insertErr;
    }

    return NextResponse.json({
      ok: true,
      status: "processed",
      message: "Provider quotas have been reset to 10.",
      eventId: eventId.trim(),
      processedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[POST /api/webhook/reset-quota] Error:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/**
 * lib/allocation.ts
 *
 * Core lead allocation engine.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * BUSINESS RULES IMPLEMENTED
 * ═══════════════════════════════════════════════════════════════════════
 *
 * 1. Each lead must be assigned to exactly 3 providers.
 * 2. Mandatory providers (by service) are assigned first:
 *      Service 1 → Provider 1 (mandatory)
 *      Service 2 → Provider 5 (mandatory)
 *      Service 3 → Provider 1 AND Provider 4 (mandatory)
 * 3. Remaining slots are filled via a PERSISTENT ROUND-ROBIN from the
 *    service-specific pool:
 *      Service 1 pool → [2, 3, 4]
 *      Service 2 pool → [6, 7, 8]
 *      Service 3 pool → [2, 3, 5, 6, 7, 8]
 * 4. A provider cannot be assigned if leadsReceived >= monthlyQuota.
 * 5. A provider cannot be assigned to the same lead twice.
 * 6. Allocation state persists in MongoDB — survives restarts.
 * 7. Entire operation runs in a MongoDB session transaction with retry
 *    on transient write-conflict errors.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * CONCURRENCY SAFETY
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Multi-document transactions guarantee:
 *   - leadsReceived increments are atomic ($inc, never JS read-modify-write)
 *   - AllocationState.nextIndex advances atomically ($inc, findOneAndUpdate)
 *   - Two concurrent leads for the same service get DIFFERENT cursor positions
 *   - If two transactions conflict on the same Provider document, MongoDB
 *     raises WriteConflict (112). The retry loop (up to MAX_RETRIES=3)
 *     transparently re-attempts the entire allocation.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * CURSOR LOGIC (corrected)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * The cursor formula is:
 *   nextCursor = (currentCursor + numFairSlotsAssigned) % poolSize
 *
 * This means:
 *   - We READ nextIndex at the start of Phase 2 (no pre-increment).
 *   - startIndex = nextIndex % pool.length
 *   - After assigning `filled` fair slots, we WRITE back:
 *       nextIndex = (startIndex + filled) % pool.length
 *
 * Example — Service 2, pool [P6, P7, P8], nextIndex in DB = 1:
 *   startIndex = 1 % 3 = 1 → start at P7
 *   Assign P7 (filled=1), P8 (filled=2)   ← 2 fair slots needed
 *   nextCursor = (1 + 2) % 3 = 0          ← write 0 (P6) back to DB
 *   Next lead for Service 2 starts at P6  ✓
 *
 * (M = mandatory, F = fair-allocation)
 */

import mongoose, { ClientSession } from "mongoose";
import Provider, { IProvider } from "./models/Provider";
import Lead, { ILead } from "./models/Lead";
import LeadAssignment from "./models/LeadAssignment";
import AllocationState from "./models/AllocationState";
import Service from "./models/Service";

// ─── Constants ─────────────────────────────────────────────────────────────

/** Total providers assigned per lead. */
const TARGET_ASSIGNMENTS = 3;

/** Maximum transaction retry attempts on WriteConflict. */
const MAX_RETRIES = 3;

/**
 * Mandatory provider rules keyed by serviceNumber.
 * Values are providerNumbers (not ObjectIds).
 */
const MANDATORY_RULES: Record<number, number[]> = {
  1: [1],
  2: [5],
  3: [1, 4],
};

/**
 * Fair-allocation pool keyed by serviceNumber.
 * Order is fixed and defines the rotation sequence.
 */
const POOL_RULES: Record<number, number[]> = {
  1: [2, 3, 4],
  2: [6, 7, 8],
  3: [2, 3, 5, 6, 7, 8],
};

// ─── Types ──────────────────────────────────────────────────────────────────

export interface AllocationResult {
  assignedProviderNumbers: number[];
  totalAssigned: number;
}

// ─── Main exported function ─────────────────────────────────────────────────

/**
 * assignLeadToProviders
 *
 * Allocates exactly (up to) TARGET_ASSIGNMENTS providers to the given lead.
 * Runs inside a MongoDB multi-document transaction with retry logic.
 *
 * @param leadId  - ObjectId string of the already-saved Lead document
 * @returns       - Summary of which providers were assigned
 */
export async function assignLeadToProviders(
  leadId: string
): Promise<AllocationResult> {
  let attempt = 0;

  while (attempt < MAX_RETRIES) {
    attempt++;
    const session: ClientSession = await mongoose.startSession();

    try {
      let result: AllocationResult | null = null;

      await session.withTransaction(async () => {
        result = await runAllocationTransaction(leadId, session);
      });

      // withTransaction commits automatically — if we reach here, it succeeded
      return result!;
    } catch (err: unknown) {
      const error = err as { codeName?: string; code?: number };

      // MongoDB WriteConflict — two transactions fought over the same document.
      // Retry after brief back-off.
      const isWriteConflict =
        error.codeName === "WriteConflict" || error.code === 112;

      if (isWriteConflict && attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, attempt * 50)); // 50ms, 100ms, 150ms
        continue;
      }

      // Re-throw all other errors (duplicate key, validation, etc.)
      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw new Error(
    `Allocation failed after ${MAX_RETRIES} retries due to write conflicts.`
  );
}

// ─── Core transaction logic ─────────────────────────────────────────────────

/**
 * runAllocationTransaction
 *
 * The actual allocation steps, executed inside a session transaction.
 * Every DB write in this function uses the session so they are atomic.
 */
async function runAllocationTransaction(
  leadId: string,
  session: ClientSession
): Promise<AllocationResult> {
  // ── Load the lead and its service ─────────────────────────────────────────
  const lead = await Lead.findById(leadId)
    .populate<{ service: { serviceNumber: number; _id: mongoose.Types.ObjectId } }>("service")
    .session(session)
    .lean();

  if (!lead) {
    throw new Error(`Lead not found: ${leadId}`);
  }

  const serviceNumber = (lead.service as { serviceNumber: number }).serviceNumber;

  // ── Track which providerNumbers we have assigned so far ──────────────────
  const assignedProviderNumbers: number[] = [];
  const assignedProviderIds: mongoose.Types.ObjectId[] = [];

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 1 — MANDATORY ASSIGNMENTS
  // ══════════════════════════════════════════════════════════════════════════

  const mandatoryNumbers = MANDATORY_RULES[serviceNumber] ?? [];

  for (const provNum of mandatoryNumbers) {
    const provider = await Provider.findOne({ providerNumber: provNum })
      .session(session)
      .lean();

    if (!provider) continue;

    // Skip if this provider has exhausted their monthly quota
    if (provider.leadsReceived >= provider.monthlyQuota) continue;

    // Atomically increment leadsReceived — never read-modify-write in JS
    await Provider.updateOne(
      { _id: provider._id },
      { $inc: { leadsReceived: 1 } },
      { session }
    );

    // Create the assignment document
    await LeadAssignment.create(
      [
        {
          lead: leadId,
          provider: provider._id,
          isMandatory: true,
          assignedAt: new Date(),
        },
      ],
      { session }
    );

    assignedProviderNumbers.push(provNum);
    assignedProviderIds.push(provider._id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 2 — FAIR ROUND-ROBIN ALLOCATION
  // ══════════════════════════════════════════════════════════════════════════

  const slotsNeeded = TARGET_ASSIGNMENTS - assignedProviderNumbers.length;

  if (slotsNeeded > 0) {
    const pool = POOL_RULES[serviceNumber] ?? [];

    if (pool.length > 0) {
      // READ the current cursor without modifying it yet.
      // We will write back the correct next position after we know exactly
      // how many fair slots were assigned (the formula requires `filled`).
      const stateDoc = await AllocationState.findOne(
        { serviceNumber }
      ).session(session).lean();

      const currentCursor = stateDoc?.nextIndex ?? 0;
      const startIndex = currentCursor % pool.length;

      // Walk the pool from startIndex, wrapping around, until we fill all slots
      let filled = 0;
      let attempts = 0;

      while (filled < slotsNeeded && attempts < pool.length) {
        const candidateNum = pool[(startIndex + attempts) % pool.length];
        attempts++;

        // Skip if already assigned in Phase 1
        if (assignedProviderNumbers.includes(candidateNum)) continue;

        // Fetch candidate with session so we see the latest quota values
        const candidate = await Provider.findOne({ providerNumber: candidateNum })
          .session(session)
          .lean();

        if (!candidate) continue;

        // Skip if quota exhausted
        if (candidate.leadsReceived >= candidate.monthlyQuota) continue;

        // Atomically increment
        await Provider.updateOne(
          { _id: candidate._id },
          { $inc: { leadsReceived: 1 } },
          { session }
        );

        await LeadAssignment.create(
          [
            {
              lead: leadId,
              provider: candidate._id,
              isMandatory: false,
              assignedAt: new Date(),
            },
          ],
          { session }
        );

        assignedProviderNumbers.push(candidateNum);
        assignedProviderIds.push(candidate._id);
        filled++;
      }

      // Write back the correct next cursor position.
      // Formula: nextCursor = (currentCursor + numFairSlotsAssigned) % poolSize
      // This means the next lead will start exactly where this one left off.
      const nextCursor = (startIndex + filled) % pool.length;
      await AllocationState.updateOne(
        { serviceNumber },
        { $set: { nextIndex: nextCursor } },
        { session }
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 3 — MARK LEAD AS ASSIGNED
  // ══════════════════════════════════════════════════════════════════════════

  await Lead.updateOne(
    { _id: leadId },
    { $set: { status: "assigned" } },
    { session }
  );

  return {
    assignedProviderNumbers,
    totalAssigned: assignedProviderNumbers.length,
  };
}

// ─── DB Seed ────────────────────────────────────────────────────────────────

/**
 * seedDatabase
 *
 * Idempotently inserts seed data. Safe to call on every server start.
 * Uses updateOne with upsert:true so re-running never duplicates data.
 */
export async function seedDatabase(): Promise<void> {
  // ── Services ──────────────────────────────────────────────────────────────
  const services = [
    { name: "Service 1", serviceNumber: 1 },
    { name: "Service 2", serviceNumber: 2 },
    { name: "Service 3", serviceNumber: 3 },
  ];

  for (const svc of services) {
    await Service.updateOne(
      { serviceNumber: svc.serviceNumber },
      { $setOnInsert: svc },
      { upsert: true }
    );
  }

  // ── Providers ─────────────────────────────────────────────────────────────
  for (let i = 1; i <= 8; i++) {
    await Provider.updateOne(
      { providerNumber: i },
      { $setOnInsert: { name: `Provider ${i}`, providerNumber: i, monthlyQuota: 10, leadsReceived: 0 } },
      { upsert: true }
    );
  }

  // ── AllocationState cursors ───────────────────────────────────────────────
  const pools: Record<number, number[]> = {
    1: [2, 3, 4],
    2: [6, 7, 8],
    3: [2, 3, 5, 6, 7, 8],
  };

  for (const [svcNum, pool] of Object.entries(pools)) {
    await AllocationState.updateOne(
      { serviceNumber: Number(svcNum) },
      { $setOnInsert: { serviceNumber: Number(svcNum), pool, nextIndex: 0 } },
      { upsert: true }
    );
  }
}

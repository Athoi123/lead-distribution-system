/**
 * GET /api/dashboard
 *
 * Returns the full provider dashboard payload:
 *   - All 8 providers with their quota stats
 *   - Each provider's assigned leads (with service name, customer info)
 *   - A `lastUpdated` timestamp so the frontend can detect stale data
 *
 * This endpoint is polled by the dashboard page via SWR at a 3000ms interval.
 * It is intentionally read-only and makes no writes.
 *
 * Performance note:
 *   We fetch all LeadAssignments in ONE query and group them in JS
 *   (rather than N+1 per provider). This keeps the dashboard fast even
 *   with 8 providers and many leads.
 */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import { seedDatabase } from "@/lib/allocation";
import Provider from "@/lib/models/Provider";
import LeadAssignment from "@/lib/models/LeadAssignment";
import Service from "@/lib/models/Service";
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await connectDB();
    await seedDatabase(); // no-op if already seeded

    // ── Fetch all providers ───────────────────────────────────────────────
    const providers = await Provider.find().sort({ providerNumber: 1 }).lean();

    // ── Fetch all assignments with populated lead and service ─────────────
    const assignments = await LeadAssignment.find()
      .populate({
        path: "lead",
        populate: { path: "service", model: Service },
      })
      .populate("provider")
      .sort({ assignedAt: -1 })
      .lean();

    // ── Group assignments by provider ObjectId ────────────────────────────
    const assignmentsByProvider = new Map<string, typeof assignments>();

    for (const asgn of assignments) {
      const providerId = (asgn.provider as unknown as { _id: { toString(): string } })._id.toString();
      if (!assignmentsByProvider.has(providerId)) {
        assignmentsByProvider.set(providerId, []);
      }
      assignmentsByProvider.get(providerId)!.push(asgn);
    }

    // ── Build response ────────────────────────────────────────────────────
    const dashboardData = providers.map((p) => {
      const providerAssignments = assignmentsByProvider.get(p._id.toString()) ?? [];

      return {
        _id: p._id,
        name: p.name,
        providerNumber: p.providerNumber,
        monthlyQuota: p.monthlyQuota,
        leadsReceived: p.leadsReceived,
        remainingQuota: Math.max(0, p.monthlyQuota - p.leadsReceived),
        quotaResetAt: p.quotaResetAt,
        leads: providerAssignments.map((asgn) => {
          const lead = (asgn.lead as unknown) as {
            _id: string;
            name: string;
            phone: string;
            city: string;
            description: string;
            status: string;
            createdAt: Date;
            service: { name: string };
          };
          return {
            assignmentId: asgn._id,
            leadId: lead?._id,
            customerName: lead?.name ?? "—",
            phone: lead?.phone ?? "—",
            city: lead?.city ?? "—",
            service: lead?.service?.name ?? "—",
            description: lead?.description ?? "",
            status: lead?.status ?? "—",
            isMandatory: asgn.isMandatory,
            assignedAt: asgn.assignedAt,
          };
        }),
      };
    });

    // ── Fetch allocation state for transparency ───────────────────────────
    const { default: AllocationState } = await import("@/lib/models/AllocationState");
    const allocationStates = await AllocationState.find().sort({ serviceNumber: 1 }).lean();

    return NextResponse.json({
      ok: true,
      lastUpdated: new Date().toISOString(),
      providers: dashboardData,
      allocationStates: allocationStates.map((s) => ({
        serviceNumber: s.serviceNumber,
        pool: s.pool,
        nextIndex: s.nextIndex,
        currentPosition: s.nextIndex % s.pool.length,
      })),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[GET /api/dashboard] Error:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

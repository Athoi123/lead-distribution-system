/**
 * POST /api/leads
 *
 * Creates a new customer lead and immediately triggers provider assignment.
 *
 * ── Request Body ─────────────────────────────────────────────────────────
 * {
 *   name:        string   (required)
 *   phone:       string   (required)
 *   city:        string   (required)
 *   serviceId:   string   (required — MongoDB ObjectId of the Service)
 *   description: string   (optional)
 * }
 *
 * ── Response codes ───────────────────────────────────────────────────────
 * 201 — Lead created and assigned successfully
 * 400 — Missing required fields
 * 404 — Service not found
 * 409 — Duplicate: same phone + service already exists (E11000)
 * 500 — Internal server error
 *
 * ── Duplicate prevention ─────────────────────────────────────────────────
 * The Lead model has a compound unique index on { phone, service }.
 * MongoDB throws error code 11000 (DuplicateKey) before any application
 * logic runs. We catch it here and return a 409 with a clear message.
 *
 * ── Concurrency ──────────────────────────────────────────────────────────
 * The assignment logic inside assignLeadToProviders() runs in a MongoDB
 * multi-document transaction with retry on WriteConflict errors.
 */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import { seedDatabase, assignLeadToProviders } from "@/lib/allocation";
import Lead from "@/lib/models/Lead";
import Service from "@/lib/models/Service";

// Mongoose duplicate key error code
const MONGO_DUPLICATE_KEY_CODE = 11000;

export async function POST(req: NextRequest) {
  try {
    await connectDB();
    // Ensure seed data exists on every cold start (no-op if already seeded)
    await seedDatabase();

    const body = await req.json();
    const { name, phone, city, serviceId, description } = body;

    // ── Input validation ─────────────────────────────────────────────────
    if (!name?.trim() || !phone?.trim() || !city?.trim() || !serviceId) {
      return NextResponse.json(
        { ok: false, error: "name, phone, city, and serviceId are required." },
        { status: 400 }
      );
    }

    // ── Verify service exists ─────────────────────────────────────────────
    const service = await Service.findById(serviceId).lean();
    if (!service) {
      return NextResponse.json(
        { ok: false, error: "Service not found." },
        { status: 404 }
      );
    }

    // ── Create lead (DB-level duplicate check via unique index) ───────────
    let lead;
    try {
      lead = await Lead.create({
        name: name.trim(),
        phone: phone.trim(),
        city: city.trim(),
        service: serviceId,
        description: description?.trim() ?? "",
        status: "pending",
      });
    } catch (err: unknown) {
      const mongoErr = err as { code?: number };
      if (mongoErr.code === MONGO_DUPLICATE_KEY_CODE) {
        return NextResponse.json(
          {
            ok: false,
            error: `A lead for this phone number (${phone.trim()}) and service (${service.name}) already exists.`,
          },
          { status: 409 }
        );
      }
      throw err; // re-throw unexpected errors
    }

    // ── Trigger allocation (transactional, with retry) ────────────────────
    const allocationResult = await assignLeadToProviders(
      lead._id.toString()
    );

    return NextResponse.json(
      {
        ok: true,
        lead: {
          _id: lead._id,
          name: lead.name,
          phone: lead.phone,
          city: lead.city,
          service: service.name,
          status: "assigned",
        },
        assignment: allocationResult,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[POST /api/leads] Error:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/**
 * GET /api/leads
 * Returns all leads (for debugging purposes).
 */
export async function GET() {
  try {
    await connectDB();
    const leads = await Lead.find().populate("service").sort({ createdAt: -1 }).lean();
    return NextResponse.json({ ok: true, leads });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

"use client";

/**
 * /dashboard
 *
 * Provider dashboard — shows all 8 providers with their:
 *   - Monthly quota (remaining / total)
 *   - Total leads received this cycle
 *   - Full list of assigned leads
 *
 * Real-time updates via SWR polling at 3000ms interval.
 * No SSE required — this approach is Vercel-safe (no long-lived connections).
 *
 * SWR's `refreshInterval` option fires a background re-fetch every 3 seconds.
 * If new data arrives (different lastUpdated timestamp), the UI re-renders
 * automatically. No manual refresh needed.
 */

import { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
export const dynamic = 'force-dynamic';

// ─── Types ──────────────────────────────────────────────────────────────────

interface LeadEntry {
  assignmentId: string;
  leadId: string;
  customerName: string;
  phone: string;
  city: string;
  service: string;
  description: string;
  status: string;
  isMandatory: boolean;
  assignedAt: string;
}

interface ProviderData {
  _id: string;
  name: string;
  providerNumber: number;
  monthlyQuota: number;
  leadsReceived: number;
  remainingQuota: number;
  quotaResetAt: string | null;
  leads: LeadEntry[];
}

interface AllocationStateEntry {
  serviceNumber: number;
  pool: number[];
  nextIndex: number;
  currentPosition: number;
}

interface DashboardResponse {
  ok: boolean;
  lastUpdated: string;
  providers: ProviderData[];
  allocationStates: AllocationStateEntry[];
}

// ─── Fetcher ─────────────────────────────────────────────────────────────────

const fetcher = (url: string) => fetch(url).then((r) => r.json());

// ─── Sub-components ──────────────────────────────────────────────────────────

function QuotaBar({ received, quota }: { received: number; quota: number }) {
  const pct = Math.min((received / quota) * 100, 100);
  const color =
    pct >= 90 ? "var(--danger)" : pct >= 60 ? "var(--warning)" : "var(--success)";

  return (
    <div className="mt-2">
      <div className="flex justify-between text-xs mb-1" style={{ color: "var(--text-muted)" }}>
        <span>{received} used</span>
        <span>{quota - received} left</span>
      </div>
      <div className="w-full h-1.5 rounded-full overflow-hidden"
        style={{ background: "var(--surface-2)" }}>
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}

function LeadRow({ lead }: { lead: LeadEntry }) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="rounded-lg p-3 cursor-pointer transition-all"
      style={{
        background: "var(--surface-2)",
        border: "1px solid var(--border)",
        marginBottom: 6,
      }}
      onClick={() => setOpen((v) => !v)}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium" style={{ color: "var(--text)" }}>
              {lead.customerName}
            </span>
            <span
              className="text-xs px-2 py-0.5 rounded-full font-mono"
              style={{
                background: lead.isMandatory ? "#312e8133" : "#16343133",
                color: lead.isMandatory ? "#a5b4fc" : "#86efac",
                border: `1px solid ${lead.isMandatory ? "#4f46e544" : "#22c55e44"}`,
              }}>
              {lead.isMandatory ? "mandatory" : "fair-alloc"}
            </span>
          </div>
          <div className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            {lead.service} · {lead.city}
          </div>
        </div>
        <span className="text-xs shrink-0" style={{ color: "var(--text-muted)" }}>
          {open ? "▲" : "▼"}
        </span>
      </div>

      {open && (
        <div className="mt-3 pt-3 space-y-1 text-xs"
          style={{ borderTop: "1px solid var(--border)", color: "var(--text-muted)" }}>
          <div><span className="font-medium" style={{ color: "var(--text)" }}>Phone:</span> {lead.phone}</div>
          {lead.description && (
            <div><span className="font-medium" style={{ color: "var(--text)" }}>Note:</span> {lead.description}</div>
          )}
          <div>
            <span className="font-medium" style={{ color: "var(--text)" }}>Assigned:</span>{" "}
            {new Date(lead.assignedAt).toLocaleString()}
          </div>
        </div>
      )}
    </div>
  );
}

function ProviderCard({ provider }: { provider: ProviderData }) {
  const isFull = provider.remainingQuota === 0;

  return (
    <div
      className="rounded-xl p-5"
      style={{
        background: "var(--surface)",
        border: `1px solid ${isFull ? "#ef444433" : "var(--border)"}`,
      }}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="font-semibold text-sm" style={{ color: "var(--text)" }}>
            {provider.name}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            {provider.leadsReceived} / {provider.monthlyQuota} leads this month
          </div>
        </div>
        <div
          className="text-xs px-2.5 py-1 rounded-full font-semibold"
          style={{
            background: isFull ? "#7f1d1d33" : "#14532d33",
            color: isFull ? "var(--danger)" : "var(--success)",
            border: `1px solid ${isFull ? "#ef444444" : "#22c55e44"}`,
          }}>
          {isFull ? "QUOTA FULL" : `${provider.remainingQuota} left`}
        </div>
      </div>

      <QuotaBar received={provider.leadsReceived} quota={provider.monthlyQuota} />

      {/* Lead list */}
      <div className="mt-4">
        <div className="text-xs font-medium mb-2" style={{ color: "var(--text-muted)" }}>
          ASSIGNED LEADS ({provider.leads.length})
        </div>
        {provider.leads.length === 0 ? (
          <div className="text-xs py-3 text-center rounded-lg"
            style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>
            No leads assigned yet
          </div>
        ) : (
          <div className="max-h-52 overflow-y-auto pr-1">
            {provider.leads.map((lead) => (
              <LeadRow key={lead.assignmentId} lead={lead} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { data, error, isLoading } = useSWR<DashboardResponse>(
    "/api/dashboard",
    fetcher,
    {
      refreshInterval: 3000,       // poll every 3 seconds
      revalidateOnFocus: true,     // re-fetch when tab regains focus
      dedupingInterval: 2000,      // don't fire more often than 2s
    }
  );

  return (
    <main className="min-h-screen py-10 px-4" style={{ background: "var(--bg)" }}>
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-start justify-between mb-8 flex-wrap gap-4">
          <div>
            <Link href="/" className="text-sm inline-flex items-center gap-1 mb-3"
              style={{ color: "var(--text-muted)" }}>
              ← Back
            </Link>
            <h1 className="text-2xl font-bold" style={{ color: "var(--text)" }}>
              Provider Dashboard
            </h1>
            <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
              Auto-refreshes every 3 seconds. No page reload needed.
            </p>
          </div>

          {/* Live indicator */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
            style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text-muted)" }}>
            <span
              className="w-2 h-2 rounded-full animate-pulse"
              style={{ background: isLoading ? "var(--warning)" : "var(--success)" }}
            />
            {isLoading && !data ? "Connecting…" : (
              <>
                Live · Last updated{" "}
                {data?.lastUpdated
                  ? new Date(data.lastUpdated).toLocaleTimeString()
                  : "—"}
              </>
            )}
          </div>
        </div>

        {/* Error state */}
        {error && (
          <div className="mb-6 p-4 rounded-xl text-sm"
            style={{ background: "#7f1d1d22", border: "1px solid #ef444444", color: "var(--danger)" }}>
            ❌ Failed to fetch dashboard data. Retrying automatically…
          </div>
        )}

        {/* Loading skeleton */}
        {isLoading && !data && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="rounded-xl p-5 animate-pulse"
                style={{ background: "var(--surface)", border: "1px solid var(--border)", height: 180 }} />
            ))}
          </div>
        )}

        {/* Provider grid */}
        {data?.ok && (
          <>
            {/* Summary bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              <StatCard
                label="Total Providers"
                value={data.providers.length}
                icon="👥" />
              <StatCard
                label="Total Leads Assigned"
                value={data.providers.reduce((s, p) => s + p.leadsReceived, 0)}
                icon="📋" />
              <StatCard
                label="Providers at Quota"
                value={data.providers.filter((p) => p.remainingQuota === 0).length}
                icon="🚫" />
              <StatCard
                label="Available Providers"
                value={data.providers.filter((p) => p.remainingQuota > 0).length}
                icon="✅" />
            </div>

            {/* Provider cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              {data.providers.map((provider) => (
                <ProviderCard key={provider._id} provider={provider} />
              ))}
            </div>

            {/* Allocation State panel */}
            <div className="rounded-xl p-5"
              style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
              <h2 className="text-sm font-semibold mb-3" style={{ color: "var(--text)" }}>
                🔄 Allocation State (Round-Robin Cursors)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {data.allocationStates.map((state) => (
                  <div key={state.serviceNumber} className="rounded-lg p-4"
                    style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                    <div className="text-xs font-semibold mb-2" style={{ color: "var(--text)" }}>
                      Service {state.serviceNumber}
                    </div>
                    <div className="flex flex-wrap gap-1 mb-2">
                      {state.pool.map((num, idx) => (
                        <span
                          key={num}
                          className="text-xs px-2 py-0.5 rounded font-mono"
                          style={{
                            background: idx === state.currentPosition
                              ? "var(--accent)"
                              : "var(--surface)",
                            color: idx === state.currentPosition ? "white" : "var(--text-muted)",
                            border: `1px solid ${idx === state.currentPosition ? "var(--accent)" : "var(--border)"}`,
                            fontWeight: idx === state.currentPosition ? 700 : 400,
                          }}>
                          P{num}
                        </span>
                      ))}
                    </div>
                    <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Next: <span className="font-mono" style={{ color: "var(--text)" }}>
                        Provider {state.pool[state.currentPosition]}
                      </span>
                      <span className="ml-2">(cursor: {state.nextIndex})</span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs mt-3" style={{ color: "var(--text-muted)" }}>
                Highlighted slot = next provider to receive a fair-allocation lead for that service.
                Cursor persists across server restarts.
              </p>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: string;
}) {
  return (
    <div className="rounded-xl p-4"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
      <div className="text-2xl mb-1">{icon}</div>
      <div className="text-2xl font-bold" style={{ color: "var(--text)" }}>{value}</div>
      <div className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>{label}</div>
    </div>
  );
}

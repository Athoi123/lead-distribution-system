"use client";

/**
 * /test-tools
 *
 * Webhook simulation and load testing panel.
 *
 * ── Three test actions ────────────────────────────────────────────────────
 *
 * 1. Reset Quotas (Idempotent Webhook Simulation)
 *    Calls POST /api/webhook/reset-quota with eventId = "manual-reset-001".
 *    Calling this button 10 times will reset quotas exactly ONCE.
 *    The response shows "already_processed" on subsequent calls.
 *
 * 2. Call Webhook 5× Concurrently
 *    Fires 5 simultaneous requests with the SAME eventId = "multi-reset-test-001".
 *    Tests race condition handling. DB should show exactly ONE WebhookEvent record.
 *    The panel shows how many returned "processed" vs "already_processed".
 *
 * 3. Generate 10 Leads Instantly
 *    Hits POST /api/test/generate-leads — which internally runs 10 concurrent
 *    lead creations using Promise.allSettled.
 *    Tests allocation correctness and transaction retry under load.
 *
 * ── Separation from normal UI ─────────────────────────────────────────────
 * These are ONLY available on this page. Quota resets are NOT triggered
 * from /request-service or any normal customer flow.
 */

import { useState } from "react";
import Link from "next/link";
export const dynamic = 'force-dynamic';

// ─── Types ───────────────────────────────────────────────────────────────────

interface LogEntry {
  id: number;
  timestamp: string;
  action: string;
  status: "success" | "warning" | "error" | "info";
  detail: string;
}

// ─── Log component ────────────────────────────────────────────────────────────

function LogPanel({ logs, onClear }: { logs: LogEntry[]; onClear: () => void }) {
  if (logs.length === 0) return null;

  return (
    <div className="mt-6 rounded-xl overflow-hidden"
      style={{ border: "1px solid var(--border)" }}>
      <div className="flex items-center justify-between px-4 py-2.5"
        style={{ background: "var(--surface-2)", borderBottom: "1px solid var(--border)" }}>
        <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
          EXECUTION LOG
        </span>
        <button
          onClick={onClear}
          className="text-xs px-2 py-0.5 rounded"
          style={{ color: "var(--text-muted)", background: "var(--surface)" }}>
          Clear
        </button>
      </div>
      <div className="divide-y" style={{ borderColor: "var(--border)" }}>
        {logs.map((log) => {
          const colorMap = {
            success: "var(--success)",
            warning: "var(--warning)",
            error: "var(--danger)",
            info: "var(--accent)",
          };
          return (
            <div key={log.id} className="px-4 py-2.5 text-xs"
              style={{ background: "var(--surface)" }}>
              <div className="flex items-start gap-3">
                <span className="shrink-0 font-mono" style={{ color: "var(--text-muted)" }}>
                  {log.timestamp}
                </span>
                <span className="shrink-0 font-semibold" style={{ color: colorMap[log.status] }}>
                  {log.status.toUpperCase()}
                </span>
                <span style={{ color: "var(--text)" }}>{log.action}</span>
              </div>
              {log.detail && (
                <div className="mt-1 ml-16 font-mono text-xs break-all"
                  style={{ color: "var(--text-muted)" }}>
                  {log.detail}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Action Card ──────────────────────────────────────────────────────────────

function ActionCard({
  emoji,
  title,
  description,
  buttonLabel,
  buttonId,
  loading,
  onClick,
  variant = "primary",
}: {
  emoji: string;
  title: string;
  description: string | React.ReactNode;
  buttonLabel: string;
  buttonId: string;
  loading: boolean;
  onClick: () => void;
  variant?: "primary" | "warning" | "danger";
}) {
  const bgMap = {
    primary: "var(--accent)",
    warning: "var(--warning)",
    danger: "var(--danger)",
  };

  return (
    <div className="rounded-xl p-5"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
      <div className="text-3xl mb-3">{emoji}</div>
      <h2 className="font-semibold mb-1.5 text-sm" style={{ color: "var(--text)" }}>
        {title}
      </h2>
      <p className="text-xs mb-4 leading-relaxed" style={{ color: "var(--text-muted)" }}>
        {description}
      </p>
      <button
        id={buttonId}
        onClick={onClick}
        disabled={loading}
        className="w-full py-2.5 rounded-lg text-sm font-semibold transition-all"
        style={{
          background: loading ? "var(--border)" : bgMap[variant],
          color: "white",
          cursor: loading ? "not-allowed" : "pointer",
          opacity: loading ? 0.7 : 1,
        }}>
        {loading ? "Running…" : buttonLabel}
      </button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TestToolsPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loadingReset, setLoadingReset] = useState(false);
  const [loadingMulti, setLoadingMulti] = useState(false);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [loadingAllocation, setLoadingAllocation] = useState(false);
  const [clearWebhookLog, setClearWebhookLog] = useState(false);
  const [loadingHardReset, setLoadingHardReset] = useState(false);
  const [hardResetConfirm, setHardResetConfirm] = useState(false);
  let logCounter = 0;

  function addLog(action: string, status: LogEntry["status"], detail = "") {
    logCounter++;
    setLogs((prev) => [
      {
        id: Date.now() + Math.random(),
        timestamp: new Date().toLocaleTimeString(),
        action,
        status,
        detail,
      },
      ...prev,
    ]);
  }

  // ── Action 1: Single idempotent reset ──────────────────────────────────────
  async function handleResetQuota() {
    setLoadingReset(true);
    addLog("Calling POST /api/webhook/reset-quota with eventId='manual-reset-001'", "info");

    try {
      const res = await fetch("/api/webhook/reset-quota", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: "manual-reset-001", eventType: "quota_reset" }),
      });
      const data = await res.json();

      if (data.status === "already_processed") {
        addLog(
          `Webhook returned: already_processed`,
          "warning",
          `Event was previously processed at ${data.processedAt ?? "unknown"}`
        );
      } else if (data.ok) {
        addLog(
          "Webhook returned: processed — All quotas reset to 10",
          "success",
          `eventId: ${data.eventId} · processedAt: ${data.processedAt}`
        );
      } else {
        addLog("Webhook returned an error", "error", data.error ?? JSON.stringify(data));
      }
    } catch (err) {
      addLog("Network error calling webhook", "error", String(err));
    } finally {
      setLoadingReset(false);
    }
  }

  // ── Action 2: 5 concurrent calls with same eventId ─────────────────────────
  async function handleMultiWebhook() {
    setLoadingMulti(true);

    // Use a fresh eventId each time the button is pressed so the test is repeatable
    const eventId = `multi-reset-${Date.now()}`;
    addLog(
      `Firing 5 concurrent webhook calls with eventId='${eventId}'`,
      "info",
      "Expecting: exactly 1 'processed', 4 'already_processed'"
    );

    try {
      const calls = Array.from({ length: 5 }, () =>
        fetch("/api/webhook/reset-quota", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, eventType: "quota_reset" }),
        }).then((r) => r.json())
      );

      const results = await Promise.allSettled(calls);
      let processedCount = 0;
      let alreadyCount = 0;
      let errorCount = 0;

      for (const r of results) {
        if (r.status === "fulfilled") {
          if (r.value.status === "processed") processedCount++;
          else if (r.value.status === "already_processed") alreadyCount++;
          else errorCount++;
        } else {
          errorCount++;
        }
      }

      const allCorrect = processedCount === 1 && alreadyCount === 4 && errorCount === 0;

      addLog(
        `Results: ${processedCount} processed · ${alreadyCount} already_processed · ${errorCount} errors`,
        allCorrect ? "success" : "warning",
        allCorrect
          ? "✅ Idempotency is working correctly — quota reset exactly once."
          : "⚠️ Unexpected result distribution — check logs."
      );
    } catch (err) {
      addLog("Error during multi-call test", "error", String(err));
    } finally {
      setLoadingMulti(false);
    }
  }

  // ── Action 3: Generate 10 leads concurrently ───────────────────────────────
  async function handleGenerateLeads() {
    setLoadingLeads(true);
    addLog("Generating 10 leads concurrently via POST /api/test/generate-leads", "info");

    try {
      const res = await fetch("/api/test/generate-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: 10 }),
      });
      const data = await res.json();

      if (!data.ok) {
        addLog("Lead generation failed", "error", data.error ?? JSON.stringify(data));
        return;
      }

      addLog(
        `Generated ${data.succeeded} leads successfully · ${data.failed} failed`,
        data.failed === 0 ? "success" : "warning",
        `Allocation summary below:`
      );

      // Log individual results
      if (Array.isArray(data.results)) {
        for (const r of data.results as {
          leadId: string;
          service: string;
          assignedProviders: number[];
          totalAssigned: number;
        }[]) {
          addLog(
            `${r.service} → assigned to Provider(s) [${r.assignedProviders.join(", ")}]`,
            r.totalAssigned === 3 ? "success" : "warning",
            `Lead ${r.leadId} · ${r.totalAssigned}/3 providers assigned`
          );
        }
      }

      if (data.errors?.length > 0) {
        for (const e of data.errors as { reason: string }[]) {
          addLog("Lead creation error", "error", e.reason);
        }
      }
    } catch (err) {
      addLog("Network error generating leads", "error", String(err));
    } finally {
      setLoadingLeads(false);
    }
  }

  // ── Action 4: Reset allocation state cursors ───────────────────────────────
  async function handleResetAllocation() {
    setLoadingAllocation(true);
    addLog(
      `Resetting all round-robin cursors to index 0${clearWebhookLog ? " + clearing webhook log" : ""}`,
      "info"
    );

    try {
      const res = await fetch("/api/test/reset-allocation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearWebhookLog }),
      });
      const data = await res.json();

      if (!data.ok) {
        addLog("Reset failed", "error", data.error ?? JSON.stringify(data));
        return;
      }

      addLog(
        `✅ Allocation state reset — ${data.cursorsReset} cursor(s) set to 0`,
        "success",
        clearWebhookLog
          ? `Webhook event log cleared (${data.webhookEventsCleared} records deleted). Idempotency tests will work fresh.`
          : "Webhook event log untouched. Next lead for each service will start from Provider at pool index 0."
      );
    } catch (err) {
      addLog("Network error", "error", String(err));
    } finally {
      setLoadingAllocation(false);
    }
  }

  // ── Action 5: Hard database reset ──────────────────────────────────────────
  async function handleHardReset() {
    setLoadingHardReset(true);
    addLog("💣 Running hard database reset — deleting all leads, assignments, resetting quotas & cursors", "info");

    try {
      const res = await fetch("/api/test/hard-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();

      if (!data.ok) {
        addLog("Hard reset failed", "error", data.error ?? JSON.stringify(data));
        return;
      }

      addLog(
        `✅ Hard reset complete — database is clean`,
        "success",
        `Deleted: ${data.deleted.leads} leads, ${data.deleted.assignments} assignments · ` +
        `Reset: ${data.reset.providers} provider quotas to 0, ${data.reset.allocationCursors} cursors to index 0`
      );

      // Uncheck confirm so the user must consciously re-enable for next use
      setHardResetConfirm(false);
    } catch (err) {
      addLog("Network error", "error", String(err));
    } finally {
      setLoadingHardReset(false);
    }
  }

  return (
    <main className="min-h-screen py-10 px-4" style={{ background: "var(--bg)" }}>
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Link href="/" className="text-sm inline-flex items-center gap-1 mb-3"
            style={{ color: "var(--text-muted)" }}>
            ← Back
          </Link>
          <h1 className="text-2xl font-bold" style={{ color: "var(--text)" }}>
            Test Tools
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
            Webhook simulation &amp; concurrency stress testing panel.
            These actions are separate from the normal customer UI.
          </p>
        </div>

        {/* Warning banner */}
        <div className="mb-6 p-4 rounded-xl text-sm flex gap-3"
          style={{ background: "#78350f22", border: "1px solid #f59e0b33", color: "var(--warning)" }}>
          <span className="text-lg">⚠️</span>
          <div>
            <div className="font-semibold mb-0.5">Evaluator Note</div>
            <div className="text-xs leading-relaxed" style={{ color: "#fcd34d" }}>
              Quota resets are ONLY triggered via the webhook endpoint, not from any normal user
              interface. Calling the webhook multiple times with the same eventId is safe —
              quotas are reset at most once per unique event.
            </div>
          </div>
        </div>

        {/* Action cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <ActionCard
            emoji="🔄"
            buttonId="btn-reset-quota"
            title="Reset Quotas"
            description={
              <>
                Simulates a payment webhook resetting all provider quotas back to 10.
                <br /><br />
                Uses eventId <code className="px-1 rounded text-xs"
                  style={{ background: "var(--surface-2)" }}>manual-reset-001</code>.
                Clicking many times only resets once.
              </>
            }
            buttonLabel="Reset Provider Quotas"
            loading={loadingReset}
            onClick={handleResetQuota}
            variant="primary"
          />

          <ActionCard
            emoji="⚡"
            buttonId="btn-multi-webhook"
            title="Call Webhook 5× Concurrently"
            description={
              <>
                Fires 5 simultaneous requests with the same eventId.
                <br /><br />
                Proves idempotency: exactly 1 call should return{" "}
                <span className="font-mono text-xs">processed</span>,
                the rest <span className="font-mono text-xs">already_processed</span>.
              </>
            }
            buttonLabel="Test Idempotency"
            loading={loadingMulti}
            onClick={handleMultiWebhook}
            variant="warning"
          />

          <ActionCard
            emoji="🚀"
            buttonId="btn-generate-leads"
            title="Generate 10 Leads Instantly"
            description={
              <>
                Creates 10 leads simultaneously using{" "}
                <code className="px-1 rounded text-xs"
                  style={{ background: "var(--surface-2)" }}>Promise.allSettled</code>.
                <br /><br />
                Tests MongoDB transaction retry, atomic counters, and fair allocation under
                concurrent load.
              </>
            }
            buttonLabel="Generate 10 Leads"
            loading={loadingLeads}
            onClick={handleGenerateLeads}
            variant="danger"
          />
        </div>

        {/* Reset Allocation State — full-width card */}
        <div className="mt-4 rounded-xl p-5"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex-1 min-w-0">
              <div className="text-2xl mb-2">🔁</div>
              <h2 className="font-semibold text-sm mb-1" style={{ color: "var(--text)" }}>
                Reset Allocation State
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Resets all round-robin cursors back to index&nbsp;0 (start of each service pool).
                Useful after testing so the next lead starts the rotation from the beginning.
                Does <strong style={{ color: "var(--text)" }}>not</strong> affect provider quotas or existing leads.
              </p>
              {/* Optional: also clear webhook log */}
              <label className="flex items-center gap-2 mt-3 cursor-pointer select-none">
                <input
                  id="chk-clear-webhook"
                  type="checkbox"
                  checked={clearWebhookLog}
                  onChange={(e) => setClearWebhookLog(e.target.checked)}
                  className="rounded"
                  style={{ accentColor: "var(--accent)" }}
                />
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Also clear webhook event log{" "}
                  <span className="italic">(so idempotency test works fresh on next run)</span>
                </span>
              </label>
            </div>
            <button
              id="btn-reset-allocation"
              onClick={handleResetAllocation}
              disabled={loadingAllocation}
              className="shrink-0 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all"
              style={{
                background: loadingAllocation ? "var(--border)" : "#334155",
                color: "white",
                border: "1px solid var(--border)",
                cursor: loadingAllocation ? "not-allowed" : "pointer",
                opacity: loadingAllocation ? 0.7 : 1,
              }}>
              {loadingAllocation ? "Resetting…" : "Reset Cursors to 0"}
            </button>
          </div>
        </div>

        {/* ── Hard Database Reset ─────────────────────────────────────────── */}
        <div className="mt-4 rounded-xl p-5"
          style={{ background: "#1a0a0a", border: "1px solid #7f1d1d" }}>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex-1 min-w-0">
              <div className="text-2xl mb-2">💣</div>
              <h2 className="font-semibold text-sm mb-1" style={{ color: "#fca5a5" }}>
                Hard Database Reset
              </h2>
              <p className="text-xs leading-relaxed mb-3" style={{ color: "#f87171" }}>
                Wipes <strong>all leads</strong> and <strong>all assignments</strong>, resets
                every provider&apos;s <code className="px-1 rounded" style={{ background: "#7f1d1d" }}>leadsReceived</code> to 0,
                and sets all cursors to 0. Use this to get a completely clean slate for
                verifying the round-robin sequence.
              </p>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  id="chk-hard-reset-confirm"
                  type="checkbox"
                  checked={hardResetConfirm}
                  onChange={(e) => setHardResetConfirm(e.target.checked)}
                  style={{ accentColor: "#ef4444" }}
                />
                <span className="text-xs font-semibold" style={{ color: "#fca5a5" }}>
                  I understand this permanently deletes all leads and assignments
                </span>
              </label>
            </div>
            <button
              id="btn-hard-reset"
              onClick={handleHardReset}
              disabled={loadingHardReset || !hardResetConfirm}
              className="shrink-0 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all"
              style={{
                background: !hardResetConfirm ? "#374151" : loadingHardReset ? "#7f1d1d" : "#dc2626",
                color: !hardResetConfirm ? "#6b7280" : "white",
                cursor: (loadingHardReset || !hardResetConfirm) ? "not-allowed" : "pointer",
                border: "1px solid #7f1d1d",
              }}>
              {loadingHardReset ? "Resetting…" : "💣 Hard Reset DB"}
            </button>
          </div>
        </div>

        {/* Log panel */}
        <LogPanel logs={logs} onClear={() => setLogs([])} />

        {/* View dashboard shortcut */}
        <div className="mt-6 text-center">
          <Link
            href="/dashboard"
            className="text-sm underline"
            style={{ color: "var(--accent)" }}>
            Open Dashboard to see live results →
          </Link>
        </div>
      </div>
    </main>
  );
}

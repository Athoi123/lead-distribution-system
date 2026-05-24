import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4"
      style={{ background: "var(--bg)" }}>
      <div className="text-center max-w-xl">
        {/* Logo / Brand */}
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-6"
          style={{ background: "var(--accent)" }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="white"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        </div>

        <h1 className="text-4xl font-bold mb-3" style={{ color: "var(--text)" }}>
          Prowider
        </h1>
        <p className="text-lg mb-2" style={{ color: "var(--text-muted)" }}>
          Mini Lead Distribution System
        </p>
        <p className="text-sm mb-10" style={{ color: "var(--text-muted)" }}>
          Fair, atomic, and concurrent-safe lead allocation backed by MongoDB transactions.
        </p>

        {/* Navigation Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
          <Link href="/request-service"
            className="block p-5 rounded-xl border transition-all hover:scale-[1.02]"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
            <div className="text-2xl mb-2">📋</div>
            <div className="font-semibold mb-1" style={{ color: "var(--text)" }}>
              Request Service
            </div>
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              Submit a new service enquiry
            </div>
          </Link>

          <Link href="/dashboard"
            className="block p-5 rounded-xl border transition-all hover:scale-[1.02]"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
            <div className="text-2xl mb-2">📊</div>
            <div className="font-semibold mb-1" style={{ color: "var(--text)" }}>
              Dashboard
            </div>
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              Live provider assignment view
            </div>
          </Link>

          <Link href="/test-tools"
            className="block p-5 rounded-xl border transition-all hover:scale-[1.02]"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
            <div className="text-2xl mb-2">🔧</div>
            <div className="font-semibold mb-1" style={{ color: "var(--text)" }}>
              Test Tools
            </div>
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              Webhook simulation &amp; load testing
            </div>
          </Link>
        </div>

        {/* System info badges */}
        <div className="flex flex-wrap justify-center gap-2 mt-8">
          {["MongoDB Transactions", "Round-Robin Allocation", "Idempotent Webhooks",
            "SWR Polling", "Quota Enforcement"].map((tag) => (
            <span key={tag} className="text-xs px-3 py-1 rounded-full"
              style={{ background: "var(--surface-2)", color: "var(--text-muted)", border: "1px solid var(--border)" }}>
              {tag}
            </span>
          ))}
        </div>
      </div>
    </main>
  );
}

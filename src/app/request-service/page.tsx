"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

interface Service {
  _id: string;
  name: string;
  serviceNumber: number;
}

interface FormData {
  name: string;
  phone: string;
  city: string;
  serviceId: string;
  description: string;
}

type SubmitStatus = "idle" | "submitting" | "success" | "error" | "duplicate";

export default function RequestServicePage() {
  const [services, setServices] = useState<Service[]>([]);
  const [form, setForm] = useState<FormData>({
    name: "",
    phone: "",
    city: "",
    serviceId: "",
    description: "",
  });
  const [status, setStatus] = useState<SubmitStatus>("idle");
  const [message, setMessage] = useState("");
  const [assignedProviders, setAssignedProviders] = useState<number[]>([]);

  // Fetch services on mount
  useEffect(() => {
    fetch("/api/services")
      .then((r) => r.json())
      .then((data) => {
        if (data.ok) setServices(data.services);
      })
      .catch(() => {});
  }, []);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (status !== "idle") setStatus("idle");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("submitting");
    setMessage("");
    setAssignedProviders([]);

    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (res.status === 409) {
        setStatus("duplicate");
        setMessage(data.error);
        return;
      }

      if (!res.ok || !data.ok) {
        setStatus("error");
        setMessage(data.error ?? "Something went wrong. Please try again.");
        return;
      }

      setStatus("success");
      setMessage(`Lead submitted successfully! Assigned to ${data.assignment.totalAssigned} provider(s).`);
      setAssignedProviders(data.assignment.assignedProviderNumbers ?? []);

      // Reset form
      setForm({ name: "", phone: "", city: "", serviceId: "", description: "" });
    } catch {
      setStatus("error");
      setMessage("Network error. Please check your connection and try again.");
    }
  };

  const inputClass =
    "w-full px-4 py-2.5 rounded-lg text-sm outline-none transition-all";
  const inputStyle = {
    background: "var(--surface-2)",
    border: "1px solid var(--border)",
    color: "var(--text)",
  };

  return (
    <main className="min-h-screen py-10 px-4" style={{ background: "var(--bg)" }}>
      <div className="max-w-lg mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Link href="/" className="text-sm mb-4 inline-flex items-center gap-1"
            style={{ color: "var(--text-muted)" }}>
            ← Back
          </Link>
          <h1 className="text-2xl font-bold" style={{ color: "var(--text)" }}>
            Request a Service
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
            Submit your enquiry and we&apos;ll assign the right providers instantly.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}
          className="rounded-xl p-6 space-y-4"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>

          {/* Name */}
          <div>
            <label className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--text-muted)" }}>
              Full Name *
            </label>
            <input
              id="field-name"
              name="name"
              type="text"
              required
              value={form.name}
              onChange={handleChange}
              placeholder="e.g. Rahul Sharma"
              className={inputClass}
              style={inputStyle}
            />
          </div>

          {/* Phone */}
          <div>
            <label className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--text-muted)" }}>
              Phone Number *
            </label>
            <input
              id="field-phone"
              name="phone"
              type="tel"
              required
              value={form.phone}
              onChange={handleChange}
              placeholder="e.g. 9999999999"
              className={inputClass}
              style={inputStyle}
            />
          </div>

          {/* City */}
          <div>
            <label className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--text-muted)" }}>
              City *
            </label>
            <input
              id="field-city"
              name="city"
              type="text"
              required
              value={form.city}
              onChange={handleChange}
              placeholder="e.g. Mumbai"
              className={inputClass}
              style={inputStyle}
            />
          </div>

          {/* Service Type */}
          <div>
            <label className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--text-muted)" }}>
              Service Type *
            </label>
            <select
              id="field-service"
              name="serviceId"
              required
              value={form.serviceId}
              onChange={handleChange}
              className={inputClass}
              style={{ ...inputStyle, cursor: "pointer" }}>
              <option value="" disabled>Select a service…</option>
              {services.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--text-muted)" }}>
              Description
            </label>
            <textarea
              id="field-description"
              name="description"
              rows={3}
              value={form.description}
              onChange={handleChange}
              placeholder="Describe your requirements…"
              className={inputClass}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </div>

          {/* Submit */}
          <button
            id="btn-submit"
            type="submit"
            disabled={status === "submitting"}
            className="w-full py-3 rounded-lg font-semibold text-sm transition-all"
            style={{
              background: status === "submitting" ? "var(--border)" : "var(--accent)",
              color: "white",
              cursor: status === "submitting" ? "not-allowed" : "pointer",
            }}>
            {status === "submitting" ? "Submitting…" : "Submit Enquiry"}
          </button>
        </form>

        {/* Status feedback */}
        {status === "success" && (
          <div className="mt-4 p-4 rounded-xl text-sm"
            style={{ background: "#14532d22", border: "1px solid #22c55e44", color: "var(--success)" }}>
            <div className="font-semibold mb-1">✅ {message}</div>
            {assignedProviders.length > 0 && (
              <div style={{ color: "var(--text-muted)" }}>
                Assigned to Provider{assignedProviders.length > 1 ? "s" : ""}{" "}
                <span className="font-mono font-semibold" style={{ color: "var(--text)" }}>
                  {assignedProviders.join(", ")}
                </span>
              </div>
            )}
            <div className="mt-2">
              <Link href="/dashboard" className="underline" style={{ color: "var(--accent)" }}>
                View on Dashboard →
              </Link>
            </div>
          </div>
        )}

        {status === "duplicate" && (
          <div className="mt-4 p-4 rounded-xl text-sm"
            style={{ background: "#78350f22", border: "1px solid #f59e0b44", color: "var(--warning)" }}>
            ⚠️ {message}
          </div>
        )}

        {status === "error" && (
          <div className="mt-4 p-4 rounded-xl text-sm"
            style={{ background: "#7f1d1d22", border: "1px solid #ef444444", color: "var(--danger)" }}>
            ❌ {message}
          </div>
        )}

        {/* Duplicate rule explanation */}
        <div className="mt-4 p-4 rounded-xl text-xs"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text-muted)" }}>
          <span className="font-semibold" style={{ color: "var(--text)" }}>Duplicate rule:</span>{" "}
          The same phone number can submit for different services, but cannot re-submit for a service
          they&apos;ve already enquired about. This is enforced at the database level.
        </div>
      </div>
    </main>
  );
}

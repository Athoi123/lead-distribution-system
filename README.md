# Prowider — Mini Lead Distribution System

A full-stack lead distribution system built with **Next.js 14** and **MongoDB Atlas**.

## Live Demo
> Add your Vercel URL here after deployment

## Tech Stack
- **Framework**: Next.js 14 (App Router)
- **Database**: MongoDB Atlas (Mongoose ORM)
- **Styling**: Tailwind CSS
- **Real-time**: SWR client polling (3s interval)

## Setup Instructions

### 1. Prerequisites
- Node.js 18+
- A MongoDB Atlas cluster (M0 free tier works — must be a **replica set**, which Atlas provides by default)

### 2. Environment Variables

Create a `.env.local` file at the project root:

```env
MONGODB_URI=your_mongodb_atlas_connection_string
```

### 3. Install & Run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### 4. Seed the Database

Visit `/api/seed` once in your browser, or the app seeds automatically on first request.

### 5. Deploy to Vercel

```bash
npx vercel --prod
```

Add `MONGODB_URI` to your Vercel project environment variables.

---

## Routes

| Route | Purpose |
|---|---|
| `/` | Landing page |
| `/request-service` | Customer enquiry form |
| `/dashboard` | Provider dashboard (auto-refreshes every 3s) |
| `/test-tools` | Webhook simulation & load testing panel |
| `POST /api/leads` | Create a lead + trigger allocation |
| `GET /api/dashboard` | Dashboard data (polled by SWR) |
| `GET /api/services` | Service list for dropdown |
| `POST /api/webhook/reset-quota` | Idempotent quota reset |
| `POST /api/test/generate-leads` | Concurrent lead generation for stress testing |
| `GET /api/seed` | Manual DB seed trigger |

---

## Allocation Algorithm

### Overview
Each lead is assigned to **exactly 3 providers** via a two-phase process wrapped in a **MongoDB multi-document transaction**.

### Phase 1 — Mandatory Assignment
Hard-coded rules applied first:

| Service | Mandatory Providers |
|---|---|
| Service 1 | Provider 1 |
| Service 2 | Provider 5 |
| Service 3 | Provider 1 AND Provider 4 |

If a mandatory provider has exhausted their monthly quota (10 leads), they are skipped gracefully.

### Phase 2 — Fair Round-Robin
The remaining slot(s) are filled from a service-specific pool using a **persistent cursor** stored in the `AllocationState` MongoDB collection:

| Service | Pool |
|---|---|
| Service 1 | Providers 2, 3, 4 |
| Service 2 | Providers 6, 7, 8 |
| Service 3 | Providers 2, 3, 5, 6, 7, 8 |

The cursor is advanced atomically using `findOneAndUpdate` with `{ $inc: { nextIndex: 1 } }` and `returnDocument: "before"`. This guarantees:
- Two concurrent leads get **different** cursor positions
- The cursor **survives server restarts** (persisted in DB)
- The rotation is **deterministic** (not random)

Providers at quota or already assigned to this lead are skipped, and the cursor continues walking the pool.

---

## Concurrency Handling

All writes in the allocation pipeline run inside a **MongoDB multi-document transaction** (`session.withTransaction()`):

- `leadsReceived` is incremented with `$inc` — never read-modify-write in JavaScript
- `AllocationState.nextIndex` advances atomically
- If MongoDB raises a `WriteConflict` (code 112), the entire allocation retries up to **3 times** with exponential backoff (50ms, 100ms, 150ms)

This guarantees correctness even when 10 leads are submitted simultaneously.

---

## Webhook Idempotency

`POST /api/webhook/reset-quota` requires an `eventId` (UUID) in the request body.

**Algorithm:**
1. Check `WebhookEvent` collection for `{ eventId }`
2. If **found** → return `{ status: "already_processed" }` — no side effects
3. If **not found** → reset all provider `leadsReceived` to 0, then insert `WebhookEvent`

The `WebhookEvent` collection has a **unique index on `eventId`**. If two concurrent calls both pass step 1, only one insert succeeds — the other gets MongoDB E11000 and is treated as `already_processed`. This makes idempotency **bulletproof at the database level**.

---

## Database Design

| Collection | Key Indexes |
|---|---|
| `leads` | Compound unique `{phone, service}` — prevents duplicate enquiries |
| `leadassignments` | Compound unique `{lead, provider}` — prevents double-assignment |
| `allocationstates` | Unique `{serviceNumber}` — one cursor per service |
| `webhookevents` | Unique `{eventId}` — idempotency guarantee |
| `providers` | Unique `{providerNumber}` — fast rule lookups |
| `services` | Unique `{serviceNumber}` — fast rule lookups |

/**
 * lib/models/AllocationState.ts
 *
 * Stores the persistent round-robin cursor for each service's fair-allocation
 * pool. One document per service (3 total).
 *
 * WHY THIS EXISTS:
 *   Random selection is explicitly prohibited. We must rotate providers
 *   fairly over time and survive server restarts. Storing the cursor in
 *   MongoDB achieves both goals.
 *
 * HOW IT WORKS:
 *   `nextIndex` is the index into `pool[]` for the NEXT fair-allocation.
 *   It is incremented atomically using MongoDB's $inc operator via
 *   findOneAndUpdate({ returnDocument: "before" }).
 *
 *   Returning the BEFORE value gives us the current position to assign,
 *   while the post-increment value is already written for the next caller.
 *   This makes the cursor advance atomic and race-condition-free.
 *
 * EXAMPLE — Service 1 pool: [2, 3, 4]
 *   nextIndex = 0 → assign Provider 2, nextIndex becomes 1
 *   nextIndex = 1 → assign Provider 3, nextIndex becomes 2
 *   nextIndex = 2 → assign Provider 4, nextIndex becomes 3
 *   nextIndex = 3 → 3 % 3 = 0 → assign Provider 2 again (wrap)
 *
 * SKIPPING (quota exhaustion):
 *   If the candidate at startIndex is full or already assigned, we walk
 *   forward through the pool (up to pool.length attempts) to find the next
 *   available provider. The cursor still advances by 1 regardless, keeping
 *   global rotation fair even when skips happen.
 */
import mongoose, { Document, Model, Schema } from "mongoose";

export interface IAllocationState extends Document {
  serviceNumber: number;  // 1 | 2 | 3 — matches Service.serviceNumber
  pool: number[];         // ordered list of providerNumbers eligible for fair allocation
  nextIndex: number;      // monotonically increasing cursor (modulo pool.length at read time)
  updatedAt: Date;
}

const AllocationStateSchema = new Schema<IAllocationState>(
  {
    serviceNumber: {
      type: Number,
      required: true,
      unique: true,
      min: 1,
      max: 3,
    },
    pool: {
      type: [Number],
      required: true,
    },
    nextIndex: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

const AllocationState: Model<IAllocationState> =
  mongoose.models.AllocationState ||
  mongoose.model<IAllocationState>("AllocationState", AllocationStateSchema);

export default AllocationState;

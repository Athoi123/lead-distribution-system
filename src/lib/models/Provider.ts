/**
 * lib/models/Provider.ts
 *
 * Represents one of the 8 lead-receiving providers.
 *
 * Key fields:
 *  - providerNumber (1–8): integer key used by allocation rules.
 *  - monthlyQuota:  the ceiling for leads this provider can receive
 *                   in the current billing cycle (reset via webhook).
 *  - leadsReceived: current count for this cycle. Incremented atomically
 *                   with $inc inside a MongoDB transaction — never
 *                   read-modify-write in application memory.
 *  - quotaResetAt:  timestamp of the last quota reset. Used by the
 *                   webhook idempotency check to know whether the
 *                   current eventId has already been applied.
 */
import mongoose, { Document, Model, Schema } from "mongoose";

export interface IProvider extends Document {
  name: string;
  providerNumber: number; // 1 – 8
  monthlyQuota: number;   // ceiling per billing cycle (default 10)
  leadsReceived: number;  // atomic counter — do NOT mutate in JS; use $inc
  quotaResetAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ProviderSchema = new Schema<IProvider>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    providerNumber: {
      type: Number,
      required: true,
      unique: true,
      min: 1,
      max: 8,
    },
    monthlyQuota: {
      type: Number,
      required: true,
      default: 10,
      min: 0,
    },
    leadsReceived: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    quotaResetAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

const Provider: Model<IProvider> =
  mongoose.models.Provider ||
  mongoose.model<IProvider>("Provider", ProviderSchema);

export default Provider;

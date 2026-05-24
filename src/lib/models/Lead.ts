/**
 * lib/models/Lead.ts
 *
 * Represents a customer service enquiry.
 *
 * Duplicate prevention is enforced at the DATABASE LEVEL via a compound
 * unique index on { phone, service }. This means even if two concurrent
 * requests slip past application-layer checks, MongoDB guarantees only
 * one lead per phone-per-service will ever be persisted.
 *
 * If a duplicate insert is attempted, MongoDB throws error code 11000
 * (E11000 DuplicateKey). The API route catches this and returns HTTP 409.
 */
import mongoose, { Document, Model, Schema, Types } from "mongoose";

export interface ILead extends Document {
  name: string;
  phone: string;
  city: string;
  service: Types.ObjectId;   // ref → Service
  description: string;
  status: "pending" | "assigned";
  createdAt: Date;
  updatedAt: Date;
}

const LeadSchema = new Schema<ILead>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      required: true,
      trim: true,
    },
    service: {
      type: Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["pending", "assigned"],
      default: "pending",
    },
  },
  { timestamps: true }
);

/**
 * CRITICAL: Compound unique index — enforces the business rule at DB level.
 * Same phone number cannot submit two leads for the same service.
 * This is NOT just a frontend check.
 */
LeadSchema.index({ phone: 1, service: 1 }, { unique: true });

const Lead: Model<ILead> =
  mongoose.models.Lead || mongoose.model<ILead>("Lead", LeadSchema);

export default Lead;

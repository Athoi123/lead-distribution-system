/**
 * lib/models/Service.ts
 *
 * Represents a service category (Service 1, 2, 3).
 * `serviceNumber` (1–3) is used by the allocation engine to look up
 * mandatory provider rules and fair-allocation pools without string matching.
 */
import mongoose, { Document, Model, Schema } from "mongoose";

export interface IService extends Document {
  name: string;
  serviceNumber: number; // 1 | 2 | 3
  createdAt: Date;
}

const ServiceSchema = new Schema<IService>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    serviceNumber: {
      type: Number,
      required: true,
      unique: true,
      min: 1,
      max: 3,
    },
  },
  { timestamps: true }
);

// Prevent model re-registration during Next.js hot-reload
const Service: Model<IService> =
  mongoose.models.Service ||
  mongoose.model<IService>("Service", ServiceSchema);

export default Service;

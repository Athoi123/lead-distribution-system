/**
 * lib/models/LeadAssignment.ts
 *
 * Junction document linking one Lead to one Provider.
 * Each lead generates exactly 3 of these documents (or fewer only if
 * all providers in the relevant pool have exhausted their quota).
 *
 * The compound unique index on { lead, provider } enforces at the DB level
 * that the same provider can never receive the same lead twice — even under
 * concurrent assignment attempts.
 *
 * `isMandatory` distinguishes mandatory assignments (driven by hard rules)
 * from fair-allocation assignments (driven by round-robin cursor).
 * This flag is useful for analytics and debugging the allocation engine.
 */
import mongoose, { Document, Model, Schema, Types } from "mongoose";

export interface ILeadAssignment extends Document {
  lead: Types.ObjectId;      // ref → Lead
  provider: Types.ObjectId;  // ref → Provider
  isMandatory: boolean;
  assignedAt: Date;
}

const LeadAssignmentSchema = new Schema<ILeadAssignment>(
  {
    lead: {
      type: Schema.Types.ObjectId,
      ref: "Lead",
      required: true,
    },
    provider: {
      type: Schema.Types.ObjectId,
      ref: "Provider",
      required: true,
    },
    isMandatory: {
      type: Boolean,
      required: true,
      default: false,
    },
    assignedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    // No timestamps: { } — we manage assignedAt manually for clarity
  }
);

/**
 * CRITICAL: Prevents the same provider from being assigned the same lead
 * twice, even under concurrent conditions.
 */
LeadAssignmentSchema.index({ lead: 1, provider: 1 }, { unique: true });

/**
 * Index on provider alone for fast dashboard queries:
 *   LeadAssignment.find({ provider: id }).populate("lead")
 */
LeadAssignmentSchema.index({ provider: 1 });

/**
 * Index on lead alone for fast assignment lookup per lead.
 */
LeadAssignmentSchema.index({ lead: 1 });

const LeadAssignment: Model<ILeadAssignment> =
  mongoose.models.LeadAssignment ||
  mongoose.model<ILeadAssignment>("LeadAssignment", LeadAssignmentSchema);

export default LeadAssignment;

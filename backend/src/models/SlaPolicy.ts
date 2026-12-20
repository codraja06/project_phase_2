import mongoose, { Schema, Document } from 'mongoose';
import { durableAuditPlugin } from '../services/auditContext';

export interface ISlaPolicy extends Document {
  department: string;
  category: string;
  severity: 'any' | 'Low' | 'Medium' | 'High';
  acknowledgementHours: number;
  resolutionHours: number;
  escalationHours: number | null;
  enabled: boolean;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<ISlaPolicy>({
  department: { type: String, trim: true, maxlength: 100, default: '*' },
  category: { type: String, trim: true, lowercase: true, maxlength: 80, default: '*' },
  severity: { type: String, enum: ['any', 'Low', 'Medium', 'High'], default: 'any' },
  acknowledgementHours: { type: Number, required: true, min: 1, max: 8760 },
  resolutionHours: { type: Number, required: true, min: 1, max: 8760 },
  escalationHours: { type: Number, min: 1, max: 8760, default: null },
  enabled: { type: Boolean, default: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

schema.index({ department: 1, category: 1, severity: 1 }, { unique: true });
schema.plugin(durableAuditPlugin, { entity: 'SlaPolicy' });

export const SlaPolicy = mongoose.model<ISlaPolicy>('SlaPolicy', schema);

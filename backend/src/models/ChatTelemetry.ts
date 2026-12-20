import { Schema, model } from 'mongoose';

/** Aggregate-only observability for the CivicTrack assistant. Stores NO private message text or secrets. */
const schema = new Schema({
  provider: { type: String, required: true }, // 'gemini' | 'openai' | 'custom' | 'guide'
  modelName: { type: String, default: '' },
  success: { type: Boolean, required: true },
  latencyMs: { type: Number, required: true, min: 0 },
  promptTokens: { type: Number, default: 0 },
  completionTokens: { type: Number, default: 0 },
  totalTokens: { type: Number, default: 0 },
  toolsCalled: { type: [String], default: [] },
  toolFailures: { type: Number, default: 0 },
  knowledgeHits: { type: Number, default: 0 },
  errorCode: { type: String, default: null },
  feedback: { type: String, enum: ['up', 'down', null], default: null },
  at: { type: Date, default: Date.now, index: true },
}, { versionKey: false });

schema.index({ at: -1 });
schema.index({ provider: 1, at: -1 });

export const ChatTelemetry = model('ChatTelemetry', schema);

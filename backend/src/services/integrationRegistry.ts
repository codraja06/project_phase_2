import mongoose from 'mongoose';
import axios from 'axios';
import { env } from '../config/env';
import { emailConfigured, smsConfigured } from './contactDeliveryService';
import { resolveChatProvider } from './civicAssistantService';

export interface IntegrationDescriptor {
  id: string;
  provider: string;
  feature: string;
  enabled: boolean;
  configured: boolean;
  healthStatus: 'ok' | 'degraded' | 'unavailable' | 'not_configured';
  lastCheckedAt: string;
  lastError: string | null;
  officialDocsUrl: string;
  notes?: string;
}

const lastErrors = new Map<string, string>();
export const recordIntegrationError = (id: string, safeMessage: string) => {
  lastErrors.set(id, safeMessage.slice(0, 200));
};
export const clearIntegrationError = (id: string) => {
  lastErrors.delete(id);
};

/** Central registry returning provider status WITHOUT ever exposing credentials, tokens, or URIs. */
export async function getIntegrationRegistry(): Promise<IntegrationDescriptor[]> {
  const checkedAt = new Date().toISOString();
  const dbOk = mongoose.connection.readyState === 1;
  const cloudinaryOk = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
  const chatProvider = resolveChatProvider();

  let aiHealth: 'ok' | 'degraded' | 'unavailable' = 'unavailable';
  let aiNotes = 'AI microservice unreachable.';
  try {
    const resp = await axios.get(`${env.AI_SERVICE_URL}/health`, { timeout: 3000 });
    aiHealth = resp.data?.modelConfigured ? 'ok' : 'degraded';
    aiNotes = `${Number(resp.data?.modelCount || 0)} YOLO model(s) loaded.`;
    clearIntegrationError('ai_vision');
  } catch {
    recordIntegrationError('ai_vision', 'Health probe timed out or refused.');
  }

  return [
    {
      id: 'database',
      provider: 'MongoDB (Mongoose)',
      feature: 'Primary application database',
      enabled: true,
      configured: Boolean(env.MONGODB_URI),
      healthStatus: dbOk ? 'ok' : 'unavailable',
      lastCheckedAt: checkedAt,
      lastError: dbOk ? null : 'Database connection not ready.',
      officialDocsUrl: 'https://www.mongodb.com/docs/',
    },
    {
      id: 'ai_vision',
      provider: 'Self-hosted FastAPI + Ultralytics YOLO',
      feature: 'Multi-model civic issue object detection & severity triage',
      enabled: true,
      configured: Boolean(env.AI_SERVICE_URL),
      healthStatus: aiHealth,
      lastCheckedAt: checkedAt,
      lastError: lastErrors.get('ai_vision') || null,
      officialDocsUrl: 'https://docs.ultralytics.com/',
      notes: aiNotes,
    },
    {
      id: 'ai_compare',
      provider: 'Self-hosted OpenCV + NumPy',
      feature: 'Before/after repair visual difference comparison (visual-diff-v1)',
      enabled: true,
      configured: Boolean(env.AI_SERVICE_URL),
      healthStatus: aiHealth === 'unavailable' ? 'unavailable' : 'ok',
      lastCheckedAt: checkedAt,
      lastError: null,
      officialDocsUrl: 'https://docs.opencv.org/',
      notes: 'Supporting evidence only; never auto-resolves complaints.',
    },
    {
      id: 'chat_llm',
      provider: chatProvider ? `${chatProvider.kind} (${chatProvider.model})` : 'Built-in factual civic guide (no external LLM configured)',
      feature: 'CivicTrack Assistant conversational AI with controlled DB tool calling',
      enabled: true,
      configured: Boolean(chatProvider),
      healthStatus: chatProvider ? (lastErrors.has('chat_llm') ? 'degraded' : 'ok') : 'not_configured',
      lastCheckedAt: checkedAt,
      lastError: lastErrors.get('chat_llm') || null,
      officialDocsUrl: chatProvider?.kind === 'openai' ? 'https://platform.openai.com/docs/overview' : 'https://ai.google.dev/gemini-api/docs',
      notes: chatProvider ? 'Tool-calling enabled with strict ownership scoping.' : 'Set GEMINI_API_KEY, OPENAI_API_KEY, or CHAT_PROVIDER_* in backend/.env.',
    },
    {
      id: 'maps_tiles',
      provider: 'OpenStreetMap / Leaflet',
      feature: 'Interactive complaint & hotspot maps',
      enabled: true,
      configured: true,
      healthStatus: 'ok',
      lastCheckedAt: checkedAt,
      lastError: null,
      officialDocsUrl: 'https://operations.osmfoundation.org/policies/tiles/',
      notes: 'Requires © OpenStreetMap contributors attribution.',
    },
    {
      id: 'geocoding',
      provider: 'OpenStreetMap Nominatim (proxied)',
      feature: 'Server-side reverse geocoding with 1 req/s rate limit & TTL cache',
      enabled: true,
      configured: Boolean(env.NOMINATIM_URL),
      healthStatus: 'ok',
      lastCheckedAt: checkedAt,
      lastError: null,
      officialDocsUrl: 'https://operations.osmfoundation.org/policies/nominatim/',
      notes: 'Falls back to raw GPS coordinates if rate-limited or offline.',
    },
    {
      id: 'email_smtp',
      provider: 'SMTP / Nodemailer',
      feature: 'Email OTP verification & resolution notifications',
      enabled: true,
      configured: emailConfigured(),
      healthStatus: emailConfigured() ? 'ok' : 'not_configured',
      lastCheckedAt: checkedAt,
      lastError: lastErrors.get('email_smtp') || null,
      officialDocsUrl: 'https://nodemailer.com/',
    },
    {
      id: 'sms_twilio',
      provider: 'Twilio Programmable Messaging',
      feature: 'Optional SMS OTP & consented resolution alerts',
      enabled: true,
      configured: smsConfigured(),
      healthStatus: smsConfigured() ? 'ok' : 'not_configured',
      lastCheckedAt: checkedAt,
      lastError: lastErrors.get('sms_twilio') || null,
      officialDocsUrl: 'https://www.twilio.com/docs/messaging',
      notes: 'Optional; India domestic traffic requires TRAI DLT compliance review.',
    },
    {
      id: 'image_storage',
      provider: cloudinaryOk ? 'Cloudinary' : 'Local disk storage (uploads/)',
      feature: 'Complaint, repair, and feedback image storage',
      enabled: true,
      configured: true,
      healthStatus: 'ok',
      lastCheckedAt: checkedAt,
      lastError: null,
      officialDocsUrl: 'https://cloudinary.com/documentation',
      notes: cloudinaryOk ? 'Cloud-hosted CDN delivery active.' : 'Set CLOUDINARY_* in backend/.env for persistent cloud storage.',
    },
    {
      id: 'google_oauth',
      provider: 'Google Identity Services',
      feature: 'Verified Google Sign-In & account linking',
      enabled: Boolean(env.GOOGLE_CLIENT_ID),
      configured: Boolean(env.GOOGLE_CLIENT_ID),
      healthStatus: env.GOOGLE_CLIENT_ID ? 'ok' : 'not_configured',
      lastCheckedAt: checkedAt,
      lastError: null,
      officialDocsUrl: 'https://developers.google.com/identity',
    },
  ];
}

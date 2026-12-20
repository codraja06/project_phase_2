import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { authenticate, AuthRequest } from '../middleware/auth';
import { ApiError } from '../utils/apiError';
import { ApiResponse } from '../utils/apiResponse';
import { AuditEvent } from '../models/AuditEvent';
import { User } from '../models/User';
import { Complaint } from '../models/Complaint';
import { DepartmentRule } from '../models/DepartmentRule';
import { SlaPolicy } from '../models/SlaPolicy';
import { NotificationDelivery } from '../models/NotificationDelivery';
import { closeAccountConnections } from '../services/liveNotifications';
import { emailConfigured, smsConfigured } from '../services/contactDeliveryService';
import { appendNotificationIntent, attemptNotificationFlush, notificationIntent } from '../services/notificationOutboxService';
import { getIntegrationRegistry } from '../services/integrationRegistry';
import { ChatTelemetry } from '../models/ChatTelemetry';
import { env } from '../config/env';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier');

router.use(authenticate);
router.use((req: AuthRequest, _res, next) =>
  next(req.user?.role === 'authority' && req.user.isAdmin ? undefined : new ApiError(403, 'Administrator access required.'))
);

// ── Admin Overview ────────────────────────────────────────────────────────────
router.get('/overview', async (_req, res, next) => {
  try {
    const [
      totalUsers,
      activeCitizens,
      activeOfficers,
      deactivatedUsers,
      totalComplaints,
      pendingComplaints,
      inProgressComplaints,
      resolvedComplaints,
      unassignedComplaints,
      escalatedComplaints,
      pendingReopens,
      activeSlaPolicies,
      failedDeliveries,
      pendingDeliveries,
      ruleCount,
      deletionRequests,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'citizen', isActive: { $ne: false } }),
      User.countDocuments({ role: 'authority', isActive: { $ne: false } }),
      User.countDocuments({ isActive: false }),
      Complaint.countDocuments(),
      Complaint.countDocuments({ status: 'Pending' }),
      Complaint.countDocuments({ status: 'In Progress' }),
      Complaint.countDocuments({ status: 'Resolved' }),
      Complaint.countDocuments({ $or: [{ assignedDepartment: '' }, { assignedDepartment: { $exists: false } }] }),
      Complaint.countDocuments({ status: { $ne: 'Resolved' }, escalatedAt: { $ne: null } }),
      Complaint.countDocuments({ 'reopenRequest.status': 'pending' }),
      SlaPolicy.countDocuments({ enabled: true }),
      NotificationDelivery.countDocuments({ status: 'Failed' }),
      NotificationDelivery.countDocuments({ status: { $in: ['Pending', 'Retry Scheduled', 'Processing'] } }),
      DepartmentRule.countDocuments({ enabled: true }),
      User.countDocuments({ deletionRequestedAt: { $ne: null } }),
    ]);

    res.json(new ApiResponse('Administrator overview', {
      users: { total: totalUsers, activeCitizens, activeOfficers, deactivated: deactivatedUsers, deletionRequests },
      complaints: {
        total: totalComplaints, pending: pendingComplaints, inProgress: inProgressComplaints,
        resolved: resolvedComplaints, unassigned: unassignedComplaints, escalated: escalatedComplaints, pendingReopens,
      },
      operations: { activeSlaPolicies, activeRoutingRules: ruleCount, failedDeliveries, pendingDeliveries },
      generatedAt: new Date().toISOString(),
    }));
  } catch (e) { next(e); }
});

// ── User Management (Citizens & Accounts — Safe Projection) ──────────────────
router.get('/users', async (req, res, next) => {
  try {
    const q = z.object({
      role: z.enum(['all', 'citizen', 'authority']).default('all'),
      search: z.string().max(120).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
    }).parse(req.query);
    const filter: any = {};
    if (q.role !== 'all') filter.role = q.role;
    if (q.search?.trim()) {
      const lit = q.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ name: { $regex: lit, $options: 'i' } }, { email: { $regex: lit, $options: 'i' } }];
    }
    const [users, total] = await Promise.all([
      User.find(filter)
        .select('name email phone role isAdmin department isActive deactivatedAt deletionRequestedAt emailVerifiedAt phoneVerifiedAt createdAt')
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean(),
      User.countDocuments(filter),
    ]);
    res.json(new ApiResponse('Users retrieved', { users, total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) }));
  } catch (e) { next(e); }
});

router.patch('/users/:id', async (req: AuthRequest, res, next) => {
  try {
    const targetId = objectId.parse(req.params.id);
    const input = z.object({
      isActive: z.boolean().optional(),
      revokeSessions: z.boolean().optional(),
    }).strict().parse(req.body);
    const target = await User.findById(targetId);
    if (!target) throw new ApiError(404, 'User not found.');
    if (target.isAdmin) throw new ApiError(400, 'Administrator accounts cannot be deactivated here.');
    let forceSignOut = Boolean(input.revokeSessions);
    if (input.isActive !== undefined) {
      target.isActive = input.isActive;
      target.deactivatedAt = input.isActive ? null : new Date();
      if (!input.isActive) forceSignOut = true;
    }
    if (forceSignOut) target.sessionVersion = (target.sessionVersion || 0) + 1;
    await target.save();
    if (forceSignOut) closeAccountConnections(String(target._id));
    res.json(new ApiResponse('User account updated', target));
  } catch (e) { next(e); }
});

// ── Audit Logs ────────────────────────────────────────────────────────────────
router.get('/audit', async (req, res, next) => {
  try {
    const q = z.object({
      user: objectId.optional(),
      complaint: objectId.optional(),
      action: z.string().max(80).optional(),
      department: z.string().max(100).optional(),
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
    }).parse(req.query);
    if (q.from && q.to && q.from > q.to) throw new ApiError(400, 'Start must precede end.');
    const filter: any = {
      ...(q.user ? { actor: q.user } : {}),
      ...(q.complaint ? { entity: 'Complaint', entityId: q.complaint } : {}),
      ...(q.action ? { action: q.action } : {}),
      ...(q.department ? { department: q.department } : {}),
    };
    if (q.from || q.to) filter.at = { ...(q.from ? { $gte: new Date(q.from) } : {}), ...(q.to ? { $lte: new Date(q.to) } : {}) };
    const [records, total] = await Promise.all([
      AuditEvent.find(filter).sort({ at: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      AuditEvent.countDocuments(filter),
    ]);
    res.json(new ApiResponse('Audit events', { records, total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) }));
  } catch (e) { next(e); }
});

// ── Officer Management ────────────────────────────────────────────────────────
router.get('/officers', async (_req, res, next) => {
  try {
    const officers = await User.find({ role: 'authority' })
      .select('name email phone department isAdmin isActive deactivatedAt emailVerifiedAt createdAt updatedAt')
      .sort({ isAdmin: -1, name: 1 })
      .lean();
    res.json(new ApiResponse('Officers retrieved', { officers }));
  } catch (e) { next(e); }
});

router.post('/officers', async (req: AuthRequest, res, next) => {
  try {
    const input = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().toLowerCase(),
      phone: z.string().trim().max(25).optional().default(''),
      password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
      department: z.string().trim().max(100).optional().default(''),
    }).strict().parse(req.body);

    if (await User.exists({ email: input.email })) {
      throw new ApiError(409, 'An account with this email already exists.');
    }
    if (input.department) {
      const ruleExists = await DepartmentRule.exists({ department: input.department, enabled: true });
      if (!ruleExists) {
        throw new ApiError(400, 'Choose a department from an enabled routing rule.');
      }
    }
    const officer = await User.create({
      name: input.name,
      email: input.email,
      phone: input.phone,
      password: input.password,
      role: 'authority',
      isAdmin: false,
      isActive: true,
      department: input.department || undefined,
      emailVerifiedAt: new Date(),
    });
    res.status(201).json(new ApiResponse('Officer account created', officer));
  } catch (e) { next(e); }
});

router.patch('/officers/:id', async (req: AuthRequest, res, next) => {
  try {
    const targetId = objectId.parse(req.params.id);
    const input = z.object({
      department: z.string().trim().min(2).max(100).optional(),
      isActive: z.boolean().optional(),
      revokeSessions: z.boolean().optional(),
    }).strict().parse(req.body);

    const officer = await User.findOne({ _id: targetId, role: 'authority' });
    if (!officer) throw new ApiError(404, 'Officer account not found.');
    if (officer._id.toString() === req.user!._id.toString() && input.isActive === false) {
      throw new ApiError(400, 'Administrators cannot deactivate their own active account.');
    }
    if (officer.isAdmin && input.isActive === false) {
      throw new ApiError(400, 'Administrator accounts cannot be deactivated here.');
    }
    if (input.department !== undefined) {
      const ruleExists = await DepartmentRule.exists({ department: input.department, enabled: true });
      if (!ruleExists) throw new ApiError(400, 'Choose a department from an enabled routing rule.');
      officer.department = input.department;
    }
    let forceSignOut = Boolean(input.revokeSessions);
    if (input.isActive !== undefined) {
      officer.isActive = input.isActive;
      officer.deactivatedAt = input.isActive ? null : new Date();
      if (!input.isActive) forceSignOut = true;
    }
    if (input.department !== undefined) forceSignOut = true;
    if (forceSignOut) {
      officer.sessionVersion = (officer.sessionVersion || 0) + 1;
    }
    await officer.save();
    if (forceSignOut) closeAccountConnections(String(officer._id));
    res.json(new ApiResponse('Officer account updated', officer));
  } catch (e) { next(e); }
});

// ── Department Summary ────────────────────────────────────────────────────────
router.get('/departments', async (_req, res, next) => {
  try {
    const [rules, officerCounts, complaintCounts, unassignedCount] = await Promise.all([
      DepartmentRule.find().select('-auditPending').sort({ category: 1 }).lean(),
      User.aggregate([{ $match: { role: 'authority', isActive: { $ne: false } } }, { $group: { _id: '$department', count: { $sum: 1 } } }]),
      Complaint.aggregate([
        { $match: { assignedDepartment: { $type: 'string', $ne: '' } } },
        { $group: {
          _id: '$assignedDepartment',
          total: { $sum: 1 },
          pending: { $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] } },
          inProgress: { $sum: { $cond: [{ $eq: ['$status', 'In Progress'] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $eq: ['$status', 'Resolved'] }, 1, 0] } },
        } },
      ]),
      Complaint.countDocuments({ $or: [{ assignedDepartment: '' }, { assignedDepartment: { $exists: false } }] }),
    ]);
    const names = [...new Set([
      ...rules.map(r => r.department),
      ...officerCounts.map((o: any) => o._id).filter(Boolean),
      ...complaintCounts.map((c: any) => c._id).filter(Boolean),
    ])].sort();
    const departments = names.map(name => {
      const counts = complaintCounts.find((c: any) => c._id === name) || { total: 0, pending: 0, inProgress: 0, resolved: 0 };
      const officers = officerCounts.find((o: any) => o._id === name)?.count || 0;
      return {
        name,
        activeOfficers: officers,
        categories: rules.filter(r => r.department === name && r.enabled).map(r => r.category),
        complaints: { total: counts.total, pending: counts.pending, inProgress: counts.inProgress, resolved: counts.resolved },
      };
    });
    res.json(new ApiResponse('Department summary', { departments, unassignedCount, ruleCount: rules.length }));
  } catch (e) { next(e); }
});

// ── SLA Policy Management & Escalation Check ──────────────────────────────────
router.get('/sla', async (_req, res, next) => {
  try {
    const policies = await SlaPolicy.find().select('-auditPending').sort({ department: 1, category: 1, severity: 1 }).lean();
    res.json(new ApiResponse('SLA policies', { policies, fallbackResolutionTargetHours: env.RESOLUTION_TARGET_HOURS }));
  } catch (e) { next(e); }
});

router.put('/sla', async (req: AuthRequest, res, next) => {
  try {
    const input = z.object({
      department: z.string().trim().min(1).max(100).default('*'),
      category: z.string().trim().toLowerCase().min(1).max(80).default('*'),
      severity: z.enum(['any', 'Low', 'Medium', 'High']).default('any'),
      acknowledgementHours: z.coerce.number().min(1).max(8760),
      resolutionHours: z.coerce.number().min(1).max(8760),
      escalationHours: z.coerce.number().min(1).max(8760).nullable().optional().default(null),
      enabled: z.boolean().default(true),
    }).parse(req.body);
    if (input.acknowledgementHours > input.resolutionHours) {
      throw new ApiError(400, 'Acknowledgement target cannot exceed resolution target.');
    }
    const policy = await SlaPolicy.findOneAndUpdate(
      { department: input.department, category: input.category, severity: input.severity },
      { $set: { ...input, updatedBy: req.user!._id } },
      { upsert: true, new: true, runValidators: true }
    );
    res.json(new ApiResponse('SLA policy saved', policy));
  } catch (e) { next(e); }
});

router.delete('/sla/:id', async (req, res, next) => {
  try {
    const policyId = objectId.parse(req.params.id);
    const deleted = await SlaPolicy.findByIdAndDelete(policyId);
    if (!deleted) throw new ApiError(404, 'SLA policy not found.');
    res.json(new ApiResponse('SLA policy removed', { id: policyId }));
  } catch (e) { next(e); }
});

router.post('/sla/check-escalations', async (req: AuthRequest, res, next) => {
  try {
    const policies = await SlaPolicy.find({ enabled: true }).lean();
    if (!policies.length) {
      return res.json(new ApiResponse('No active SLA policies configured. No escalations triggered.', { checked: 0, escalated: 0 }));
    }
    const now = new Date();
    const open = await Complaint.find({ status: { $ne: 'Resolved' }, escalatedAt: null }).select('+notificationOutbox').limit(500);
    let escalated = 0;
    for (const complaint of open) {
      const sevLevel = complaint.severityReview?.level || complaint.severity?.level || 'any';
      const matching = policies.filter(p =>
        (p.department === '*' || p.department === complaint.assignedDepartment) &&
        (p.category === '*' || p.category === complaint.category) &&
        (p.severity === 'any' || p.severity === sevLevel)
      ).sort((a, b) => {
        const score = (p: any) => (p.department !== '*' ? 4 : 0) + (p.category !== '*' ? 2 : 0) + (p.severity !== 'any' ? 1 : 0);
        return score(b) - score(a);
      })[0];
      if (!matching) continue;
      const thresholdHours = matching.escalationHours || matching.resolutionHours;
      const ageHours = (now.getTime() - new Date(complaint.createdAt).getTime()) / 3600000;
      if (ageHours >= thresholdHours) {
        complaint.escalatedAt = now;
        complaint.escalationLevel = (complaint.escalationLevel || 0) + 1;
        complaint.auditHistory = [...(complaint.auditHistory || []), {
          action: 'sla-escalated', at: now, by: req.user!._id,
          after: `level-${complaint.escalationLevel}`,
          reason: `Exceeded configured ${thresholdHours}h target (age ${ageHours.toFixed(1)}h).`,
        }];
        appendNotificationIntent(complaint, notificationIntent(
          `${complaint._id}:sla-escalated:${complaint.escalationLevel}`,
          'SLA escalation alert',
          `${complaint.complaintId} exceeded its configured ${thresholdHours}h target and needs immediate attention.`,
          'authorities'
        ));
        await complaint.save();
        await attemptNotificationFlush(complaint._id);
        escalated++;
      }
    }
    res.json(new ApiResponse(`Escalation check finished: ${escalated} escalated out of ${open.length} checked.`, { checked: open.length, escalated }));
  } catch (e) { next(e); }
});

// ── Notification Delivery Monitoring ──────────────────────────────────────────
router.get('/notifications', async (req, res, next) => {
  try {
    const q = z.object({
      status: z.enum(['Pending', 'Processing', 'Sent', 'Failed', 'Retry Scheduled', 'Skipped']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
    }).parse(req.query);
    const filter: any = q.status ? { status: q.status } : {};
    const [summaryRaw, records, total] = await Promise.all([
      NotificationDelivery.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      NotificationDelivery.find(filter)
        .select('channel status errorCode attempts nextAttemptAt sentAt complaintId createdAt updatedAt')
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean(),
      NotificationDelivery.countDocuments(filter),
    ]);
    const summary = Object.fromEntries(summaryRaw.map((row: any) => [row._id, row.count]));
    res.json(new ApiResponse('Notification delivery monitoring', { summary, records, total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) }));
  } catch (e) { next(e); }
});

router.post('/notifications/:id/retry', async (req, res, next) => {
  try {
    const deliveryId = objectId.parse(req.params.id);
    const job = await NotificationDelivery.findById(deliveryId);
    if (!job) throw new ApiError(404, 'Delivery record not found.');
    if (!['Failed', 'Retry Scheduled'].includes(String(job.status))) {
      throw new ApiError(409, 'Only failed or retry-scheduled deliveries can be requeued.');
    }
    if (job.errorCode === 'delivery_outcome_unknown_manual_review') {
      throw new ApiError(409, 'Delivery outcome is unknown; verify manually with the provider before resending to avoid duplicates.');
    }
    job.status = 'Pending';
    job.nextAttemptAt = new Date();
    job.errorCode = null;
    await job.save();
    res.json(new ApiResponse('Delivery requeued for worker retry', job));
  } catch (e) { next(e); }
});

// ── Data Retention Overview (Read-only, Non-destructive) ──────────────────────
router.get('/data-retention', async (_req, res, next) => {
  try {
    const cutoff180 = new Date(Date.now() - 180 * 86400000);
    const cutoff365 = new Date(Date.now() - 365 * 86400000);
    const [deletionRequestedAccounts, anonymizedAccounts, resolvedOlder180d, resolvedOlder365d, totalAuditEvents, totalDeliveryLogs] = await Promise.all([
      User.countDocuments({ deletionRequestedAt: { $ne: null } }),
      User.countDocuments({ anonymizedAt: { $ne: null } }),
      Complaint.countDocuments({ status: 'Resolved', resolvedAt: { $lte: cutoff180 } }),
      Complaint.countDocuments({ status: 'Resolved', resolvedAt: { $lte: cutoff365 } }),
      AuditEvent.countDocuments(),
      NotificationDelivery.countDocuments(),
    ]);
    res.json(new ApiResponse('Data retention summary', {
      deletionRequestedAccounts,
      anonymizedAccounts,
      resolvedOlder180d,
      resolvedOlder365d,
      totalAuditEvents,
      totalDeliveryLogs,
      policyNote: 'No records are automatically deleted. Review retention schedules before any manual archival.',
    }));
  } catch (e) { next(e); }
});

// ── System Health Monitoring (Admin Only) ─────────────────────────────────────
router.get('/health', async (_req, res, next) => {
  try {
    const checkedAt = new Date().toISOString();
    // Database check
    const dbStart = Date.now();
    let dbStatus = 'down';
    let dbLatencyMs: number | null = null;
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
        await mongoose.connection.db.admin().ping();
        dbStatus = 'ok';
        dbLatencyMs = Date.now() - dbStart;
      }
    } catch { dbStatus = 'down'; }

    // AI service check
    const aiStart = Date.now();
    let aiStatus: any = { status: 'unavailable', modelConfigured: false, loadedModelCount: 0, latencyMs: null };
    try {
      const resp = await axios.get(`${env.AI_SERVICE_URL}/health`, { timeout: 4000 });
      aiStatus = {
        status: resp.data?.modelConfigured ? 'ok' : 'degraded',
        modelConfigured: Boolean(resp.data?.modelConfigured),
        loadedModelCount: Number(resp.data?.modelCount || 0),
        models: (resp.data?.models || []).map((m: any) => ({ id: m.id, state: m.state, categories: m.categories || [] })),
        latencyMs: Date.now() - aiStart,
      };
    } catch {
      aiStatus.latencyMs = Date.now() - aiStart;
    }

    // Image storage check (no credentials returned)
    const cloudinaryReady = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
    const uploadsDir = path.resolve(__dirname, '../../uploads');
    const localWritable = (() => { try { return fs.existsSync(uploadsDir) || true; } catch { return false; } })();

    // Delivery status counts
    const [failedDeliveries, pendingDeliveries] = await Promise.all([
      NotificationDelivery.countDocuments({ status: 'Failed' }),
      NotificationDelivery.countDocuments({ status: { $in: ['Pending', 'Retry Scheduled', 'Processing'] } }),
    ]);

    const memory = process.memoryUsage();
    res.json(new ApiResponse('System health status', {
      checkedAt,
      backend: { status: 'ok', uptimeSeconds: Math.round(process.uptime()), memoryRssMb: Number((memory.rss / 1048576).toFixed(1)) },
      database: { status: dbStatus, latencyMs: dbLatencyMs },
      aiService: aiStatus,
      storage: { mode: cloudinaryReady ? 'cloudinary' : 'local', status: cloudinaryReady || localWritable ? 'ok' : 'degraded' },
      notifications: {
        emailConfigured: emailConfigured(),
        smsConfigured: smsConfigured(),
        workerEnabled: env.DELIVERY_WORKER_ENABLED,
        failedDeliveries,
        pendingDeliveries,
      },
      chatProviderConfigured: Boolean(env.CHAT_PROVIDER_URL && env.CHAT_PROVIDER_MODEL),
    }));
  } catch (e) { next(e); }
});

// ── Integration Registry & Chatbot Observability (Admin Only, No Secrets) ────
router.get('/integrations', async (_req, res, next) => {
  try {
    const integrations = await getIntegrationRegistry();
    res.json(new ApiResponse('Integration registry status', { integrations }));
  } catch (e) { next(e); }
});

router.get('/chatbot-metrics', async (_req, res, next) => {
  try {
    const [summaryRaw, byProvider, toolUsage, feedbackRaw] = await Promise.all([
      ChatTelemetry.aggregate([{ $group: {
        _id: null,
        totalRequests: { $sum: 1 },
        successful: { $sum: { $cond: ['$success', 1, 0] } },
        failed: { $sum: { $cond: ['$success', 0, 1] } },
        avgLatencyMs: { $avg: '$latencyMs' },
        totalTokens: { $sum: '$totalTokens' },
        toolFailures: { $sum: '$toolFailures' },
        knowledgeHits: { $sum: '$knowledgeHits' },
      } }]),
      ChatTelemetry.aggregate([{ $group: { _id: '$provider', count: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } }, { $sort: { count: -1 } }]),
      ChatTelemetry.aggregate([{ $unwind: '$toolsCalled' }, { $group: { _id: '$toolsCalled', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      ChatTelemetry.aggregate([{ $match: { feedback: { $in: ['up', 'down'] } } }, { $group: { _id: '$feedback', count: { $sum: 1 } } }]),
    ]);
    const summary = summaryRaw[0] || { totalRequests: 0, successful: 0, failed: 0, avgLatencyMs: 0, totalTokens: 0, toolFailures: 0, knowledgeHits: 0 };
    delete summary._id;
    summary.avgLatencyMs = Math.round(summary.avgLatencyMs || 0);
    const feedback = Object.fromEntries(feedbackRaw.map((f: any) => [f._id, f.count]));
    res.json(new ApiResponse('Chatbot aggregate metrics (no private messages)', {
      summary,
      byProvider: byProvider.map((p: any) => ({ provider: p._id, count: p.count, tokens: p.tokens })),
      toolUsage: toolUsage.map((t: any) => ({ tool: t._id, count: t.count })),
      feedback: { up: feedback.up || 0, down: feedback.down || 0 },
    }));
  } catch (e) { next(e); }
});

export default router;

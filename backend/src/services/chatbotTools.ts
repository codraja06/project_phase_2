import mongoose from 'mongoose';
import { Complaint } from '../models/Complaint';
import { DepartmentRule } from '../models/DepartmentRule';
import { Notification } from '../models/Notification';
import { retrieveKnowledge } from './civicKnowledgeBase';
import { withPriority } from './triageService';

/** Safe, controlled tool definitions exposed to OpenAI-compatible LLMs. No arbitrary DB queries allowed. */
export const CHATBOT_TOOL_DECLARATIONS = [
  {
    type: 'function',
    function: {
      name: 'get_my_complaints',
      description: 'List the authenticated citizen’s own civic complaints (read-only). Optionally filter by status.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['Pending', 'In Progress', 'Resolved'] },
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_complaint_status',
      description: 'Check the real status of a specific complaint owned by the authenticated citizen using its CIV reference ID.',
      parameters: {
        type: 'object',
        properties: {
          complaintId: { type: 'string', description: 'Reference such as CIV-123456' },
        },
        required: ['complaintId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_complaint_details',
      description: 'Fetch full citizen-safe details of a complaint owned by the authenticated citizen (excludes internal officer notes).',
      parameters: {
        type: 'object',
        properties: {
          complaintId: { type: 'string', description: 'Reference such as CIV-123456' },
        },
        required: ['complaintId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_complaint_timeline',
      description: 'Fetch recorded status timeline, department assignment date, work start, and resolution/reopening history for the citizen’s own complaint.',
      parameters: {
        type: 'object',
        properties: {
          complaintId: { type: 'string', description: 'Reference such as CIV-123456' },
        },
        required: ['complaintId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_my_notifications',
      description: 'Retrieve the authenticated citizen’s latest in-app notifications.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: 10 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_department_information',
      description: 'Look up configured category-to-department routing rules stored in the database. Does not invent official contact numbers.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Optional issue category e.g. pothole, garbage, drainage, water_leakage, broken_streetlight, broken_tree' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_reporting_guidance',
      description: 'Retrieve verified CivicTrack documentation about reporting steps, photo tips, statuses, feedback, reopening, privacy, or duplicates.',
      parameters: {
        type: 'object',
        properties: {
          topic: { type: 'string', description: 'Topic or user question' },
        },
        required: ['topic'],
      },
    },
  },
];

const parseComplaintFilter = (ref: string) => {
  const cleaned = String(ref || '').trim();
  if (/^[a-f\d]{24}$/i.test(cleaned)) return { _id: new mongoose.Types.ObjectId(cleaned) };
  if (/^(?:CIV|CT)-\d{4,10}$/i.test(cleaned)) return { complaintId: cleaned.toUpperCase() };
  return null;
};

/** Executes a single controlled backend tool strictly scoped to the authenticated citizen userId. */
export async function executeChatbotTool(
  name: string,
  args: Record<string, any>,
  userId: mongoose.Types.ObjectId
): Promise<Record<string, any>> {
  switch (name) {
    case 'get_my_complaints': {
      const limit = Math.min(10, Math.max(1, Number(args?.limit) || 5));
      const filter: any = { createdBy: userId };
      if (['Pending', 'In Progress', 'Resolved'].includes(args?.status)) filter.status = args.status;
      const docs = await Complaint.find(filter)
        .select('complaintId title category status assignedDepartment createdAt resolvedAt')
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      return {
        count: docs.length,
        complaints: docs.map(c => ({
          complaintId: c.complaintId,
          title: c.title,
          category: c.category,
          status: c.status,
          assignedDepartment: c.assignedDepartment || 'Awaiting assignment',
          submittedAt: c.createdAt,
          resolvedAt: c.resolvedAt || null,
        })),
      };
    }

    case 'get_complaint_status': {
      const refFilter = parseComplaintFilter(args?.complaintId);
      if (!refFilter) return { found: false, message: 'Provide a valid complaint reference like CIV-123456.' };
      const doc = await Complaint.findOne({ ...refFilter, createdBy: userId })
        .select('complaintId title category status assignedDepartment assignedAt workStartedAt resolvedAt reopenRequest')
        .lean();
      if (!doc) return { found: false, message: 'No complaint matching that reference was found in your account.' };
      return {
        found: true,
        complaintId: doc.complaintId,
        title: doc.title,
        category: doc.category,
        status: doc.status,
        assignedDepartment: doc.assignedDepartment || 'Awaiting assignment',
        reopenRequestStatus: doc.reopenRequest?.status || null,
        resolvedAt: doc.resolvedAt || null,
      };
    }

    case 'get_complaint_details': {
      const refFilter = parseComplaintFilter(args?.complaintId);
      if (!refFilter) return { found: false, message: 'Provide a valid complaint reference like CIV-123456.' };
      const doc = await Complaint.findOne({ ...refFilter, createdBy: userId })
        .select('-internalNotes -notificationOutbox -notificationOutboxPending -auditPending -imageFingerprint')
        .lean();
      if (!doc) return { found: false, message: 'No complaint matching that reference was found in your account.' };
      const enriched = withPriority(doc);
      return {
        found: true,
        complaintId: enriched.complaintId,
        title: enriched.title,
        category: enriched.category,
        description: enriched.description,
        address: enriched.address,
        status: enriched.status,
        verified: Boolean(enriched.verified),
        assignedDepartment: enriched.assignedDepartment || 'Awaiting assignment',
        priority: enriched.priority,
        severity: enriched.severityReview?.level || enriched.severity?.level || enriched.severity?.state || 'unavailable',
        completionReview: enriched.completionReview || null,
        feedback: enriched.feedback ? { rating: enriched.feedback.rating, issueFixed: enriched.feedback.issueFixed } : null,
        submittedAt: enriched.createdAt,
        resolvedAt: enriched.resolvedAt || null,
      };
    }

    case 'get_complaint_timeline': {
      const refFilter = parseComplaintFilter(args?.complaintId);
      if (!refFilter) return { found: false, message: 'Provide a valid complaint reference like CIV-123456.' };
      const doc = await Complaint.findOne({ ...refFilter, createdBy: userId })
        .select('complaintId status statusHistory assignedDepartment assignedAt workStartedAt completionSubmittedAt completionReview resolvedAt resolutionHistory')
        .lean();
      if (!doc) return { found: false, message: 'No complaint matching that reference was found in your account.' };
      return {
        found: true,
        complaintId: doc.complaintId,
        currentStatus: doc.status,
        assignedDepartment: doc.assignedDepartment || 'Awaiting assignment',
        assignedAt: doc.assignedAt || null,
        workStartedAt: doc.workStartedAt || null,
        completionSubmittedAt: doc.completionSubmittedAt || null,
        completionReview: doc.completionReview || null,
        resolvedAt: doc.resolvedAt || null,
        statusHistory: (doc.statusHistory || []).map(h => ({ status: h.status, at: h.at })),
        resolutionHistoryCount: (doc.resolutionHistory || []).length,
      };
    }

    case 'get_my_notifications': {
      const limit = Math.min(10, Math.max(1, Number(args?.limit) || 5));
      const notes = await Notification.find({ recipient: userId })
        .select('title message readAt createdAt')
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      return {
        count: notes.length,
        notifications: notes.map(n => ({ title: n.title, message: n.message, read: Boolean(n.readAt), at: n.createdAt })),
      };
    }

    case 'get_department_information': {
      const category = typeof args?.category === 'string' ? args.category.trim().toLowerCase().replace(/\s+/g, '_') : '';
      const filter: any = { enabled: true };
      if (category) filter.category = { $regex: category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      const rules = await DepartmentRule.find(filter)
        .select('category department municipality verificationStatus')
        .sort({ category: 1 })
        .lean();
      return {
        note: 'These are database-configured routing rules. Official municipal contact numbers are not stored here.',
        rules: rules.map(r => ({
          category: r.category,
          department: r.department,
          municipality: r.municipality || 'Local configuration',
          verificationStatus: r.verificationStatus || 'proposed',
        })),
      };
    }

    case 'get_reporting_guidance': {
      const articles = retrieveKnowledge(String(args?.topic || ''), 3);
      return {
        articles: articles.map(a => ({ title: a.title, content: a.content, source: a.source, lastVerified: a.lastVerified })),
      };
    }

    default:
      return { error: 'Unsupported tool.' };
  }
}

import { authorityScope } from '../services/authorityScope';
import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middleware/auth';
import { Complaint } from '../models/Complaint';
import { ApiError } from '../utils/apiError';
import { ApiResponse } from '../utils/apiResponse';
import { createComplaintSchema } from '../validators/complaintValidator';
import { calculatePriority, readEvidence, unavailableSeverity, withPriority } from '../services/triageService';
import { DepartmentRule } from '../models/DepartmentRule';
import { appendNotificationIntent, attemptNotificationFlush, notificationIntent } from '../services/notificationOutboxService';
import { uploadToCloudinary } from '../services/cloudinaryService';
import { z } from 'zod';

export const createComplaint = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new ApiError(401, 'Unauthorized');
    }

    const validated = createComplaintSchema.parse(req.body);
    const clientSubmissionId = typeof req.body?.clientSubmissionId === 'string' && req.body.clientSubmissionId.trim().length >= 8
      ? req.body.clientSubmissionId.trim().slice(0, 120)
      : undefined;
    if (clientSubmissionId) {
      const existing = await Complaint.findOne({ createdBy: req.user._id, clientSubmissionId });
      if (existing) {
        return res.status(200).json(new ApiResponse('Complaint already submitted', withPriority(existing)));
      }
    }
    const { analysisToken, uploadToken, priority: _clientPriority, ...input } = validated;
    let severity = unavailableSeverity();
    let generatedDescription = '';
    const upload = uploadToken ? readEvidence(uploadToken, 'upload', req.user._id.toString()) : null;
    if (upload && upload.imageUrl !== input.imageUrl) throw new ApiError(400, 'Uploaded image receipt does not match the report.');
    if (analysisToken) {
      if (!uploadToken) throw new ApiError(400, 'Upload the analyzed image before submitting.');
      const analysis = readEvidence(analysisToken, 'analysis', req.user._id.toString());
      if (analysis.imageHash !== upload.imageHash || upload.imageUrl !== input.imageUrl) {
        throw new ApiError(400, 'The uploaded image does not match the analyzed photo.');
      }
      severity = analysis.severity;
      generatedDescription = analysis.generatedDescription;
      // Persist actual service detections, never client-edited evidence.
      input.boundingBoxes = createComplaintSchema.shape.boundingBoxes.parse(analysis.detections);
      input.aiDetected = input.boundingBoxes.length > 0;
      input.aiClass = input.boundingBoxes[0]?.category || '';
      input.aiConfidence = input.boundingBoxes[0]?.confidence || 0;
    } else {
      // Manual observations are valid reports, but client fields are not AI evidence.
      input.aiDetected = false;
      input.aiClass = '';
      input.aiConfidence = 0;
      input.boundingBoxes = [];
    }

    // Manual category selection is explicit citizen input; uncertain or mismatched AI labels need human routing.
    const routingEligible = input.category !== 'other' && (!analysisToken || input.boundingBoxes.some(box => box.category === input.category && box.confidence >= .6));
    const rule = routingEligible ? await DepartmentRule.findOne({ category: input.category.toLowerCase(), enabled: true }).lean() : null;
    const complaint = new Complaint({
      ...input,
      severity,
      generatedDescription,
      imageFingerprint: upload?.imageFingerprint,
      ...calculatePriority({ severity, category: input.category, status: 'Pending' }),
      createdBy: req.user._id,
      status: 'Pending',
      ...(clientSubmissionId ? { clientSubmissionId } : {}),
      assignedDepartment: rule?.department || '',
      assignedDepartmentInfo: rule ? { municipality: rule.municipality || '', verificationStatus: rule.verificationStatus || 'proposed' } : null,
      assignedAt: rule ? new Date() : null,
      auditHistory: rule ? [{ action: 'department-assigned', at: new Date(), after: rule.department, reason: 'Configured category routing rule.' }] : [],
      statusHistory: [{ status: 'Pending', at: new Date(), by: req.user._id }],
    });

    await complaint.validate();
    appendNotificationIntent(complaint, notificationIntent(`${complaint._id}:received`, 'Complaint received',
      `${complaint.complaintId} was received and awaits authority review.`));
    if (rule) appendNotificationIntent(complaint, notificationIntent(`${complaint._id}:department:initial`,
      'Department assigned', `${rule.department} is assigned to ${complaint.complaintId}.${rule.verificationStatus !== 'verified' ? ' This uses a provisional local routing rule.' : ''}`));
    appendNotificationIntent(complaint, notificationIntent(`${complaint._id}:new`,
      complaint.priority === 'high' ? 'High-priority complaint received' : 'New complaint received',
      `${complaint.complaintId} needs review.`, 'authorities'));
    await complaint.save();
    await attemptNotificationFlush(complaint._id);

    res.status(201).json(new ApiResponse('Complaint created successfully', withPriority(complaint)));
  } catch (error) {
    next(error);
  }
};

export const getMyComplaints = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new ApiError(401, 'Unauthorized');
    }

    const { status, category, search } = req.query;
    const filter: any = { createdBy: req.user._id, ...(req.user.role === 'authority' ? authorityScope(req.user) : {}) };

    if (typeof status === 'string' && status !== 'All' && status !== 'all') {
      const s = status.toString().toLowerCase().replace('_', ' ');
      if (s === 'pending') filter.status = 'Pending';
      else if (s === 'in progress' || s === 'in_progress') filter.status = 'In Progress';
      else if (s === 'resolved') filter.status = 'Resolved';
      else filter.status = status;
    }
    if (typeof category === 'string' && category !== 'All' && category !== 'all') {
      filter.category = category;
    }
    if (search && typeof search === 'string') {
      const literalSearch = search.slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { title: { $regex: literalSearch, $options: 'i' } },
        { description: { $regex: literalSearch, $options: 'i' } },
        { complaintId: { $regex: literalSearch, $options: 'i' } },
      ];
    }

    const complaints = await Complaint.find(filter).select('-internalNotes').sort({ createdAt: -1 });

    const total = complaints.length;
    const pending = complaints.filter((c) => c.status === 'Pending').length;
    const inProgress = complaints.filter((c) => c.status === 'In Progress').length;
    const resolved = complaints.filter((c) => c.status === 'Resolved').length;

    res.status(200).json(
      new ApiResponse('My complaints retrieved', {
        complaints: complaints.map(c => withPriority(c)),
        stats: { total, pending, inProgress, resolved },
      })
    );
  } catch (error) {
    next(error);
  }
};

export const getComplaintById = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new ApiError(401, 'Unauthorized');
    }

    const { id } = req.params;
    const complaint = await Complaint.findOne({ _id: id, ...(req.user.role === 'authority' ? authorityScope(req.user) : {}) })
      .select(req.user.role === 'authority' ? '+internalNotes' : '-internalNotes')
      .populate('createdBy', 'name email phone');

    if (!complaint) {
      throw new ApiError(404, 'Complaint not found');
    }

    // Citizen can only view their own complaint unless role is authority or admin
    const creatorId = (complaint.createdBy as any)?._id
      ? (complaint.createdBy as any)._id.toString()
      : (complaint.createdBy as any)?.toString();
    if (req.user.role === 'citizen' && creatorId !== req.user._id.toString()) {
      throw new ApiError(403, 'Forbidden. You do not have permission to view this complaint.');
    }

    const original = complaint.duplicateOf ? await Complaint.findById(complaint.duplicateOf).select('complaintId').lean() : null;
    res.status(200).json(new ApiResponse('Complaint details retrieved', { ...withPriority(complaint), duplicateReference: original?.complaintId || null }));
  } catch (error) {
    next(error);
  }
};

export const submitFeedback = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) throw new ApiError(401, 'Unauthorized');
    const complaint = await Complaint.findById(req.params.id).select('+notificationOutbox');
    if (!complaint) throw new ApiError(404, 'Complaint not found');
    if (complaint.createdBy.toString() !== req.user._id.toString()) {
      throw new ApiError(403, 'You can only submit feedback for your own complaints.');
    }
    if (complaint.status !== 'Resolved') {
      throw new ApiError(400, 'Feedback can only be submitted after a complaint is marked Resolved.');
    }
    const parsed = z.object({
      rating: z.coerce.number().int().min(1).max(5),
      issueFixed: z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean()),
      comment: z.string().trim().max(1000).optional().default(''),
    }).parse(req.body);
    let evidenceImageUrl = complaint.feedback?.evidenceImageUrl || '';
    if (req.file) {
      evidenceImageUrl = await uploadToCloudinary(req.file.path);
    }
    const now = new Date();
    complaint.feedback = {
      rating: parsed.rating,
      issueFixed: parsed.issueFixed,
      comment: parsed.comment,
      evidenceImageUrl,
      submittedAt: now,
    };
    complaint.auditHistory = [...(complaint.auditHistory || []), {
      action: 'feedback-submitted',
      at: now,
      by: req.user._id,
      after: `${parsed.rating}/5 (${parsed.issueFixed ? 'fixed' : 'not-fixed'})`,
      reason: parsed.comment || 'Citizen feedback submitted.',
    }];
    appendNotificationIntent(complaint, notificationIntent(
      `${complaint._id}:feedback:${now.getTime()}`,
      parsed.issueFixed ? 'Citizen feedback received' : 'Citizen reports issue not fixed',
      `${complaint.complaintId} rated ${parsed.rating}/5${parsed.issueFixed ? '.' : ' and marked as not fixed.'}`,
      'authorities'
    ));
    await complaint.save();
    await attemptNotificationFlush(complaint._id);
    res.status(200).json(new ApiResponse('Feedback submitted successfully', withPriority(complaint)));
  } catch (error) {
    next(error);
  }
};

export const requestReopen = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) throw new ApiError(401, 'Unauthorized');
    const complaint = await Complaint.findById(req.params.id).select('+notificationOutbox');
    if (!complaint) throw new ApiError(404, 'Complaint not found');
    if (complaint.createdBy.toString() !== req.user._id.toString()) {
      throw new ApiError(403, 'You can only request reopening for your own complaints.');
    }
    if (complaint.status !== 'Resolved') {
      throw new ApiError(400, 'Only resolved complaints can be requested for reopening.');
    }
    if (complaint.reopenRequest?.status === 'pending') {
      throw new ApiError(409, 'A reopening request is already pending officer review.');
    }
    const { reason } = z.object({ reason: z.string().trim().min(10, 'Provide at least 10 characters explaining why this issue should be reopened.').max(1000) }).parse(req.body);
    const now = new Date();
    complaint.reopenRequest = {
      status: 'pending',
      reason,
      requestedAt: now,
      requestedBy: req.user._id,
      reviewedAt: null,
      reviewedBy: null,
      reviewNote: '',
    };
    complaint.auditHistory = [...(complaint.auditHistory || []), {
      action: 'reopen-requested',
      at: now,
      by: req.user._id,
      before: 'Resolved',
      after: 'reopen-pending',
      reason,
    }];
    appendNotificationIntent(complaint, notificationIntent(
      `${complaint._id}:reopen-request:${now.getTime()}`,
      'Reopening requested',
      `${complaint.complaintId} has a citizen reopening request awaiting officer review.`,
      'authorities'
    ));
    await complaint.save();
    await attemptNotificationFlush(complaint._id);
    res.status(200).json(new ApiResponse('Reopening request submitted for officer review', withPriority(complaint)));
  } catch (error) {
    next(error);
  }
};

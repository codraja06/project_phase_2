import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth';
import { Conversation } from '../models/Conversation';
import { ChatTelemetry } from '../models/ChatTelemetry';
import { ApiError } from '../utils/apiError';
import { ApiResponse } from '../utils/apiResponse';
import { runCivicAssistant } from '../services/civicAssistantService';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const messageInput = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: objectId.optional(),
  complaintId: z.string().regex(/^(?:(?:CIV|CT)-\d{4,10}|[a-f\d]{24})$/i).optional(),
});

export const getConversation = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const conversation = await Conversation.findOne({ userId: req.user!._id }).sort({ updatedAt: -1 }).lean();
    res.json(new ApiResponse('Your civic assistance history', conversation || { messages: [] }));
  } catch (error) { next(error); }
};

export const clearConversation = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await Conversation.deleteMany({ userId: req.user!._id });
    res.json(new ApiResponse('Conversation cleared', { cleared: true }));
  } catch (error) { next(error); }
};

export const submitChatFeedback = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const input = z.object({
      telemetryId: objectId,
      rating: z.enum(['up', 'down']),
    }).parse(req.body);
    await ChatTelemetry.updateOne({ _id: input.telemetryId }, { $set: { feedback: input.rating } });
    res.json(new ApiResponse('Feedback recorded', { recorded: true }));
  } catch (error) { next(error); }
};

export const sendChatMessage = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const input = messageInput.parse(req.body);
    let conversation = input.conversationId
      ? await Conversation.findOne({ _id: input.conversationId, userId: req.user!._id })
      : null;
    if (input.conversationId && !conversation) throw new ApiError(404, 'Conversation not found in your account.');
    if (!conversation) conversation = await Conversation.create({ userId: req.user!._id });

    const effectiveMessage = input.complaintId && !input.message.includes(input.complaintId)
      ? `${input.message} (Reference: ${input.complaintId})`
      : input.message;

    const result = await runCivicAssistant({
      message: effectiveMessage,
      history: conversation.messages.slice(-8).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content })),
      userId: req.user!._id,
    });

    const messages = [
      { role: 'user', content: input.message, source: 'citizen', createdAt: new Date() },
      {
        role: 'assistant',
        content: result.reply,
        source: result.source,
        toolsUsed: result.toolsUsed,
        telemetryId: result.telemetryId,
        createdAt: new Date(),
      },
    ];
    const updated = await Conversation.findOneAndUpdate(
      { _id: conversation._id, userId: req.user!._id },
      { $push: { messages: { $each: messages, $slice: -100 } } },
      { new: true, runValidators: true }
    );
    res.json(new ApiResponse('Civic assistance response', {
      conversation: updated,
      available: result.available,
      source: result.source,
      notice: result.notice,
      toolsUsed: result.toolsUsed,
      latencyMs: result.latencyMs,
      telemetryId: result.telemetryId,
    }));
  } catch (error) { next(error); }
};

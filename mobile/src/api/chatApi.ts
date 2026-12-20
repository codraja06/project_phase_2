import { axiosClient } from './axiosClient';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  source: 'citizen' | 'provider-guided' | 'provider-tool' | 'guide' | 'application';
  toolsUsed?: string[];
  telemetryId?: string;
  createdAt: string;
}

export interface Conversation {
  _id?: string;
  messages: ChatMessage[];
}

export const chatApi = {
  async getConversation(): Promise<Conversation> {
    const response: any = await axiosClient.get('/chat/conversation');
    return response.data;
  },
  async send(
    message: string,
    conversationId?: string,
    complaintId?: string
  ): Promise<{
    conversation: Conversation;
    available: boolean;
    source: string;
    notice: string;
    toolsUsed?: string[];
    latencyMs?: number;
    telemetryId?: string;
  }> {
    const response: any = await axiosClient.post(
      '/chat/messages',
      { message, conversationId, ...(complaintId ? { complaintId } : {}) },
      { timeout: 35000 }
    );
    return response.data;
  },
  async clearConversation(): Promise<void> {
    await axiosClient.delete('/chat/conversation');
  },
  async submitFeedback(telemetryId: string, rating: 'up' | 'down'): Promise<void> {
    await axiosClient.post('/chat/feedback', { telemetryId, rating });
  },
};

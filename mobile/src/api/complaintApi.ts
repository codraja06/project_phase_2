import { Platform } from 'react-native';
import { axiosClient } from './axiosClient';
import { ENDPOINTS } from '../constants/endpoints';
import { Complaint, ComplaintStats } from '../types/complaint';

// axiosClient returns response.data = { success, data: ... }
export const complaintApi = {
  async createComplaint(data: any): Promise<Complaint> {
    const envelope: any = await axiosClient.post(ENDPOINTS.CITIZEN.COMPLAINTS, data);
    return envelope.data;
  },

  async getMyComplaints(params?: {
    status?: string;
    category?: string;
    search?: string;
  }): Promise<{ complaints: Complaint[]; stats: ComplaintStats }> {
    const envelope: any = await axiosClient.get(ENDPOINTS.CITIZEN.MY_COMPLAINTS, { params });
    return envelope.data;
  },

  async getComplaintById(id: string): Promise<Complaint> {
    const envelope: any = await axiosClient.get(ENDPOINTS.CITIZEN.COMPLAINT_DETAIL(id));
    return envelope.data;
  },

  async submitFeedback(id: string, input: { rating: number; issueFixed: boolean; comment?: string; imageUri?: string }): Promise<Complaint> {
    if (input.imageUri) {
      const form = new FormData();
      form.append('rating', String(input.rating));
      form.append('issueFixed', String(input.issueFixed));
      if (input.comment) form.append('comment', input.comment);
      if (Platform.OS === 'web') {
        const blob = await (await fetch(input.imageUri)).blob();
        form.append('image', blob, `feedback.${blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg'}`);
      } else {
        const name = input.imageUri.split('/').pop() || 'feedback.jpg';
        const type = name.toLowerCase().endsWith('.png') ? 'image/png' : name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        form.append('image', { uri: input.imageUri, name, type } as any);
      }
      const envelope: any = await axiosClient.post(`/complaints/${id}/feedback`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      return envelope.data;
    }
    const envelope: any = await axiosClient.post(`/complaints/${id}/feedback`, { rating: input.rating, issueFixed: input.issueFixed, comment: input.comment });
    return envelope.data;
  },

  async requestReopen(id: string, reason: string): Promise<Complaint> {
    const envelope: any = await axiosClient.post(`/complaints/${id}/reopen-request`, { reason });
    return envelope.data;
  },
};

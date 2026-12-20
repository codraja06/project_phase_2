import { axiosClient } from './axiosClient';

export interface AdminOverview {
  users: { total: number; activeCitizens: number; activeOfficers: number; deactivated: number; deletionRequests: number };
  complaints: {
    total: number; pending: number; inProgress: number; resolved: number;
    unassigned: number; escalated: number; pendingReopens: number;
  };
  operations: { activeSlaPolicies: number; activeRoutingRules: number; failedDeliveries: number; pendingDeliveries: number };
  generatedAt: string;
}

export interface AdminUserSummary {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: 'citizen' | 'authority';
  isAdmin?: boolean;
  department?: string;
  isActive?: boolean;
  deactivatedAt?: string | null;
  deletionRequestedAt?: string | null;
  emailVerifiedAt?: string | null;
  phoneVerifiedAt?: string | null;
  createdAt: string;
}

export interface DataRetentionSummary {
  deletionRequestedAccounts: number;
  anonymizedAccounts: number;
  resolvedOlder180d: number;
  resolvedOlder365d: number;
  totalAuditEvents: number;
  totalDeliveryLogs: number;
  policyNote: string;
}

export interface OfficerSummary {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  department?: string;
  isAdmin?: boolean;
  isActive?: boolean;
  deactivatedAt?: string | null;
  createdAt: string;
}

export interface DepartmentSummaryItem {
  name: string;
  activeOfficers: number;
  categories: string[];
  complaints: { total: number; pending: number; inProgress: number; resolved: number };
}

export interface SlaPolicy {
  _id: string;
  department: string;
  category: string;
  severity: 'any' | 'Low' | 'Medium' | 'High';
  acknowledgementHours: number;
  resolutionHours: number;
  escalationHours: number | null;
  enabled: boolean;
}

export interface NotificationDeliveryLog {
  _id: string;
  channel: 'email' | 'sms';
  status: string;
  errorCode?: string | null;
  attempts: number;
  complaintId?: string;
  createdAt: string;
  sentAt?: string | null;
}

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

export interface ChatbotMetrics {
  summary: {
    totalRequests: number;
    successful: number;
    failed: number;
    avgLatencyMs: number;
    totalTokens: number;
    toolFailures: number;
    knowledgeHits: number;
  };
  byProvider: { provider: string; count: number; tokens: number }[];
  toolUsage: { tool: string; count: number }[];
  feedback: { up: number; down: number };
}

export interface SystemHealthStatus {
  checkedAt: string;
  backend: { status: string; uptimeSeconds: number; memoryRssMb: number };
  database: { status: string; latencyMs: number | null };
  aiService: {
    status: string;
    modelConfigured: boolean;
    loadedModelCount: number;
    latencyMs: number | null;
    models?: { id: string; state: string; categories: string[] }[];
  };
  storage: { mode: string; status: string };
  notifications: {
    emailConfigured: boolean;
    smsConfigured: boolean;
    workerEnabled: boolean;
    failedDeliveries: number;
    pendingDeliveries: number;
  };
  chatProviderConfigured: boolean;
}

export const adminApi = {
  async getOverview(): Promise<AdminOverview> {
    const res: any = await axiosClient.get('/admin/overview');
    return res.data;
  },
  async getUsers(params?: { role?: 'all' | 'citizen' | 'authority'; search?: string; page?: number }): Promise<{
    users: AdminUserSummary[];
    total: number;
    page: number;
    pages: number;
  }> {
    const res: any = await axiosClient.get('/admin/users', { params });
    return res.data;
  },
  async updateUser(id: string, input: { isActive?: boolean; revokeSessions?: boolean }): Promise<AdminUserSummary> {
    const res: any = await axiosClient.patch(`/admin/users/${id}`, input);
    return res.data;
  },
  async retryNotification(id: string): Promise<NotificationDeliveryLog> {
    const res: any = await axiosClient.post(`/admin/notifications/${id}/retry`);
    return res.data;
  },
  async getDataRetention(): Promise<DataRetentionSummary> {
    const res: any = await axiosClient.get('/admin/data-retention');
    return res.data;
  },
  async getOfficers(): Promise<OfficerSummary[]> {
    const res: any = await axiosClient.get('/admin/officers');
    return res.data.officers;
  },
  async createOfficer(input: { name: string; email: string; phone?: string; password: string; department?: string }): Promise<OfficerSummary> {
    const res: any = await axiosClient.post('/admin/officers', input);
    return res.data;
  },
  async updateOfficer(id: string, input: { department?: string; isActive?: boolean; revokeSessions?: boolean }): Promise<OfficerSummary> {
    const res: any = await axiosClient.patch(`/admin/officers/${id}`, input);
    return res.data;
  },
  async getDepartmentSummary(): Promise<{ departments: DepartmentSummaryItem[]; unassignedCount: number; ruleCount: number }> {
    const res: any = await axiosClient.get('/admin/departments');
    return res.data;
  },
  async getSlaPolicies(): Promise<{ policies: SlaPolicy[]; fallbackResolutionTargetHours: number | null }> {
    const res: any = await axiosClient.get('/admin/sla');
    return res.data;
  },
  async saveSlaPolicy(input: Omit<SlaPolicy, '_id'>): Promise<SlaPolicy> {
    const res: any = await axiosClient.put('/admin/sla', input);
    return res.data;
  },
  async deleteSlaPolicy(id: string): Promise<void> {
    await axiosClient.delete(`/admin/sla/${id}`);
  },
  async runEscalationCheck(): Promise<{ checked: number; escalated: number }> {
    const res: any = await axiosClient.post('/admin/sla/check-escalations');
    return res.data;
  },
  async getNotificationMonitor(params?: { status?: string; page?: number }): Promise<{
    summary: Record<string, number>;
    records: NotificationDeliveryLog[];
    total: number;
    page: number;
    pages: number;
  }> {
    const res: any = await axiosClient.get('/admin/notifications', { params });
    return res.data;
  },
  async getSystemHealth(): Promise<SystemHealthStatus> {
    const res: any = await axiosClient.get('/admin/health');
    return res.data;
  },
  async getIntegrations(): Promise<IntegrationDescriptor[]> {
    const res: any = await axiosClient.get('/admin/integrations');
    return res.data.integrations;
  },
  async getChatbotMetrics(): Promise<ChatbotMetrics> {
    const res: any = await axiosClient.get('/admin/chatbot-metrics');
    return res.data;
  },
};

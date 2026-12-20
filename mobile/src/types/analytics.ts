import { Complaint } from './complaint';
export interface AnalyticsQuery { department?: string; from?: string; to?: string; search?: string; status?: string; category?: string }
export interface AnalyticsData {
  medianResolutionHours?: number | null;
  unresolvedAge?: { averageHours: number | null; oldestHours: number | null };
  resolutionByCategory?: { category: string; resolved: number; averageHours: number }[];
  resolutionBySeverity?: { severity: string; resolved: number; averageHours: number }[];
  monthlyResolutionTrends?: { month: string; resolved: number; averageHours: number }[];
  severityDistribution?: { level: string; count: number }[];
  priorityDistribution?: Record<string, number>;
  repairOutcomes?: { accepted: number; rejected: number; pending: number; none: number };
  feedbackSummary?: { count: number; averageRating: number | null; issueFixedCount: number; issueNotFixedCount: number };
  summary: {
    total: number; pending: number; inProgress: number; resolved: number; unresolved: number;
    overdue: number; highPriority: number; averageResolutionHours: number | null;
    averageAssignmentDelayHours?: number | null;
    averageWorkStartDelayHours?: number | null;
    duplicateCount?: number;
    reopenedCount?: number;
    escalatedCount?: number;
  };
  categories: { category: string; count: number }[];
  trends: { date: string; count: number }[];
  geography: { latitude: number; longitude: number; count: number; label: string }[];
  recent: Complaint[]; calculatedAt: string; trendTimezone: string;
  resolutionByDepartment: { department: string; resolved: number; averageHours: number }[];
  resolutionTrends: { date: string; resolved: number; averageHours: number }[];
  resolutionTargetHours: number | null;
}

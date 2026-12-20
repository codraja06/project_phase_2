export type UserRole = 'citizen' | 'authority';

export interface User {
  _id: string;
  name: string;
  email: string;
  phone: string;
  googleId?: string;
  role: UserRole;
  isAdmin?: boolean;
  isActive?: boolean;
  deactivatedAt?: string | null;
  deletionRequestedAt?: string | null;
  department?: string;
  emailVerifiedAt?: string | null;
  phoneVerifiedAt?: string | null;
  notificationPreferences?: { email: boolean; sms: boolean; smsConsentedAt?: string | null };
  createdAt: string;
  updatedAt: string;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
}

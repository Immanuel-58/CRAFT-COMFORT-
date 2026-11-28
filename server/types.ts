import type http from 'node:http';

export type UserRole = 'Administrator' | 'Manager' | 'Staff';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  mustResetPassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RequestContext {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  method: string;
  ip: string;
  user: AuthUser | null;
  csrfToken: string | null;
  sessionId: string | null;
}

export type DocSequenceType =
  | 'quotation'
  | 'invoice'
  | 'amc'
  | 'service_ticket'
  | 'credit_note'
  | 'debit_note'
  | 'inventory_item';

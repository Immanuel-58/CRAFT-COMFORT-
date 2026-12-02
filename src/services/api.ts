import type { AuthStatusResponse, AuthUser, UserRole } from '../types/auth';
import type { CompanyProfile } from '../types/company';
import type { Customer, CustomerInput } from '../types/customer';
import type {
  DashboardMetrics,
  DocumentFilterQuery,
  DocumentHistoryEntry,
  DocumentPayload,
  DocumentRevision,
  DocumentStatus,
  DocumentType,
  GstSummaryDetails,
  SavedDocumentRecord,
} from '../types/documents';
import type { QuotationData } from '../types/quotation';
import type {
  AdjustmentNote,
  PaymentMethod,
  PaymentRecord,
  TaxInvoiceData,
} from '../types/invoice';
import type { AmcContract, AmcData, AmcVisit } from '../types/amc';
import type { ServiceTicket } from '../types/service';
import type {
  InventoryItem,
  InventoryValuation,
  StockMovement,
  StockMovementType,
} from '../types/inventory';
import type {
  AuditLogEntry,
  BackupRecord,
  BackupSettings,
  BusinessReportData,
  DocSequenceType,
  SequenceConfig,
  SystemNotification,
} from '../types/operations';
import {
  calculateAmcTotals,
  calculateInvoiceTotals,
  calculateQuotationTotals,
} from '../utils/calculations';

let memoryCsrfToken = '';

export function setCsrfToken(token: string | undefined | null) {
  if (token) memoryCsrfToken = token;
}

export function getCsrfToken(): string {
  if (typeof document !== 'undefined') {
    const match = document.cookie
      .split(';')
      .map(s => s.trim())
      .find(s => s.startsWith('cc_csrf='));
    if (match) {
      const val = decodeURIComponent(match.slice('cc_csrf='.length));
      if (val) return val;
    }
  }
  return memoryCsrfToken;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const isMutating = method !== 'GET' && method !== 'HEAD';

  const headers: Record<string, string> = {};
  if (!(options?.body instanceof ArrayBuffer) && !(options?.body instanceof Uint8Array)) {
    headers['Content-Type'] = 'application/json';
  }
  if (isMutating) {
    const csrf = getCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...headers,
      ...((options?.headers as Record<string, string>) || {}),
    },
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    throw new ApiError(res.status, parsed?.error || `Request failed (${res.status})`);
  }
  if (parsed && typeof parsed === 'object' && typeof parsed.csrfToken === 'string') {
    setCsrfToken(parsed.csrfToken);
  }
  return parsed as T;
}

export function extractDocumentSummaryFields(
  documentType: DocumentType,
  data: DocumentPayload
): {
  documentNumber: string;
  customerId: string | null;
  customerName: string;
  documentDate: string;
  validUntil: string | null;
  dueDate: string | null;
  totalAmount: number;
  gstAmount: number;
  discountAmount: number;
  additionalCharges: number;
  roundOff: number;
  gstDetails: GstSummaryDetails;
} {
  if (documentType === 'quotation') {
    const q = data as QuotationData;
    const totals = calculateQuotationTotals(q);

    return {
      documentNumber: q.quotationNumber.trim(),
      customerId: q.customerId || null,
      customerName: q.customer.name.trim(),
      documentDate: q.date,
      validUntil: q.validUntil || null,
      dueDate: null,
      totalAmount: totals.totalAmount,
      gstAmount: totals.totalGst,
      discountAmount: totals.discountAmount,
      additionalCharges: totals.additionalCharges,
      roundOff: totals.roundOff,
      gstDetails: {
        gstMode: totals.gstMode,
        isInterState: totals.isInterState,
        gstRate: totals.gstRate,
        gstInclusive: totals.gstMode === 'inclusive',
        subtotal: totals.taxableAmount,
        cgstAmount: totals.totalCgst,
        sgstAmount: totals.totalSgst,
        igstAmount: totals.totalIgst,
        totalGst: totals.totalGst,
      },
    };
  }

  if (documentType === 'invoice') {
    const inv = data as TaxInvoiceData;
    const totals = calculateInvoiceTotals(inv);
    return {
      documentNumber: inv.invoiceNumber.trim(),
      customerId: inv.customerId || null,
      customerName: inv.billedTo.name.trim(),
      documentDate: inv.date,
      validUntil: null,
      dueDate: inv.dueDate || null,
      totalAmount: Number(totals.grandTotal.toFixed(2)),
      gstAmount: Number(totals.totalGst.toFixed(2)),
      discountAmount: totals.discountAmount,
      additionalCharges: totals.additionalCharges,
      roundOff: totals.roundOff,
      gstDetails: {
        gstMode: totals.gstMode,
        isInterState: inv.isInterState,
        gstInclusive: totals.gstMode === 'inclusive',
        subtotal: Number(totals.taxableAmount.toFixed(2)),
        cgstAmount: Number(totals.totalCgst.toFixed(2)),
        sgstAmount: Number(totals.totalSgst.toFixed(2)),
        igstAmount: Number(totals.totalIgst.toFixed(2)),
        totalGst: Number(totals.totalGst.toFixed(2)),
      },
    };
  }

  const amc = data as AmcData;
  const amcTotals = calculateAmcTotals(amc);
  return {
    documentNumber: (amc.amcNumber || '').trim(),
    customerId: amc.customerId || null,
    customerName: amc.customer.name.trim(),
    documentDate: amc.date,
    validUntil: amc.validTill || null,
    dueDate: null,
    totalAmount: Number(amcTotals.grandTotal.toFixed(2)),
    gstAmount: Number(amcTotals.gstAmount.toFixed(2)),
    discountAmount: 0,
    additionalCharges: 0,
    roundOff: 0,
    gstDetails: {
      gstMode: amcTotals.gstMode,
      isInterState: amcTotals.isInterState,
      gstRate: amcTotals.gstRate,
      gstInclusive: amcTotals.gstMode === 'inclusive',
      subtotal: Number(amcTotals.taxableAmount.toFixed(2)),
      cgstAmount: Number(amcTotals.totalCgst.toFixed(2)),
      sgstAmount: Number(amcTotals.totalSgst.toFixed(2)),
      igstAmount: Number(amcTotals.totalIgst.toFixed(2)),
      totalGst: Number(amcTotals.gstAmount.toFixed(2)),
    },
  };
}

export const api = {
  health: () => requestJson<{ ok: boolean; database: string }>('/api/health'),

  // Authentication & Session
  getAuthStatus: () => requestJson<AuthStatusResponse>('/api/auth/status'),
  setupInitialAdmin: (payload: {
    username: string;
    fullName: string;
    email?: string;
    password: string;
  }) =>
    requestJson<{ user: AuthUser; csrfToken: string }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (username: string, password: string) =>
    requestJson<{ user: AuthUser; csrfToken: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getMe: () => requestJson<{ user: AuthUser; csrfToken: string }>('/api/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    requestJson<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  adminResetPassword: (payload: { resetToken: string; newPassword: string }) =>
    requestJson<{ ok: boolean; message: string; username: string }>('/api/auth/admin-reset', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin: Users
  listUsers: () => requestJson<AuthUser[]>('/api/users'),
  createUser: (payload: {
    username: string;
    fullName: string;
    email?: string;
    role: UserRole;
    password: string;
  }) =>
    requestJson<AuthUser>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    id: string,
    payload: { fullName?: string; email?: string; role?: UserRole; isActive?: boolean }
  ) =>
    requestJson<AuthUser>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  resetUserPassword: (id: string, newPassword: string) =>
    requestJson<{ ok: boolean }>(`/api/users/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),

  // Admin: Audit Logs & Backups
  listAuditLogs: (search?: string, limit = 200) => {
    const params = new URLSearchParams();
    params.set('limit', String(limit));
    if (search) params.set('search', search);
    return requestJson<AuditLogEntry[]>(`/api/audit-logs?${params.toString()}`);
  },
  getBackupSettings: () => requestJson<BackupSettings>('/api/backups/settings'),
  updateBackupSettings: (settings: Partial<BackupSettings>) =>
    requestJson<{ ok: boolean }>('/api/backups/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  listBackups: () => requestJson<BackupRecord[]>('/api/backups'),
  createBackup: () =>
    requestJson<BackupRecord>('/api/backups', { method: 'POST' }),
  downloadBackupUrl: (id: string) => `/api/backups/${encodeURIComponent(id)}/download`,
  restoreBackup: (id: string) =>
    requestJson<{ restored: boolean; safetyBackupFilename: string }>(
      `/api/backups/${encodeURIComponent(id)}/restore`,
      { method: 'POST' }
    ),
  restoreUploadedBackup: (filename: string, dataBuffer: ArrayBuffer) =>
    requestJson<{ restored: boolean; safetyBackupFilename: string }>(
      `/api/backups/restore-upload?filename=${encodeURIComponent(filename)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: dataBuffer,
      }
    ),

  // Company Settings
  getCompany: () => requestJson<CompanyProfile | null>('/api/company'),
  saveCompany: (profile: CompanyProfile) =>
    requestJson<CompanyProfile>('/api/company', {
      method: 'PUT',
      body: JSON.stringify(profile),
    }),

  // Sequences
  listSequences: () => requestJson<SequenceConfig[]>('/api/sequences'),
  updateSequence: (
    docType: DocSequenceType,
    payload: {
      prefix: string;
      nextNumber: number;
      financialYear?: string;
      padding?: number;
      formatPattern?: string;
    }
  ) =>
    requestJson<{ ok: boolean; docType: DocSequenceType }>(
      `/api/sequences/${encodeURIComponent(docType)}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    ),
  getNextDocumentNumber: (docType: DocSequenceType) =>
    requestJson<{ documentNumber: string; sequenceValue: number; financialYear: string }>(
      `/api/sequences/${encodeURIComponent(docType)}/next`
    ),

  // Customers (CRM)
  listCustomers: (search?: string, category = 'all', includeDeleted = false) => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (category && category !== 'all') params.set('category', category);
    if (includeDeleted) params.set('includeDeleted', 'true');
    const qs = params.toString();
    return requestJson<Customer[]>(`/api/customers${qs ? `?${qs}` : ''}`);
  },
  getCustomer: (id: string) =>
    requestJson<{
      customer: Customer;
      documents: SavedDocumentRecord[];
      payments: PaymentRecord[];
      contracts: any[];
      tickets: any[];
    }>(`/api/customers/${encodeURIComponent(id)}`),
  createCustomer: (input: CustomerInput) =>
    requestJson<Customer>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateCustomer: (id: string, input: CustomerInput) =>
    requestJson<Customer>(`/api/customers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  deleteCustomer: (id: string) =>
    requestJson<{ deleted: boolean; id: string }>(
      `/api/customers/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  restoreCustomer: (id: string) =>
    requestJson<Customer>(`/api/customers/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),
  exportCustomersCsvUrl: () => '/api/customers/export',
  importCustomers: (customers: Partial<CustomerInput>[]) =>
    requestJson<{ importedCount: number }>('/api/customers/import', {
      method: 'POST',
      body: JSON.stringify({ customers }),
    }),

  // Documents & Revisions
  listDocuments: (query?: DocumentFilterQuery) => {
    const params = new URLSearchParams();
    if (query?.search) params.set('search', query.search);
    if (query?.documentType && query.documentType !== 'all') {
      params.set('documentType', query.documentType);
    }
    if (query?.status && query.status !== 'all') params.set('status', query.status);
    if (query?.customerId) params.set('customerId', query.customerId);
    if (query?.dateFrom) params.set('dateFrom', query.dateFrom);
    if (query?.dateTo) params.set('dateTo', query.dateTo);
    if (query?.includeDeleted) params.set('includeDeleted', 'true');
    const qs = params.toString();
    return requestJson<SavedDocumentRecord[]>(`/api/documents${qs ? `?${qs}` : ''}`);
  },

  getDocument: (id: string) =>
    requestJson<{
      document: SavedDocumentRecord;
      history: DocumentHistoryEntry[];
      revisions: DocumentRevision[];
    }>(`/api/documents/${encodeURIComponent(id)}`),

  createDocument: (
    documentType: DocumentType,
    data: DocumentPayload,
    status: DocumentStatus = 'Draft',
    parentDocumentId?: string | null
  ) => {
    const summary = extractDocumentSummaryFields(documentType, data);
    return requestJson<SavedDocumentRecord>('/api/documents', {
      method: 'POST',
      body: JSON.stringify({
        documentType,
        ...summary,
        status,
        parentDocumentId: parentDocumentId || null,
        data,
      }),
    });
  },

  updateDocument: (
    id: string,
    documentType: DocumentType,
    data: DocumentPayload,
    status: DocumentStatus,
    changeSummary?: string,
    expectedUpdatedAt?: string
  ) => {
    const summary = extractDocumentSummaryFields(documentType, data);
    return requestJson<SavedDocumentRecord>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        documentType,
        ...summary,
        status,
        changeSummary,
        expectedUpdatedAt,
        data,
      }),
    });
  },

  reviseDocument: (
    id: string,
    documentType: DocumentType,
    data: DocumentPayload,
    changeSummary?: string
  ) => {
    const summary = extractDocumentSummaryFields(documentType, data);
    return requestJson<SavedDocumentRecord>(`/api/documents/${encodeURIComponent(id)}/revise`, {
      method: 'POST',
      body: JSON.stringify({
        ...summary,
        changeSummary: changeSummary || 'Revision created',
        data,
      }),
    });
  },

  convertQuotationToInvoice: (quotationId: string) =>
    requestJson<SavedDocumentRecord>(
      `/api/documents/${encodeURIComponent(quotationId)}/convert-to-invoice`,
      { method: 'POST' }
    ),

  updateDocumentStatus: (id: string, status: DocumentStatus, note?: string) =>
    requestJson<SavedDocumentRecord>(`/api/documents/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  duplicateDocument: (id: string) =>
    requestJson<SavedDocumentRecord>(`/api/documents/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    }),

  logDocumentHistory: (id: string, action: string, note?: string) =>
    requestJson<{ logged: boolean }>(`/api/documents/${encodeURIComponent(id)}/history`, {
      method: 'POST',
      body: JSON.stringify({ action, note }),
    }),

  deleteDocument: (id: string) =>
    requestJson<{ deleted: boolean; id: string }>(
      `/api/documents/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  restoreDocument: (id: string) =>
    requestJson<SavedDocumentRecord>(`/api/documents/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),

  // Payments & Credit/Debit Notes
  listPayments: (invoiceId?: string, customerId?: string) => {
    const params = new URLSearchParams();
    if (invoiceId) params.set('invoiceId', invoiceId);
    if (customerId) params.set('customerId', customerId);
    const qs = params.toString();
    return requestJson<PaymentRecord[]>(`/api/payments${qs ? `?${qs}` : ''}`);
  },
  recordPayment: (payload: {
    invoiceId: string;
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod | string;
    referenceNumber?: string;
    notes?: string;
  }) =>
    requestJson<PaymentRecord>('/api/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePayment: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/payments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listAdjustmentNotes: (invoiceId?: string) => {
    const qs = invoiceId ? `?invoiceId=${encodeURIComponent(invoiceId)}` : '';
    return requestJson<AdjustmentNote[]>(`/api/adjustment-notes${qs}`);
  },
  createAdjustmentNote: (payload: {
    noteType: 'credit_note' | 'debit_note';
    invoiceId: string;
    noteDate: string;
    reason: string;
    subtotal: number;
    gstAmount: number;
    totalAmount?: number;
    isInterState?: boolean;
    items?: unknown[];
  }) =>
    requestJson<AdjustmentNote>('/api/adjustment-notes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelAdjustmentNote: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/adjustment-notes/${encodeURIComponent(id)}/cancel`, {
      method: 'PATCH',
    }),

  // AMC Contracts & Scheduled Visits
  listAmcContracts: (search?: string, status = 'all') => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status && status !== 'all') params.set('status', status);
    const qs = params.toString();
    return requestJson<AmcContract[]>(`/api/amc-contracts${qs ? `?${qs}` : ''}`);
  },
  createAmcContract: (payload: Partial<AmcContract> & { visitsCount?: number }) =>
    requestJson<AmcContract>('/api/amc-contracts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAmcContract: (id: string, payload: Partial<AmcContract>) =>
    requestJson<AmcContract>(`/api/amc-contracts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  renewAmcContract: (
    id: string,
    payload: {
      startDate?: string;
      expiryDate?: string;
      contractValue?: number;
      gstAmount?: number;
      totalValue?: number;
      paymentTerms?: string;
      notes?: string;
    }
  ) =>
    requestJson<AmcContract>(`/api/amc-contracts/${encodeURIComponent(id)}/renew`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteAmcContract: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/amc-contracts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  addAmcVisit: (contractId: string, scheduledDate: string) =>
    requestJson<AmcVisit>(`/api/amc-contracts/${encodeURIComponent(contractId)}/visits`, {
      method: 'POST',
      body: JSON.stringify({ scheduledDate }),
    }),
  updateAmcVisit: (visitId: string, payload: Partial<AmcVisit>) =>
    requestJson<AmcVisit>(`/api/amc-visits/${encodeURIComponent(visitId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Service Tickets
  listServiceTickets: (query?: { search?: string; status?: string; priority?: string }) => {
    const params = new URLSearchParams();
    if (query?.search) params.set('search', query.search);
    if (query?.status && query.status !== 'all') params.set('status', query.status);
    if (query?.priority && query.priority !== 'all') params.set('priority', query.priority);
    const qs = params.toString();
    return requestJson<ServiceTicket[]>(`/api/service-tickets${qs ? `?${qs}` : ''}`);
  },
  createServiceTicket: (payload: Partial<ServiceTicket>) =>
    requestJson<ServiceTicket>('/api/service-tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateServiceTicket: (id: string, payload: Partial<ServiceTicket>) =>
    requestJson<ServiceTicket>(`/api/service-tickets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteServiceTicket: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/service-tickets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Inventory & Spare Parts
  listInventory: (query?: { search?: string; category?: string; lowStock?: boolean }) => {
    const params = new URLSearchParams();
    if (query?.search) params.set('search', query.search);
    if (query?.category && query.category !== 'all') params.set('category', query.category);
    if (query?.lowStock) params.set('lowStock', 'true');
    const qs = params.toString();
    return requestJson<{ items: InventoryItem[]; valuation: InventoryValuation }>(
      `/api/inventory${qs ? `?${qs}` : ''}`
    );
  },
  createInventoryItem: (payload: Partial<InventoryItem>) =>
    requestJson<InventoryItem>('/api/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateInventoryItem: (id: string, payload: Partial<InventoryItem>) =>
    requestJson<InventoryItem>(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteInventoryItem: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  recordStockMovement: (
    itemId: string,
    payload: {
      movementType: StockMovementType;
      quantity: number;
      unitCost?: number;
      referenceType?: string;
      referenceId?: string;
      notes?: string;
    }
  ) =>
    requestJson<InventoryItem>(`/api/inventory/${encodeURIComponent(itemId)}/movement`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listItemMovements: (itemId: string) =>
    requestJson<StockMovement[]>(`/api/inventory/${encodeURIComponent(itemId)}/movements`),
  listAllMovements: () => requestJson<StockMovement[]>('/api/inventory/movements'),

  // Notifications, Dashboard & Business Reports
  listNotifications: () =>
    requestJson<{ notifications: SystemNotification[]; unreadCount: number }>(
      '/api/notifications'
    ),
  markNotificationRead: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),
  markAllNotificationsRead: () =>
    requestJson<{ ok: boolean }>('/api/notifications/mark-all-read', { method: 'POST' }),
  getDashboardMetrics: () => requestJson<DashboardMetrics>('/api/dashboard'),
  getBusinessReports: (filters?: {
    dateFrom?: string;
    dateTo?: string;
    financialYear?: string;
    customerId?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.set('dateTo', filters.dateTo);
    if (filters?.financialYear && filters.financialYear !== 'all') {
      params.set('financialYear', filters.financialYear);
    }
    if (filters?.customerId) params.set('customerId', filters.customerId);
    const qs = params.toString();
    return requestJson<BusinessReportData>(`/api/reports${qs ? `?${qs}` : ''}`);
  },
};

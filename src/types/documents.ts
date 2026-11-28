import type { QuotationData } from './quotation';
import type { TaxInvoiceData } from './invoice';
import type { AmcData } from './amc';

export type DocumentType = 'quotation' | 'invoice' | 'amc';

export type DocumentStatus =
  | 'Draft'
  | 'Sent'
  | 'Approved'
  | 'Rejected'
  | 'Cancelled'
  | 'Completed';

export const DOCUMENT_STATUSES: DocumentStatus[] = [
  'Draft',
  'Sent',
  'Approved',
  'Rejected',
  'Cancelled',
  'Completed',
];

export type DocumentPayload = QuotationData | TaxInvoiceData | AmcData;

export interface GstSummaryDetails {
  isInterState?: boolean;
  gstRate?: number;
  subtotal?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalGst?: number;
  gstInclusive?: boolean;
}

import type { CompanyProfile } from './company';
import type { InvoicePaymentSummary } from './invoice';

export interface SavedDocumentRecord<T extends DocumentPayload = DocumentPayload> {
  id: string;
  documentNumber: string;
  documentType: DocumentType;
  customerId: string | null;
  customerName: string;
  documentDate: string;
  validUntil?: string | null;
  dueDate?: string | null;
  totalAmount: number;
  gstAmount: number;
  discountAmount?: number;
  additionalCharges?: number;
  roundOff?: number;
  gstDetails: GstSummaryDetails;
  status: DocumentStatus;
  revisionNumber?: number;
  parentDocumentId?: string | null;
  convertedToId?: string | null;
  companySnapshot?: CompanyProfile | null;
  paymentSummary?: InvoicePaymentSummary;
  data: T;
  createdBy?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRevision {
  id: number;
  documentId: string;
  revisionNumber: number;
  totalAmount: number;
  data: DocumentPayload;
  changeSummary: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface DocumentHistoryEntry {
  id: number;
  documentId: string;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  note: string | null;
  createdAt: string;
}

export interface DocumentFilterQuery {
  search?: string;
  documentType?: DocumentType | 'all';
  status?: DocumentStatus | 'all';
  customerId?: string;
  dateFrom?: string;
  dateTo?: string;
  includeDeleted?: boolean;
}

export interface DashboardMetrics {
  totalCustomers: number;
  totalQuotations: number;
  approvedQuotations: number;
  pendingQuotations: number;
  quotationConversionRate: number;
  totalInvoices: number;
  totalRevenueInvoiced: number;
  paymentsReceived: number;
  outstandingInvoiceAmount: number;
  overdueInvoices: number;
  activeAmcs: number;
  expiringAmcs: number;
  openServiceTickets: number;
  lowStockItems: number;
  unreadNotifications: number;
  recentDocuments: SavedDocumentRecord[];
  recentHistory: Array<
    DocumentHistoryEntry & {
      documentNumber: string;
      documentType: DocumentType;
      customerName: string;
    }
  >;
}

export interface DocumentMeta {
  type: DocumentType;
  title: string;
  description: string;
  referenceFile: string;
}

export const DOCUMENT_TYPES: Record<DocumentType, DocumentMeta> = {
  quotation: {
    type: 'quotation',
    title: 'Quotation',
    description: 'Equipment, Works, Pricing & Mitsubishi Electric Branding',
    referenceFile: 'craft comfort project.xlsx / BUJJIGARU 3.xlsx',
  },
  invoice: {
    type: 'invoice',
    title: 'Tax Invoice',
    description: 'GST Compliant Tax Invoice with HSN Summary',
    referenceFile: 'invoice.xlsx',
  },
  amc: {
    type: 'amc',
    title: 'AMC Offer & Agreement',
    description: 'Commercial Proposal & Comprehensive Contract Terms',
    referenceFile: 'AMC Offer _ PATTABHI AGRO 2026 2.docx',
  },
};

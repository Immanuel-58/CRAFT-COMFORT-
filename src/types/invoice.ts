import type { CustomerDetails } from './quotation';

export interface InvoiceProductItem {
  id: string;
  sNo: number;
  description: string;
  hsn: string;
  gstRate: number; // in percent e.g. 18
  uom: string; // e.g. "Nos", "Mtr", "Lot"
  quantity: number;
  rate: number;
  amount: number;
}

export interface HsnTaxSummaryRow {
  hsnCode: string;
  beforeTaxAmount: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  afterTaxAmount: number;
}

export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled';

export type PaymentMethod =
  | 'NEFT / RTGS'
  | 'UPI'
  | 'Bank Transfer'
  | 'Cheque'
  | 'Cash'
  | 'Card';

export const PAYMENT_METHODS: PaymentMethod[] = [
  'NEFT / RTGS',
  'UPI',
  'Bank Transfer',
  'Cheque',
  'Cash',
  'Card',
];

export interface InvoicePaymentSummary {
  invoiceAmount: number;
  netAdjustments: number;
  netInvoiceTotal: number;
  amountReceived: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  invoiceNumber?: string;
  customerId: string | null;
  customerName?: string;
  paymentDate: string;
  amount: number;
  paymentMethod: string;
  referenceNumber: string;
  notes: string;
  recordedBy?: string | null;
  createdAt: string;
}

export interface AdjustmentNote {
  id: string;
  noteNumber: string;
  noteType: 'credit_note' | 'debit_note';
  invoiceId: string;
  invoiceNumber?: string;
  customerId: string | null;
  customerName: string;
  noteDate: string;
  reason: string;
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  isInterState: boolean;
  items: Array<{
    sNo: number;
    description: string;
    hsn: string;
    gstRate: number;
    quantity: number;
    rate: number;
    amount: number;
  }>;
  status: string;
  createdBy?: string | null;
  createdAt: string;
}

export interface TaxInvoiceData {
  id: string;
  invoiceNumber: string;
  date: string;
  dueDate?: string;
  poReference: string;
  isInterState: boolean; // false = CGST + SGST, true = IGST
  customerId?: string;
  parentQuotationId?: string;
  billedTo: CustomerDetails;
  shippedTo: CustomerDetails;
  items: InvoiceProductItem[];
  discountAmount?: number;
  additionalCharges?: number;
  roundOff?: number;
  amountInWords?: string; // computed if empty
  customBankNote?: string;
  authorizedSignatoryText: string;
}

import { CustomerDetails } from './quotation';
import type { BoxStyle, CustomSection, GstMode, TableConfig } from './documents';

export interface AmcPriceItem {
  id: string;
  sNo: number;
  description: string;
  modelNumber?: string;
  hpCapacity?: string;
  typeOfContract: string; // e.g. "COMP" or "NON-COMP"
  pricePerUnit: number;
  unitLabel: string; // "Per HP"
  quantity: number;
  gstRate?: number;
  amount: number;
  customFields?: Record<string, string>;
}

export interface AmcData {
  id: string;
  documentTitle?: string;
  documentSubtitle?: string;
  agreementTitle?: string;
  agreementSubtitle?: string;
  amcNumber: string;
  date: string;
  validTill: string;
  customerId?: string;
  customer: CustomerDetails;
  plantLocation?: string;
  subject: string;
  preamble: string;
  pricingItems: AmcPriceItem[];
  gstMode?: GstMode; // 'exclusive' | 'inclusive' | 'none'
  isInterState?: boolean;
  gstRate: number; // 18%
  paymentTerms: string;
  inspectionNote: string;

  // Agreement Contract Details (Pages 2+)
  agreementDate: string;
  effectiveFrom: string;
  validityPeriodText: string;
  renewalNoticeDays: number;
  serviceFrequencyText: string;
  businessHoursText: string;
  scopeOfWork: string[];
  exclusions: string[];
  abnormalUsageTerms: string[];
  limitationOfLiabilityTerms: string[];
  terminationClause: string;
  arbitrationClause: string;
  arbitrationVenue: string;
  termsOfPaymentClause: string;
  authorizedSignatoryText?: string;
  signatoryRoleLabel?: string;
  customerSignatoryLabel?: string;
  notes?: string;
  customLabels?: Record<string, string>;
  boxStyles?: Record<string, BoxStyle>;
  tableConfig?: TableConfig;
  customSections?: CustomSection[];
}

export type AmcContractStatus = 'Draft' | 'Active' | 'Pending Renewal' | 'Expired' | 'Cancelled';
export type AmcVisitStatus = 'Scheduled' | 'Completed' | 'Overdue' | 'Cancelled';

export interface AmcVisit {
  id: string;
  contractId: string;
  visitNumber: number;
  scheduledDate: string;
  actualVisitDate: string | null;
  serviceEngineer: string;
  equipmentCondition: string;
  workPerformed: string;
  sparePartsUsed: string;
  observations: string;
  customerAcknowledgement: string;
  nextServiceDate: string | null;
  status: AmcVisitStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AmcContract {
  id: string;
  amcNumber: string;
  documentId: string | null;
  customerId: string | null;
  customerName: string;
  equipmentDetails: string;
  equipmentLocation: string;
  capacityLabel: string;
  serialNumbers: string;
  installationDate: string | null;
  startDate: string;
  expiryDate: string;
  contractValue: number;
  gstAmount: number;
  totalValue: number;
  paymentTerms: string;
  status: AmcContractStatus;
  renewedFromId: string | null;
  notes: string;
  daysRemaining: number | null;
  alertLevel: 'ok' | 'expiring_30' | 'expiring_15' | 'expired';
  visitStats: {
    total: number;
    completed: number;
    overdue: number;
    scheduled: number;
  };
  visits: AmcVisit[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

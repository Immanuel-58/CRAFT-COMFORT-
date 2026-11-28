import { CustomerDetails } from './quotation';

export interface AmcPriceItem {
  id: string;
  sNo: number;
  description: string;
  typeOfContract: string; // e.g. "COMP" or "NON-COMP"
  pricePerUnit: number;
  unitLabel: string; // "Per HP"
  quantity: number;
  amount: number;
}

export interface AmcData {
  id: string;
  amcNumber: string;
  date: string;
  customerId?: string;
  customer: CustomerDetails;
  subject: string;
  preamble: string;
  pricingItems: AmcPriceItem[];
  gstRate: number; // 18%
  paymentTerms: string;
  inspectionNote: string;

  // Agreement Contract Details (Pages 2+)
  agreementDate: string;
  effectiveFrom: string;
  validTill: string;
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
  customerSignatoryLabel?: string;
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

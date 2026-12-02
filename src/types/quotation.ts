import type { BoxStyle, CustomSection, GstMode, TableConfig } from './documents';

export interface QuotationEquipmentItem {
  id: string;
  sNo: number;
  description: string;
  hsn?: string;
  gstRate?: number;
  quantity: number;
  price: number;
  specialPrice: number;
  amount: number;
  customFields?: Record<string, string>;
}

export interface QuotationInstallationItem {
  id: string;
  sNo: number;
  description: string;
  rate: number;
  unit: string;
  remarks: string;
  customFields?: Record<string, string>;
}

export interface CustomerDetails {
  name: string;
  attention?: string;
  phone: string;
  city: string;
  address: string;
  gstin?: string;
  state?: string;
  stateCode?: string;
}

export interface QuotationData {
  id: string;
  documentTitle?: string;
  quotationNumber: string;
  date: string;
  validUntil?: string;
  reference: string;
  paymentTerms: string;
  customerId?: string;
  customer: CustomerDetails;
  introText: string;
  equipmentItems: QuotationEquipmentItem[];
  gstMode?: GstMode;
  isInterState?: boolean;
  gstInclusiveRate: number; // default 18
  discountAmount?: number;
  additionalCharges?: number;
  roundOff?: number;
  revisionNumber?: number;
  installationItems: QuotationInstallationItem[];
  stockAvailability: string;
  authorizedSignatoryText: string;
  signatoryRoleLabel?: string;
  bankNote: string;
  standardTerms: string[];
  notes?: string;
  customLabels?: Record<string, string>;
  boxStyles?: Record<string, BoxStyle>;
  tableConfig?: TableConfig;
  installationTableConfig?: TableConfig;
  customSections?: CustomSection[];
}

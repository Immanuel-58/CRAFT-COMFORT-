export interface QuotationEquipmentItem {
  id: string;
  sNo: number;
  description: string;
  quantity: number;
  price: number;
  specialPrice: number;
  amount: number;
}

export interface QuotationInstallationItem {
  id: string;
  sNo: number;
  description: string;
  rate: number;
  unit: string;
  remarks: string;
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
  quotationNumber: string;
  date: string;
  validUntil?: string;
  reference: string;
  paymentTerms: string;
  customerId?: string;
  customer: CustomerDetails;
  introText: string;
  equipmentItems: QuotationEquipmentItem[];
  gstInclusiveRate: number; // default 18
  discountAmount?: number;
  additionalCharges?: number;
  roundOff?: number;
  revisionNumber?: number;
  installationItems: QuotationInstallationItem[];
  stockAvailability: string;
  authorizedSignatoryText: string;
  bankNote: string;
  standardTerms: string[];
}

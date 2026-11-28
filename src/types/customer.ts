export type CustomerCategory =
  | 'Commercial'
  | 'Industrial'
  | 'Corporate'
  | 'Healthcare'
  | 'Hospitality'
  | 'Residential'
  | 'Government';

export const CUSTOMER_CATEGORIES: CustomerCategory[] = [
  'Commercial',
  'Industrial',
  'Corporate',
  'Healthcare',
  'Hospitality',
  'Residential',
  'Government',
];

export interface CustomerCrmSummary {
  totalQuotations: number;
  approvedQuotations: number;
  totalInvoiced: number;
  totalPaid: number;
  outstandingBalance: number;
  activeAmcs: number;
  openTickets: number;
  lastInteraction: string | null;
}

export interface Customer {
  id: string;
  name: string;
  category: CustomerCategory | string;
  billingAddress: string;
  shippingAddress: string;
  gstin: string;
  pan: string;
  state: string;
  stateCode: string;
  contactPerson: string;
  designation: string;
  phone: string;
  email: string;
  secondaryContact: string;
  city: string;
  notes: string;
  deletedAt?: string | null;
  crm?: CustomerCrmSummary;
  createdAt: string;
  updatedAt: string;
}

export type CustomerInput = Omit<Customer, 'id' | 'createdAt' | 'updatedAt' | 'crm' | 'deletedAt'>;

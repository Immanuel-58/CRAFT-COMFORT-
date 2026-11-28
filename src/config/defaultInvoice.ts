import { TaxInvoiceData } from '../types/invoice';

/** Clean production initial invoice without hardcoded sample customer details */
export const INITIAL_BLANK_INVOICE: TaxInvoiceData = {
  id: 'inv-init',
  invoiceNumber: '01/CC/2026-27',
  date: new Date().toLocaleDateString('en-GB'),
  poReference: '',
  isInterState: false,
  billedTo: {
    name: '',
    address: '',
    phone: '',
    city: '',
    state: 'Andhra Pradesh',
    stateCode: '37',
    gstin: '',
  },
  shippedTo: {
    name: '',
    address: '',
    phone: '',
    city: '',
    state: 'Andhra Pradesh',
    stateCode: '37',
    gstin: '',
  },
  items: [
    {
      id: 'inv-item-1',
      sNo: 1,
      description: '',
      hsn: '84151010',
      gstRate: 18,
      uom: 'Nos',
      quantity: 1,
      rate: 0,
      amount: 0,
    },
  ],
  authorizedSignatoryText: 'for CRAFTCOMFORT',
};

/** Exact Reference data from invoice.xlsx */
export const SAMPLE_REFERENCE_INVOICE: TaxInvoiceData = {
  id: 'inv-ref-sample',
  invoiceNumber: '53/CC/2026-27',
  date: '27-11-2026',
  poReference: 'PDP-EXPO-26-27-653',
  isInterState: false,
  billedTo: {
    name: 'PATTABHI AGRO FOODS Pvt, Ltd.',
    address: '12-6-112, Vallu Thimmapuram roa, peddapuram - 533437,E.G.Dt.., AP,India.',
    phone: '0884-2326623',
    city: 'Peddapuram',
    state: 'Andhra Pradesh',
    stateCode: '37',
    gstin: '37AADCP7270P2ZP',
  },
  shippedTo: {
    name: 'PATTABHI AGRO FOODS Pvt, Ltd.',
    address: '12-6-112, Vallu Thimmapuram roa, peddapuram - 533437,E.G.Dt.., AP,India.',
    phone: '0884-2326623',
    city: 'Peddapuram',
    state: 'Andhra Pradesh',
    stateCode: '37',
    gstin: '37AADCP7270P2ZP',
  },
  items: [
    {
      id: 'item-ref-1',
      sNo: 1,
      description: 'PLENUM 24G & ASSOCIATED SUPPLY',
      hsn: '998599',
      gstRate: 18,
      uom: 'Nos',
      quantity: 1,
      rate: 204800,
      amount: 204800,
    },
  ],
  authorizedSignatoryText: 'for CRAFTCOMFORT',
};

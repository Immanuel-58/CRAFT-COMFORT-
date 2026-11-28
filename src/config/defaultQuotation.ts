import { QuotationData } from '../types/quotation';

export const STANDARD_QUOTATION_TERMS = [
  'Supply of Genuine Products with Applicable Manufacturer Warranty',
  'Professional Installation & Commissioning by Trained Craft comfort Professionals',
  'Additional Civil, Electrical, or Site-Specific Modifications, If Required, Will Be Charged Separately Based on Actual Requirements',
  'Delivery & Transportation Charges Will Be Applicable as Per Project Location and Scope of Supply',
  'Payment Terms: 100% Advance Against Material Confirmation',
];

export const STANDARD_INSTALLATION_WORKS = [
  { id: 'inst-1', sNo: 1, description: 'Installation Charges per AC', rate: 2000, unit: 'PER UNIT', remarks: 'As per actuals' },
  { id: 'inst-2', sNo: 2, description: 'Outdoor Stand', rate: 950, unit: 'PER UNIT', remarks: 'As per actuals' },
  { id: 'inst-3', sNo: 3, description: 'Electric Power Cables', rate: 180, unit: 'PER METER', remarks: 'As per actuals' },
  { id: 'inst-4', sNo: 4, description: 'Copper Pipe', rate: 1350, unit: 'PER METER', remarks: 'As per actuals' },
  { id: 'inst-5', sNo: 5, description: 'Drain Pipes with Insultaion Tapes', rate: 250, unit: 'PER METER', remarks: 'As per actuals' },
];

/** Clean production initial state without hardcoded customer sample details */
export const INITIAL_BLANK_QUOTATION: QuotationData = {
  id: 'quot-init',
  quotationNumber: 'CC 26-27/001',
  date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(),
  reference: 'Immediate Confirmation',
  paymentTerms: 'Advance 100% for goods',
  customer: {
    name: '',
    attention: '',
    phone: '',
    city: '',
    address: '',
    gstin: '',
  },
  introText: 'Dear sir,\nWe are pleased to submit our quotation for your review and consideration. We look forward to the opportunity of working with you and delivering reliable, high-quality HVAC solutions tailored to your requirements.',
  equipmentItems: [
    {
      id: 'eq-1',
      sNo: 1,
      description: '',
      quantity: 1,
      price: 0,
      specialPrice: 0,
      amount: 0,
    },
  ],
  gstInclusiveRate: 18,
  installationItems: STANDARD_INSTALLATION_WORKS,
  stockAvailability: 'Stock: As per availability',
  authorizedSignatoryText: 'for CRAFT COMFORT HVAC Solutions',
  bankNote: 'Note: Please use the above account details for all payment transfers. Kindly share the UTR / transaction reference after payment.',
  standardTerms: STANDARD_QUOTATION_TERMS,
};

/** Exact Reference data from craft comfort project.xlsx / BUJJIGARU 3.xlsx for testing and verification */
export const SAMPLE_REFERENCE_QUOTATION: QuotationData = {
  id: 'quot-ref-sample',
  quotationNumber: 'CC 26-27/001',
  date: '26TH NOV 26',
  reference: 'Immediate Confirmation',
  paymentTerms: 'Advance 100% for goods',
  customer: {
    name: 'RAJENDRA PRASAD NARLA',
    attention: '',
    phone: '9502270001',
    city: 'VIJAYAWADA',
    address: 'VIJAYAWADA',
    gstin: '',
  },
  introText: 'Dear sir,\nWe are pleased to submit our quotation for your review and consideration. We look forward to the opportunity of working with you and delivering reliable, high-quality HVAC solutions tailored to your requirements.',
  equipmentItems: [
    {
      id: 'eq-ref-1',
      sNo: 1,
      description: '(MSY-GZ26VF-DA1/2.2 TR INV 201 FV',
      quantity: 1,
      price: 87900,
      specialPrice: 87900,
      amount: 87900,
    },
    {
      id: 'eq-ref-2',
      sNo: 2,
      description: '(MSY-GZ18VF-DA1/1.5 TR INV 201 FV',
      quantity: 1,
      price: 59200,
      specialPrice: 59200,
      amount: 59200,
    },
  ],
  gstInclusiveRate: 18,
  installationItems: STANDARD_INSTALLATION_WORKS,
  stockAvailability: 'Stock: As per availability',
  authorizedSignatoryText: 'for CRAFT COMFORT HVAC Solutions',
  bankNote: 'Note: Please use the above account details for all payment transfers. Kindly share the UTR / transaction reference after payment.',
  standardTerms: STANDARD_QUOTATION_TERMS,
};

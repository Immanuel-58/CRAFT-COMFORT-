import { AmcData } from '../types/amc';

export const STANDARD_AMC_SCOPE = [
  'The System will be checked for its proper functioning. Any defects, if found will be rectified within the stipulated time. All defective spares shall be repaired / replaced as and when required during the contract. Any consumable like oil, Refrigerant will also be supplied whenever necessary.',
  'Indoor unit filters will be inspected and cleaned as per schedule.',
  'Indoor/Outdoor unit heat exchanger will be inspected and cleaned as per the schedule.',
  'All functional parts are covered under this contract.',
  'Any number of Breakdown calls pertains to the refrigeration equipment irrespective of the nature of call will be attended under this contract.',
];

export const STANDARD_AMC_EXCLUSIONS = [
  'Any replacement, modification of the unit, shifting of unit will not be a part of Contract.',
  'Repairing/Replacement of Remote controller is not covered under this contract.',
  'Repairs due to corrosion.',
  'Electrical cabling, Cable trey, Electrical Switch boards & Strip heaters HRC fuse etc.',
  'Ducting, Insulation, False ceiling work, denting & painting are the exclusions.',
  'Air filters, Canvas connection, drain tray with insulation when it is corroded.',
  'Any other items (Heat Exchanger, Plastic Parts, Panel, Cabinet etc.) which is not specifically spelt out under our scope of work.',
  'The Contract price does not include any of the above items however it can be carried out under a separate deal.',
];

export const STANDARD_AMC_ABNORMAL_USAGE = [
  'Failure of equipment due to supply voltage beyond permitted range, phase unbalance, single phasing or fluctuating voltage or defects in your electrical installation, or abnormal usage or usage other than the equipment is originally designed for, misuse or due to atmospheric or due to action of hard / contaminated water, is not covered by this contract.',
  'Tampering with or repairs on the equipment at any time and under any circumstances whatsoever by anyone with exception of our authorised representative will render the contract null and void, without prejudice to our other rights.',
  'All failure resulting from the above will be rectified only on additional charge basis and shall be excluded from Clause 3 (scope of work) of said contract.',
];

export const STANDARD_AMC_LIABILITY = [
  'MEI / CRAFT COMFORT will not be liable for any consequential losses whatsoever direct or indirect arising out of or connected with the contract. MEI will also not be liable for damage or destruction of any part or part of the equipment which may occur during the process or handling unless it is proved by you that the same was owing to any wrongful act or negligence on the part of our servicemen.',
  'Demand of services other than usual scheduled maintenance due to wrong usage, poor or dirty surrounding and dusty atmosphere shall be taken up on additional cost basis on mutual agreement.',
  'No Litigation: There is no actual or threatened litigation: (a) that affects its ability to comply with this Agreement, or (b) concerning the Services.',
];

function getDefaultAmcDates() {
  const start = new Date();
  const end = new Date(start);
  end.setFullYear(end.getFullYear() + 1);
  end.setDate(end.getDate() - 1);

  const fmtLong = (d: Date) =>
    d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = (d: Date) => d.toLocaleDateString('en-GB').replace(/\//g, '-');

  return {
    todayShort: fmtShort(start),
    todayDot: fmtShort(start).replace(/-/g, '.'),
    effectiveFrom: fmtLong(start),
    validTill: fmtLong(end),
  };
}

const defaultDates = getDefaultAmcDates();

/** Clean production initial AMC without hardcoded sample customer details */
export const INITIAL_BLANK_AMC: AmcData = {
  id: 'amc-init',
  amcNumber: 'CC-AMC-26-27/001',
  date: defaultDates.todayShort,
  customerId: undefined,
  customer: {
    name: '',
    address: '',
    phone: '',
    city: '',
    state: 'Andhra Pradesh',
    stateCode: '37',
    gstin: '',
  },
  subject: 'ANNUAL MAINTENANCE CONTRACT FOR AIRCONDITIONING SYSTEM',
  preamble: `We thank you for giving us the opportunity to serve you and hope that you are satisfied with the performance of the equipment installed at your premises during the usage. Further, this is to bring to your kind notice that the warranty of the equipment has expired which was 24 months from the date of installation. In order to keep the system’s efficiency, we undertake Annual Maintenance Contract for the product/systems under nominal charges, which facilitates the customer to enjoy trouble-free & bounded services.\n\nWith anticipation, we are pleased to forward our AMC prices as below: -`,
  pricingItems: [
    {
      id: 'amc-price-1',
      sNo: 1,
      description: '',
      typeOfContract: 'COMP',
      pricePerUnit: 0,
      unitLabel: 'Per HP',
      quantity: 1,
      amount: 0,
    },
  ],
  gstRate: 18,
  paymentTerms: '100% of the Contract value including taxes, in advance by RTGS/NEFT to CRAFT COMFORT – ICICI Bank, Main Road, Kakinada- 533001. A/c.No.028005001850 – IFSC Code – ICIC0000280',
  inspectionNote: 'Please Note: The system must be in good running condition before entering into the contract. In case, if any repair demand arise, the Refrigeration system will go through the inspection formality and all repair works will be carried out on chargeable basis.',

  agreementDate: defaultDates.todayDot,
  effectiveFrom: defaultDates.effectiveFrom,
  validTill: defaultDates.validTill,
  validityPeriodText: 'valid for the period of one year.',
  renewalNoticeDays: 30,
  serviceFrequencyText: 'Air-conditioning System (ODU’s & IDU’s) will be serviced 4 times during the contract on Half Yearly basis.',
  businessHoursText: 'Services will be provided during the Business Days/Hours i.e. Monday to Friday 9 A.M. to 5.30 P.M.',
  scopeOfWork: STANDARD_AMC_SCOPE,
  exclusions: STANDARD_AMC_EXCLUSIONS,
  abnormalUsageTerms: STANDARD_AMC_ABNORMAL_USAGE,
  limitationOfLiabilityTerms: STANDARD_AMC_LIABILITY,
  terminationClause: 'If either party breaches any provision contained in this Agreement and the breach is not cured within thirty (30) days after the breaching party receives notice of the breach from the non-breaching party, may then deliver a second notice to the breaching party immediately terminating this Agreement.',
  arbitrationClause: 'In the event of any dispute or difference arising out, the same shall be resolved initially by mutual discussion and conciliation but in the event of failure thereof, the same shall be resolved in accordance with “Arbitration and Conciliation Act, 1996” and any subsequent amendments.',
  arbitrationVenue: 'Gurgaon, India',
  termsOfPaymentClause: '100% advance payment in form of DD/Cheque/RTGS in favour of “CRAFT COMFORT, KAKINADA.” ICICI Bank, Main Road, Kakinada- 533001 A/c.No.028005001850 – IFSC Code – ICIC0000280',
  customerSignatoryLabel: 'On behalf of Customer',
};

/** Exact Reference data from AMC Offer _ PATTABHI AGRO 2026 2.docx (accessible ONLY via Load Sample) */
export const SAMPLE_REFERENCE_AMC: AmcData = {
  id: 'amc-ref-sample',
  amcNumber: 'CC-AMC-26-27/001',
  date: '30-11-2026',
  customer: {
    name: 'M/s PATTABHI AGRO FOODS PVT LTD',
    address: 'Valu Thimmapuram Rd, PEDDAPURAM-533437',
    phone: '0884-2326623',
    city: 'PEDDAPURAM',
    state: 'Andhra Pradesh',
    stateCode: '37',
    gstin: '37AADCP7270P2ZP',
  },
  subject: 'ANNUAL MAINTENANCE CONTRACT FOR THE YEAR 2026-27, MITSUBISHI ELECTRIC VRF AIRCONDITIONING SYSTEM',
  preamble: `We, Mitsubishi Electric India Pvt. Ltd. (hereinafter referred to as ‘MEI’) thank you for given us the opportunity to serve you and hope that you are satisfied with the performance of the equipment installed at your premises during the usage. Further, this is to bring to your kind notice that the warranty of the equipment is expired which was 24 months from the date of installation .In order to keep the system’s efficiency, MEI do under takes Annual Maintenance contract for the product/systems under very nominal charges, which facilitates the customer to enjoy the trouble free & bounded services.\n\nWith anticipation, we are pleased to forward our AMC prices as below: -`,
  pricingItems: [
    {
      id: 'amc-ref-1',
      sNo: 1,
      description: '230 HP',
      typeOfContract: 'COMP',
      pricePerUnit: 3600,
      unitLabel: 'Per HP',
      quantity: 230,
      amount: 828000,
    },
  ],
  gstRate: 18,
  paymentTerms: '100% of the Contract value including taxes, in advance by RTGS/NEFT to CRAFT COMFORT – ICICI Bank, Main Road, Kakinada- 533001. A/c.No.028005001850 – IFSC Code – ICIC0000280',
  inspectionNote: 'Please Note: The system must be in good running condition before entering into the contract. In case, if any repair demand arise, the Refrigeration system will go through the inspection formality and all repair works will be carried out on chargeable basis.',

  agreementDate: '30.11.2026',
  effectiveFrom: '30th November 2026',
  validTill: '29th November 2027',
  validityPeriodText: 'valid for the period of one year.',
  renewalNoticeDays: 30,
  serviceFrequencyText: 'Air-conditioning System (ODU’s & IDU’s) will be serviced 4 times during the contract on Half Yearly basis.',
  businessHoursText: 'Services will be provided during the Business Days/Hours i.e. Monday to Friday 9 A.M. to 5.30 P.M.',
  scopeOfWork: STANDARD_AMC_SCOPE,
  exclusions: STANDARD_AMC_EXCLUSIONS,
  abnormalUsageTerms: STANDARD_AMC_ABNORMAL_USAGE,
  limitationOfLiabilityTerms: STANDARD_AMC_LIABILITY,
  terminationClause: 'If either party breaches any provision contained in this Agreement and the breach is not cured within thirty (30) days after the breaching party receives notice of the breach from the non-breaching party, may then deliver a second notice to the breaching party immediately terminating this Agreement.',
  arbitrationClause: 'In the event of any dispute or difference arising out, the same shall be resolved initially by mutual discussion and conciliation but in the event of failure thereof, the same shall be resolved in accordance with “Arbitration and Conciliation Act, 1996” and any subsequent amendments.',
  arbitrationVenue: 'Gurgaon, India',
  termsOfPaymentClause: '100% advance payment in form of DD/Cheque/RTGS in favour of “CRAFT COMFORT, KAKINADA.” ICICI Bank, Main Road, Kakinada- 533001 A/c.No.028005001850 – IFSC Code – ICIC0000280',
  customerSignatoryLabel: 'On behalf of Customer',
};

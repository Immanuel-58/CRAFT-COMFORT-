export interface BankAccountDetails {
  beneficiaryName: string;
  bankName: string;
  accountType: string;
  accountNumber: string;
  ifscCode: string;
  branchAddress: string;
}

export interface CompanyBranding {
  mitsubishiLogoUrl: string;
  stampImageUrl: string;
  signatureImageUrl?: string;
  showStamp: boolean;
  showMitsubishiLogo: boolean;
  authorizedSignatoryLabel: string;
}

export interface CompanyProfile {
  name: string;
  legalEntityName: string;
  divisionSubtitle: string;
  serviceDescription: string;
  address: string;
  phone: string;
  email?: string;
  gstin: string;
  pan?: string;
  state: string;
  stateCode: string;
  documentFooter?: string;
  signatureDetails?: string;
  bankDetails: BankAccountDetails;
  branding: CompanyBranding;
}

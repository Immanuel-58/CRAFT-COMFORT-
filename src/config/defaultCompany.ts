import { CompanyProfile } from '../types/company';

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  name: 'CRAFT COMFORT',
  legalEntityName: 'CRAFT COMFORT HVAC Solutions',
  divisionSubtitle: 'HVAC Solutions, Air Conditioning, Ventilation System, Fresh Air/Exhaust Systems',
  serviceDescription: 'Supply, Installation & Commissioning of Air Conditioning Systems',
  address: '09-07-4/2, MD ALI Street, Gandhi nagar, KAKINADA-533004 KAKINADA.Dt.',
  phone: '9849562336',
  email: 'craftcomfort.kakinada@gmail.com',
  gstin: '37AMPPP7762B1ZM',
  state: 'Andhra Pradesh',
  stateCode: '37',
  bankDetails: {
    beneficiaryName: 'CRAFT COMFORT',
    bankName: 'ICICI Bank, KAKINADA',
    accountType: 'Current Account',
    accountNumber: '028005001850',
    ifscCode: 'ICIC0000280',
    branchAddress: 'Suryarao peta, KAKINADA',
  },
  branding: {
    mitsubishiLogoUrl: '/assets/mitsubishi_logo_xl.png',
    stampImageUrl: '/assets/craft_comfort_stamp.png',
    showStamp: true,
    showMitsubishiLogo: true,
    authorizedSignatoryLabel: 'for CRAFT COMFORT HVAC Solutions',
  },
};

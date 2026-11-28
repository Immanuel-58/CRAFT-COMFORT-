import React, { useEffect, useState } from 'react';
import { CompanyProfile } from '../../types/company';
import { X, Building2, Landmark, Stamp, Check, RotateCcw, Upload, Info } from 'lucide-react';
import { DEFAULT_COMPANY_PROFILE } from '../../config/defaultCompany';

interface CompanySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: CompanyProfile;
  onSave: (updated: CompanyProfile) => void;
}

export const CompanySettingsModal: React.FC<CompanySettingsModalProps> = ({
  isOpen,
  onClose,
  company,
  onSave,
}) => {
  const [formData, setFormData] = useState<CompanyProfile>(company);
  const [activeTab, setActiveTab] = useState<'general' | 'bank' | 'branding'>('general');

  useEffect(() => {
    if (isOpen) {
      setFormData(company);
    }
  }, [isOpen, company]);

  if (!isOpen) return null;

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'stampImageUrl' | 'mitsubishiLogoUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      window.alert('Please choose an image smaller than 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormData(prev => ({
          ...prev,
          branding: { ...prev.branding, [field]: reader.result as string },
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    onSave(formData);
    onClose();
  };

  const handleReset = () => {
    if (window.confirm('Reset company settings to official Craft Comfort reference defaults?')) {
      setFormData(DEFAULT_COMPANY_PROFILE);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto no-print">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-base font-bold">Company Profile & Banking Settings</h2>
              <p className="text-xs text-slate-400">Official business identity preserved across all documents</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6">
          <button
            onClick={() => setActiveTab('general')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'general'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-4 h-4" />
            General & Tax Details
          </button>
          <button
            onClick={() => setActiveTab('bank')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'bank'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Landmark className="w-4 h-4" />
            Bank & Account Details
          </button>
          <button
            onClick={() => setActiveTab('branding')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'branding'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Stamp className="w-4 h-4" />
            Logos & Stamp Seal
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 max-h-[60vh] overflow-y-auto space-y-4 text-sm text-slate-700">
          <div className="flex items-start gap-2 p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
            <span>
              Changes apply to <strong>future documents</strong>. Already issued (Sent / Approved / Completed)
              documents retain their frozen historical company snapshot.
            </span>
          </div>
          {activeTab === 'general' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Company Short Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Legal Entity Name</label>
                  <input
                    type="text"
                    value={formData.legalEntityName}
                    onChange={e => setFormData({ ...formData, legalEntityName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Division Subtitle / Specialization</label>
                <input
                  type="text"
                  value={formData.divisionSubtitle}
                  onChange={e => setFormData({ ...formData, divisionSubtitle: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Service Description</label>
                <input
                  type="text"
                  value={formData.serviceDescription}
                  onChange={e => setFormData({ ...formData, serviceDescription: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Registered Address</label>
                <textarea
                  rows={2}
                  value={formData.address}
                  onChange={e => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phone / Mobile</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">State</label>
                  <input
                    type="text"
                    value={formData.state}
                    onChange={e => setFormData({ ...formData, state: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">State Code</label>
                  <input
                    type="text"
                    value={formData.stateCode}
                    onChange={e => setFormData({ ...formData, stateCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Company GSTIN</label>
                  <input
                    type="text"
                    value={formData.gstin}
                    onChange={e => setFormData({ ...formData, gstin: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Company PAN</label>
                  <input
                    type="text"
                    value={formData.pan || ''}
                    onChange={e => setFormData({ ...formData, pan: e.target.value.toUpperCase() })}
                    placeholder="e.g. AAJFC1234D"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm uppercase font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Default Signatory Label
                  </label>
                  <input
                    type="text"
                    value={formData.signatureDetails || ''}
                    onChange={e => setFormData({ ...formData, signatureDetails: e.target.value })}
                    placeholder="e.g. Authorized Signatory"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Document Footer Text
                  </label>
                  <input
                    type="text"
                    value={formData.documentFooter || ''}
                    onChange={e => setFormData({ ...formData, documentFooter: e.target.value })}
                    placeholder="Optional footer line on new docs"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'bank' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Beneficiary Name</label>
                  <input
                    type="text"
                    value={formData.bankDetails.beneficiaryName}
                    onChange={e =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, beneficiaryName: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={formData.bankDetails.bankName}
                    onChange={e =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, bankName: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Account Number</label>
                  <input
                    type="text"
                    value={formData.bankDetails.accountNumber}
                    onChange={e =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, accountNumber: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">IFSC Code</label>
                  <input
                    type="text"
                    value={formData.bankDetails.ifscCode}
                    onChange={e =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, ifscCode: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Account Type</label>
                  <input
                    type="text"
                    value={formData.bankDetails.accountType}
                    onChange={e =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, accountType: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Branch Address</label>
                  <input
                    type="text"
                    value={formData.bankDetails.branchAddress}
                    onChange={e =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, branchAddress: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'branding' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                <div>
                  <p className="font-semibold text-slate-900 text-sm">Craft Comfort Seal / Stamp</p>
                  <p className="text-xs text-slate-500">Official circular stamp extracted from reference document</p>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={formData.branding.stampImageUrl}
                    alt="Stamp Preview"
                    className="w-12 h-12 object-contain"
                  />
                  <label className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer">
                    <Upload className="w-3 h-3" /> Upload
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e => handleImageUpload(e, 'stampImageUrl')}
                      className="hidden"
                    />
                  </label>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.branding.showStamp}
                      onChange={e =>
                        setFormData({
                          ...formData,
                          branding: { ...formData.branding, showStamp: e.target.checked },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                <div>
                  <p className="font-semibold text-slate-900 text-sm">Mitsubishi Electric Branding</p>
                  <p className="text-xs text-slate-500">Official brand partnership logo in document header</p>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={formData.branding.mitsubishiLogoUrl}
                    alt="Logo Preview"
                    className="h-8 object-contain"
                  />
                  <label className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer">
                    <Upload className="w-3 h-3" /> Upload
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e => handleImageUpload(e, 'mitsubishiLogoUrl')}
                      className="hidden"
                    />
                  </label>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.branding.showMitsubishiLogo}
                      onChange={e =>
                        setFormData({
                          ...formData,
                          branding: { ...formData.branding, showMitsubishiLogo: e.target.checked },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-between items-center">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 font-medium py-1.5 px-3 rounded hover:bg-slate-200 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Official Defaults
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
            >
              <Check className="w-4 h-4" />
              Save Company Profile
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

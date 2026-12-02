import React, { useState, useEffect, useCallback } from 'react';
import type { AuthUser } from './types/auth';
import type {
  DashboardMetrics,
  DocumentRevision,
  DocumentStatus,
  DocumentType,
  SavedDocumentRecord,
} from './types/documents';
import type { SystemNotification } from './types/operations';
import type { CompanyProfile } from './types/company';
import type { Customer } from './types/customer';
import type { QuotationData } from './types/quotation';
import type { TaxInvoiceData } from './types/invoice';
import type { AmcData } from './types/amc';
import { DEFAULT_COMPANY_PROFILE } from './config/defaultCompany';
import { INITIAL_BLANK_QUOTATION, SAMPLE_REFERENCE_QUOTATION } from './config/defaultQuotation';
import { INITIAL_BLANK_INVOICE, SAMPLE_REFERENCE_INVOICE } from './config/defaultInvoice';
import { INITIAL_BLANK_AMC, SAMPLE_REFERENCE_AMC } from './config/defaultAmc';
import { LoginScreen } from './components/auth/LoginScreen';
import { ChangePasswordModal } from './components/auth/ChangePasswordModal';
import { Navbar, AppSection } from './components/common/Navbar';
import { NotificationCenter } from './components/common/NotificationCenter';
import { DocumentWorkspace } from './components/layout/DocumentWorkspace';
import { CompanySettingsModal } from './components/common/CompanySettingsModal';
import { DashboardView } from './components/dashboard/DashboardView';
import { CustomerManagementView } from './components/customers/CustomerManagementView';
import { AmcOperationsView } from './components/amc/AmcOperationsView';
import { ServiceTicketsView } from './components/service/ServiceTicketsView';
import { InventoryView } from './components/inventory/InventoryView';
import { ReportsView } from './components/reports/ReportsView';
import { AdminPanelView } from './components/admin/AdminPanelView';
import { PaymentsModal } from './components/finance/PaymentsModal';
import { AdjustmentNoteModal } from './components/finance/AdjustmentNoteModal';
import { triggerPrint } from './utils/printUtils';
import { calculateAmcTotals } from './utils/calculations';
import { api } from './services/api';

const STORAGE_KEYS = {
  ACTIVE_SECTION: 'craft_comfort_active_section',
  ACTIVE_TYPE: 'craft_comfort_active_type',
  COMPANY: 'craft_comfort_company_profile',
  QUOTATION: 'craft_comfort_quotation_data',
  INVOICE: 'craft_comfort_invoice_data',
  AMC: 'craft_comfort_amc_data',
};

function loadDraftWithoutSample<T extends { id?: string }>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return fallback;
    const parsed = JSON.parse(saved) as T;
    if (parsed?.id && String(parsed.id).endsWith('-ref-sample')) {
      return fallback;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  const [authChecked, setAuthChecked] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [changePwdOpen, setChangePwdOpen] = useState(false);

  const [activeSection, setActiveSection] = useState<AppSection>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_SECTION);
    return (saved as AppSection) || 'dashboard';
  });

  const [activeType, setActiveType] = useState<DocumentType>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_TYPE);
    return (saved as DocumentType) || 'quotation';
  });

  const [company, setCompany] = useState<CompanyProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.COMPANY);
      return saved ? JSON.parse(saved) : DEFAULT_COMPANY_PROFILE;
    } catch {
      return DEFAULT_COMPANY_PROFILE;
    }
  });

  const [quotation, setQuotation] = useState<QuotationData>(() =>
    loadDraftWithoutSample(STORAGE_KEYS.QUOTATION, INITIAL_BLANK_QUOTATION)
  );
  const [invoice, setInvoice] = useState<TaxInvoiceData>(() =>
    loadDraftWithoutSample(STORAGE_KEYS.INVOICE, INITIAL_BLANK_INVOICE)
  );
  const [amc, setAmc] = useState<AmcData>(() =>
    loadDraftWithoutSample(STORAGE_KEYS.AMC, INITIAL_BLANK_AMC)
  );

  const [savedDocIds, setSavedDocIds] = useState<Record<DocumentType, string | null>>({
    quotation: null,
    invoice: null,
    amc: null,
  });
  const [savedRecords, setSavedRecords] = useState<Record<DocumentType, SavedDocumentRecord | null>>({
    quotation: null,
    invoice: null,
    amc: null,
  });
  const [docRevisions, setDocRevisions] = useState<Record<DocumentType, DocumentRevision[]>>({
    quotation: [],
    invoice: [],
    amc: [],
  });
  const [docStatuses, setDocStatuses] = useState<Record<DocumentType, DocumentStatus>>({
    quotation: 'Draft',
    invoice: 'Draft',
    amc: 'Draft',
  });

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [documents, setDocuments] = useState<SavedDocumentRecord[]>([]);
  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetrics | null>(null);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const [viewMode, setViewMode] = useState<'split' | 'preview' | 'editor'>('split');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [paymentsModalInvoice, setPaymentsModalInvoice] = useState<SavedDocumentRecord | null>(null);
  const [adjustmentsModalInvoice, setAdjustmentsModalInvoice] = useState<SavedDocumentRecord | null>(
    null
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const currentDocPayload =
    activeType === 'quotation' ? quotation : activeType === 'invoice' ? invoice : amc;
  const savedSnapshotJson = savedRecords[activeType]
    ? JSON.stringify(savedRecords[activeType]!.data)
    : null;
  const hasUnsavedChanges = savedSnapshotJson
    ? savedSnapshotJson !== JSON.stringify(currentDocPayload)
    : Boolean(
        activeType === 'quotation'
          ? quotation.customer.name || quotation.equipmentItems.some(i => i.description)
          : activeType === 'invoice'
          ? invoice.billedTo.name || invoice.items.some(i => i.description)
          : amc.customer.name
      );

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && authUser) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges, authUser]);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!authUser) return;
    try {
      const res = await api.listNotifications();
      setNotifications(res.notifications);
      setUnreadNotifications(res.unreadCount);
    } catch {
      // ignore transient errors
    }
  }, [authUser]);

  const refreshCustomers = useCallback(async () => {
    if (!authUser) return;
    try {
      const list = await api.listCustomers();
      setCustomers(list);
    } catch (err) {
      console.error('Failed to load customers:', err);
    }
  }, [authUser]);

  const refreshDocumentsAndDashboard = useCallback(async () => {
    if (!authUser) return;
    try {
      const [docsList, metrics, notifRes] = await Promise.all([
        api.listDocuments(),
        api.getDashboardMetrics(),
        api.listNotifications(),
      ]);
      setDocuments(docsList);
      setDashboardMetrics(metrics);
      setNotifications(notifRes.notifications);
      setUnreadNotifications(notifRes.unreadCount);
    } catch (err) {
      console.error('Failed to load dashboard/documents:', err);
    }
  }, [authUser]);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [dbCompany, custList, docsList, metrics, notifRes] = await Promise.all([
        api.getCompany(),
        api.listCustomers(),
        api.listDocuments(),
        api.getDashboardMetrics(),
        api.listNotifications(),
      ]);
      if (dbCompany) setCompany(dbCompany);
      setCustomers(custList);
      setDocuments(docsList);
      setDashboardMetrics(metrics);
      setNotifications(notifRes.notifications);
      setUnreadNotifications(notifRes.unreadCount);
    } catch (err) {
      console.error('Workspace data bootstrap error:', err);
    }
  }, []);

  // Initial Auth Check
  useEffect(() => {
    let mounted = true;
    async function initAuth() {
      try {
        const status = await api.getAuthStatus();
        if (!mounted) return;
        setNeedsSetup(status.needsSetup);
        if (status.authenticated && status.user) {
          setAuthUser(status.user);
        } else {
          setAuthUser(null);
        }
      } catch (err) {
        console.error('Auth status check failed:', err);
      } finally {
        if (mounted) setAuthChecked(true);
      }
    }
    initAuth();
    return () => {
      mounted = false;
    };
  }, []);

  // Load workspace & guard RBAC section whenever authenticated user changes
  useEffect(() => {
    if (!authUser) return;
    if (activeSection === 'admin' && authUser.role !== 'Administrator') {
      setActiveSection('dashboard');
    } else if (
      activeSection === 'reports' &&
      authUser.role !== 'Administrator' &&
      authUser.role !== 'Manager'
    ) {
      setActiveSection('dashboard');
    }
    loadWorkspaceData();
  }, [authUser, loadWorkspaceData]);

  // Persist local non-sample UI drafts
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_SECTION, activeSection);
  }, [activeSection]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_TYPE, activeType);
  }, [activeType]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.COMPANY, JSON.stringify(company));
  }, [company]);

  useEffect(() => {
    if (!String(quotation.id).endsWith('-ref-sample')) {
      localStorage.setItem(STORAGE_KEYS.QUOTATION, JSON.stringify(quotation));
    }
  }, [quotation]);

  useEffect(() => {
    if (!String(invoice.id).endsWith('-ref-sample')) {
      localStorage.setItem(STORAGE_KEYS.INVOICE, JSON.stringify(invoice));
    }
  }, [invoice]);

  useEffect(() => {
    if (!String(amc.id).endsWith('-ref-sample')) {
      localStorage.setItem(STORAGE_KEYS.AMC, JSON.stringify(amc));
    }
  }, [amc]);

  const handleSaveCompany = async (updated: CompanyProfile) => {
    if (authUser?.role !== 'Administrator') {
      showToast('Only Administrators can update company settings.', 'err');
      return;
    }
    setCompany(updated);
    try {
      await api.saveCompany(updated);
      await refreshNotifications();
      showToast('Company profile saved for future documents.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save company profile.', 'err');
    }
  };

  const handleCreateNewDocument = async (type: DocumentType, customer?: Customer) => {
    let nextNumber =
      type === 'quotation'
        ? 'CC 26-27/001'
        : type === 'invoice'
        ? '01/CC/2026-27'
        : 'CC-AMC-26-27/001';
    try {
      const seq = await api.getNextDocumentNumber(type);
      nextNumber = seq.documentNumber;
    } catch {
      // ignore fallback
    }

    if (type === 'quotation') {
      setQuotation({
        ...INITIAL_BLANK_QUOTATION,
        id: `quot-${Date.now()}`,
        quotationNumber: nextNumber,
        revisionNumber: 1,
        customerId: customer?.id,
        customer: customer
          ? {
              name: customer.name,
              attention: customer.contactPerson,
              phone: customer.phone,
              city: customer.city,
              address: customer.billingAddress || customer.shippingAddress,
              gstin: customer.gstin,
              state: customer.state,
              stateCode: customer.stateCode,
            }
          : INITIAL_BLANK_QUOTATION.customer,
      });
    } else if (type === 'invoice') {
      const isDiffState = Boolean(
        customer?.stateCode &&
          company.stateCode &&
          customer.stateCode.trim() !== company.stateCode.trim()
      );
      setInvoice({
        ...INITIAL_BLANK_INVOICE,
        id: `inv-${Date.now()}`,
        invoiceNumber: nextNumber,
        customerId: customer?.id,
        isInterState: isDiffState,
        billedTo: customer
          ? {
              name: customer.name,
              address: customer.billingAddress,
              phone: customer.phone,
              city: customer.city,
              state: customer.state,
              stateCode: customer.stateCode,
              gstin: customer.gstin,
            }
          : INITIAL_BLANK_INVOICE.billedTo,
        shippedTo: customer
          ? {
              name: customer.name,
              address: customer.shippingAddress || customer.billingAddress,
              phone: customer.phone,
              city: customer.city,
              state: customer.state,
              stateCode: customer.stateCode,
              gstin: customer.gstin,
            }
          : INITIAL_BLANK_INVOICE.shippedTo,
      });
    } else {
      setAmc({
        ...INITIAL_BLANK_AMC,
        id: `amc-${Date.now()}`,
        amcNumber: nextNumber,
        customerId: customer?.id,
        customer: customer
          ? {
              name: customer.name,
              address: customer.shippingAddress || customer.billingAddress,
              phone: customer.phone,
              city: customer.city,
              state: customer.state,
              stateCode: customer.stateCode,
              gstin: customer.gstin,
            }
          : INITIAL_BLANK_AMC.customer,
        customerSignatoryLabel: customer ? `On behalf of ${customer.name}` : 'On behalf of Customer',
      });
    }

    setSavedDocIds(prev => ({ ...prev, [type]: null }));
    setSavedRecords(prev => ({ ...prev, [type]: null }));
    setDocRevisions(prev => ({ ...prev, [type]: [] }));
    setDocStatuses(prev => ({ ...prev, [type]: 'Draft' }));
    setActiveType(type);
    setActiveSection('document');
    setViewMode('split');
  };

  const handleLoadReferenceSample = () => {
    setSavedDocIds(prev => ({ ...prev, [activeType]: null }));
    setSavedRecords(prev => ({ ...prev, [activeType]: null }));
    setDocRevisions(prev => ({ ...prev, [activeType]: [] }));
    setDocStatuses(prev => ({ ...prev, [activeType]: 'Draft' }));
    if (activeType === 'quotation') setQuotation(SAMPLE_REFERENCE_QUOTATION);
    else if (activeType === 'invoice') setInvoice(SAMPLE_REFERENCE_INVOICE);
    else setAmc(SAMPLE_REFERENCE_AMC);
    showToast('Loaded reference sample template (preview only — not saved to DB).');
  };

  const handleResetCurrent = async () => {
    if (!window.confirm('Start a new blank document with a fresh sequence number?')) return;
    await handleCreateNewDocument(activeType);
  };

  const handleSaveDocument = async () => {
    const currentData =
      activeType === 'quotation' ? quotation : activeType === 'invoice' ? invoice : amc;
    const docNum =
      activeType === 'quotation'
        ? quotation.quotationNumber
        : activeType === 'invoice'
        ? invoice.invoiceNumber
        : amc.amcNumber;
    if (!String(docNum || '').trim()) {
      showToast('Document number is required before saving.', 'err');
      return;
    }

    const currentId = savedDocIds[activeType];
    const currentStatus = docStatuses[activeType];
    const expectedUpdatedAt = savedRecords[activeType]?.updatedAt;

    setIsSaving(true);
    try {
      const savedRecord = currentId
        ? await api.updateDocument(
            currentId,
            activeType,
            currentData,
            currentStatus,
            undefined,
            expectedUpdatedAt
          )
        : await api.createDocument(activeType, currentData, currentStatus);

      if (activeType === 'quotation' && String(quotation.id).endsWith('-ref-sample')) {
        setQuotation({ ...quotation, id: savedRecord.id });
      } else if (activeType === 'invoice' && String(invoice.id).endsWith('-ref-sample')) {
        setInvoice({ ...invoice, id: savedRecord.id });
      } else if (activeType === 'amc' && String(amc.id).endsWith('-ref-sample')) {
        setAmc({ ...amc, id: savedRecord.id });
      }

      setSavedDocIds(prev => ({ ...prev, [activeType]: savedRecord.id }));
      setSavedRecords(prev => ({ ...prev, [activeType]: savedRecord }));
      setDocStatuses(prev => ({ ...prev, [activeType]: savedRecord.status }));
      try {
        const detail = await api.getDocument(savedRecord.id);
        setDocRevisions(prev => ({ ...prev, [activeType]: detail.revisions || [] }));
      } catch {
        // ignore
      }
      await refreshDocumentsAndDashboard();
      showToast(`${savedRecord.documentNumber} saved (${savedRecord.status}).`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save document.', 'err');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAsNewDocument = async () => {
    setIsSaving(true);
    try {
      const seq = await api.getNextDocumentNumber(activeType);
      const nextNum = seq.documentNumber;
      let nextData: any;
      if (activeType === 'quotation') {
        nextData = { ...quotation, id: `quot-${Date.now()}`, quotationNumber: nextNum, revisionNumber: 1 };
        setQuotation(nextData);
      } else if (activeType === 'invoice') {
        nextData = { ...invoice, id: `inv-${Date.now()}`, invoiceNumber: nextNum };
        setInvoice(nextData);
      } else {
        nextData = { ...amc, id: `amc-${Date.now()}`, amcNumber: nextNum };
        setAmc(nextData);
      }
      const savedRecord = await api.createDocument(activeType, nextData, 'Draft');
      setSavedDocIds(prev => ({ ...prev, [activeType]: savedRecord.id }));
      setSavedRecords(prev => ({ ...prev, [activeType]: savedRecord }));
      setDocStatuses(prev => ({ ...prev, [activeType]: savedRecord.status }));
      setDocRevisions(prev => ({ ...prev, [activeType]: [] }));
      await refreshDocumentsAndDashboard();
      showToast(`Saved as new document: ${savedRecord.documentNumber}`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save as new document.', 'err');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicateCurrentDocument = async () => {
    const currentId = savedDocIds[activeType];
    if (!currentId) return;
    setIsSaving(true);
    try {
      const dup = await api.duplicateDocument(currentId);
      await refreshDocumentsAndDashboard();
      handleOpenSavedDocument(dup, 'split');
      showToast(`Duplicated as ${dup.documentNumber}.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to duplicate document.', 'err');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveRevision = async (changeSummary: string) => {
    const currentId = savedDocIds[activeType];
    if (!currentId) return;
    const currentData =
      activeType === 'quotation' ? quotation : activeType === 'invoice' ? invoice : amc;

    setIsSaving(true);
    try {
      const updated = await api.reviseDocument(currentId, activeType, currentData, changeSummary);
      if (activeType === 'quotation') {
        setQuotation({ ...quotation, revisionNumber: updated.revisionNumber });
      }
      setSavedRecords(prev => ({ ...prev, [activeType]: updated }));
      const detail = await api.getDocument(currentId);
      setDocRevisions(prev => ({ ...prev, [activeType]: detail.revisions || [] }));
      await refreshDocumentsAndDashboard();
      showToast(`Saved Revision ${updated.revisionNumber} of ${updated.documentNumber}.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to create revision.', 'err');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadRevisionIntoEditor = (rev: DocumentRevision) => {
    if (activeType === 'quotation') setQuotation(rev.data as QuotationData);
    else if (activeType === 'invoice') setInvoice(rev.data as TaxInvoiceData);
    else setAmc(rev.data as AmcData);
    showToast(`Loaded Revision ${rev.revisionNumber} into editor. Click Update to persist.`);
  };

  const handleOpenSavedDocument = (
    doc: SavedDocumentRecord,
    mode: 'split' | 'preview' = 'split'
  ) => {
    if (doc.documentType === 'quotation') setQuotation(doc.data as QuotationData);
    else if (doc.documentType === 'invoice') setInvoice(doc.data as TaxInvoiceData);
    else setAmc(doc.data as AmcData);

    setSavedDocIds(prev => ({ ...prev, [doc.documentType]: doc.id }));
    setSavedRecords(prev => ({ ...prev, [doc.documentType]: doc }));
    setDocStatuses(prev => ({ ...prev, [doc.documentType]: doc.status }));
    setActiveType(doc.documentType);
    setViewMode(mode);
    setActiveSection('document');

    api
      .getDocument(doc.id)
      .then(detail => {
        setSavedRecords(prev => ({ ...prev, [doc.documentType]: detail.document }));
        setDocRevisions(prev => ({ ...prev, [doc.documentType]: detail.revisions || [] }));
      })
      .catch(() => {});
  };

  const handleConvertQuotation = async (quoteIdOrRecord: string | SavedDocumentRecord) => {
    const qId = typeof quoteIdOrRecord === 'string' ? quoteIdOrRecord : quoteIdOrRecord.id;
    setIsSaving(true);
    try {
      const createdInvoice = await api.convertQuotationToInvoice(qId);
      await refreshDocumentsAndDashboard();
      handleOpenSavedDocument(createdInvoice, 'split');
      showToast(`Converted to Tax Invoice ${createdInvoice.documentNumber}.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to convert quotation.', 'err');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateAmcContractFromDoc = async () => {
    const saved = savedRecords.amc;
    const amcTotals = calculateAmcTotals(amc);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const nextYearIso = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      const created = await api.createAmcContract({
        documentId: saved?.id || null,
        customerId: amc.customerId || null,
        customerName: amc.customer.name || 'Customer',
        equipmentDetails:
          amc.pricingItems.map(i => `${i.description} (${i.typeOfContract})`).join('; ') ||
          amc.subject,
        equipmentLocation: amc.customer.address || '',
        capacityLabel: `${amcTotals.totalHpQuantity} Units`,
        serialNumbers: '',
        startDate: todayIso,
        expiryDate: nextYearIso,
        contractValue: amcTotals.subtotal,
        gstAmount: amcTotals.gstAmount,
        totalValue: amcTotals.grandTotal,
        paymentTerms: amc.paymentTerms,
        status: 'Active',
        visitsCount: 4,
      });
      await refreshDocumentsAndDashboard();
      setActiveSection('amc_ops');
      showToast(`Activated operational AMC Contract ${created.amcNumber} with 4 scheduled visits.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to activate AMC contract.', 'err');
    }
  };

  const handleDownloadPdf = async () => {
    const currentData =
      activeType === 'quotation' ? quotation : activeType === 'invoice' ? invoice : amc;
    const docNum =
      activeType === 'quotation'
        ? quotation.quotationNumber
        : activeType === 'invoice'
        ? invoice.invoiceNumber
        : amc.amcNumber;

    const effectiveCompany = savedRecords[activeType]?.companySnapshot || company;

    setIsExporting(true);
    try {
      const { exportDocumentToPdf } = await import('./utils/pdfExport');
      const filename = await exportDocumentToPdf({
        documentType: activeType,
        data: currentData,
        company: effectiveCompany,
        documentNumber: docNum,
      });

      const savedId = savedDocIds[activeType];
      if (savedId) {
        await api.logDocumentHistory(savedId, 'exported_pdf', `Downloaded ${filename}`);
        await refreshDocumentsAndDashboard();
      }
      showToast(`PDF downloaded: ${filename}`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to generate PDF.', 'err');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = async () => {
    const effectiveCompany = savedRecords[activeType]?.companySnapshot || company;
    setIsExporting(true);
    try {
      const { exportQuotationToExcel, exportInvoiceToExcel, exportAmcToExcel } = await import(
        './utils/excelExport'
      );
      const filename =
        activeType === 'quotation'
          ? await exportQuotationToExcel(quotation, effectiveCompany)
          : activeType === 'invoice'
          ? await exportInvoiceToExcel(invoice, effectiveCompany)
          : await exportAmcToExcel(amc, effectiveCompany);

      const savedId = savedDocIds[activeType];
      if (savedId) {
        await api.logDocumentHistory(savedId, 'exported_excel', `Exported ${filename}`);
        await refreshDocumentsAndDashboard();
      }
      showToast(`Excel exported: ${filename}`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to generate Excel file.', 'err');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportWord = async () => {
    const effectiveCompany = savedRecords[activeType]?.companySnapshot || company;
    setIsExporting(true);
    try {
      const { exportQuotationToWord, exportInvoiceToWord, exportAmcToWord } = await import(
        './utils/wordExport'
      );
      const filename =
        activeType === 'quotation'
          ? await exportQuotationToWord(quotation, effectiveCompany)
          : activeType === 'invoice'
          ? await exportInvoiceToWord(invoice, effectiveCompany)
          : await exportAmcToWord(amc, effectiveCompany);

      const savedId = savedDocIds[activeType];
      if (savedId) {
        await api.logDocumentHistory(savedId, 'exported_word', `Exported ${filename}`);
        await refreshDocumentsAndDashboard();
      }
      showToast(`Word document downloaded: ${filename}`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to generate Word document.', 'err');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPptx = async () => {
    const effectiveCompany = savedRecords[activeType]?.companySnapshot || company;
    setIsExporting(true);
    try {
      const { exportQuotationToPptx, exportInvoiceToPptx, exportAmcToPptx } = await import(
        './utils/pptxExport'
      );
      const filename =
        activeType === 'quotation'
          ? await exportQuotationToPptx(quotation, effectiveCompany)
          : activeType === 'invoice'
          ? await exportInvoiceToPptx(invoice, effectiveCompany)
          : await exportAmcToPptx(amc, effectiveCompany);

      const savedId = savedDocIds[activeType];
      if (savedId) {
        await api.logDocumentHistory(savedId, 'exported_pptx', `Exported ${filename}`);
        await refreshDocumentsAndDashboard();
      }
      showToast(`PowerPoint downloaded: ${filename}`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to generate PowerPoint presentation.', 'err');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintDocument = () => {
    if (viewMode === 'editor') {
      setViewMode('split');
      setTimeout(() => triggerPrint(), 120);
      return;
    }
    triggerPrint();
  };

  const handleInvoiceFinanceUpdated = async (updatedInvoice: SavedDocumentRecord) => {
    setPaymentsModalInvoice(prev => (prev?.id === updatedInvoice.id ? updatedInvoice : prev));
    setAdjustmentsModalInvoice(prev => (prev?.id === updatedInvoice.id ? updatedInvoice : prev));
    if (savedDocIds.invoice === updatedInvoice.id) {
      setSavedRecords(prev => ({ ...prev, invoice: updatedInvoice }));
    }
    await refreshDocumentsAndDashboard();
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      setAuthUser(null);
      setNeedsSetup(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="h-screen w-screen bg-slate-950 text-white flex items-center justify-center text-sm font-medium">
        Initializing Craft Comfort HVAC Platform...
      </div>
    );
  }

  if (!authUser) {
    return (
      <LoginScreen
        needsSetup={needsSetup}
        onAuthenticated={user => {
          setNeedsSetup(false);
          setAuthUser(user);
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 font-sans print-container-reset">
      <Navbar
        user={authUser}
        activeSection={activeSection}
        onSelectSection={sec => {
          if (sec === 'admin' && authUser.role !== 'Administrator') return;
          if (sec === 'reports' && authUser.role === 'Staff') return;
          setActiveSection(sec);
        }}
        activeType={activeType}
        onSelectType={setActiveType}
        unreadNotifications={unreadNotifications}
        onOpenNotifications={() => {
          refreshNotifications();
          setNotificationsOpen(true);
        }}
        onOpenSettings={() => {
          if (authUser.role === 'Administrator') setIsSettingsOpen(true);
        }}
        onOpenChangePassword={() => setChangePwdOpen(true)}
        onLogout={handleLogout}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold border no-print ${
            toast.kind === 'err'
              ? 'bg-red-900 text-white border-red-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.text}
        </div>
      )}

      {activeSection === 'dashboard' && (
        <DashboardView
          userRole={authUser.role}
          metrics={dashboardMetrics}
          documents={documents}
          company={company}
          onRefreshAll={refreshDocumentsAndDashboard}
          onOpenDocument={handleOpenSavedDocument}
          onCreateNewDocument={type => handleCreateNewDocument(type)}
          onOpenPaymentsModal={inv => setPaymentsModalInvoice(inv)}
          onConvertQuotation={q => handleConvertQuotation(q)}
        />
      )}

      {activeSection === 'customers' && (
        <CustomerManagementView
          userRole={authUser.role}
          customers={customers}
          onRefreshCustomers={refreshCustomers}
          onCreateDocumentForCustomer={(type, cust) => handleCreateNewDocument(type, cust)}
          onOpenDocument={doc => handleOpenSavedDocument(doc, 'split')}
        />
      )}

      {activeSection === 'document' && (
        <DocumentWorkspace
          activeType={activeType}
          userRole={authUser.role}
          quotation={quotation}
          setQuotation={setQuotation}
          invoice={invoice}
          setInvoice={setInvoice}
          amc={amc}
          setAmc={setAmc}
          company={company}
          setCompany={handleSaveCompany}
          customers={customers}
          onCustomerCreated={newCust => {
            setCustomers(prev => [...prev, newCust].sort((a, b) => a.name.localeCompare(b.name)));
            refreshDocumentsAndDashboard();
          }}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          savedDocId={savedDocIds[activeType]}
          savedRecord={savedRecords[activeType]}
          revisions={docRevisions[activeType]}
          docStatus={docStatuses[activeType]}
          hasUnsavedChanges={hasUnsavedChanges}
          onStatusChange={status => setDocStatuses(prev => ({ ...prev, [activeType]: status }))}
          onSaveDocument={handleSaveDocument}
          onSaveAsNewDocument={handleSaveAsNewDocument}
          onDuplicateDocument={handleDuplicateCurrentDocument}
          onSaveRevision={handleSaveRevision}
          onLoadRevisionIntoEditor={handleLoadRevisionIntoEditor}
          onConvertToInvoice={() => {
            if (savedDocIds.quotation) handleConvertQuotation(savedDocIds.quotation);
          }}
          onOpenPayments={() => {
            if (savedRecords.invoice) setPaymentsModalInvoice(savedRecords.invoice);
          }}
          onOpenAdjustments={() => {
            if (savedRecords.invoice) setAdjustmentsModalInvoice(savedRecords.invoice);
          }}
          onCreateAmcContractFromDoc={handleCreateAmcContractFromDoc}
          onDownloadPdf={handleDownloadPdf}
          onExportWord={handleExportWord}
          onExportExcel={handleExportExcel}
          onExportPptx={handleExportPptx}
          onPrint={handlePrintDocument}
          onLoadReference={handleLoadReferenceSample}
          onReset={handleResetCurrent}
          isSaving={isSaving}
          isExporting={isExporting}
        />
      )}

      {activeSection === 'amc_ops' && (
        <AmcOperationsView
          userRole={authUser.role}
          customers={customers}
          onNotify={refreshDocumentsAndDashboard}
        />
      )}

      {activeSection === 'service_calls' && (
        <ServiceTicketsView
          userRole={authUser.role}
          customers={customers}
          company={company}
          onNotify={refreshDocumentsAndDashboard}
        />
      )}

      {activeSection === 'inventory' && (
        <InventoryView userRole={authUser.role} onNotify={refreshDocumentsAndDashboard} />
      )}

      {activeSection === 'reports' && authUser.role !== 'Staff' && (
        <ReportsView customers={customers} company={company} />
      )}

      {activeSection === 'admin' && authUser.role === 'Administrator' && (
        <AdminPanelView currentUser={authUser} onSystemRestored={loadWorkspaceData} />
      )}

      {authUser.role === 'Administrator' && (
        <CompanySettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          company={company}
          onSave={handleSaveCompany}
        />
      )}

      <NotificationCenter
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={notifications}
        unreadCount={unreadNotifications}
        onMarkRead={async id => {
          await api.markNotificationRead(id);
          await refreshNotifications();
        }}
        onMarkAllRead={async () => {
          await api.markAllNotificationsRead();
          await refreshNotifications();
        }}
        onNavigate={(entityType, entityId) => {
          setNotificationsOpen(false);
          if (entityType === 'amc_contract') setActiveSection('amc_ops');
          else if (entityType === 'service_ticket') setActiveSection('service_calls');
          else if (entityType === 'inventory_item') setActiveSection('inventory');
          else if ((entityType === 'quotation' || entityType === 'invoice') && entityId) {
            const match = documents.find(d => d.id === entityId);
            if (match) handleOpenSavedDocument(match, 'split');
            else setActiveSection('dashboard');
          }
        }}
      />

      <PaymentsModal
        isOpen={Boolean(paymentsModalInvoice)}
        invoice={paymentsModalInvoice}
        canDelete={authUser.role === 'Administrator' || authUser.role === 'Manager'}
        onClose={() => setPaymentsModalInvoice(null)}
        onUpdated={handleInvoiceFinanceUpdated}
      />

      <AdjustmentNoteModal
        isOpen={Boolean(adjustmentsModalInvoice)}
        invoice={adjustmentsModalInvoice}
        canManage={authUser.role === 'Administrator' || authUser.role === 'Manager'}
        onClose={() => setAdjustmentsModalInvoice(null)}
        onUpdated={handleInvoiceFinanceUpdated}
      />

      <ChangePasswordModal
        isOpen={changePwdOpen || Boolean(authUser.mustResetPassword)}
        forced={Boolean(authUser.mustResetPassword)}
        username={authUser.username}
        onClose={() => setChangePwdOpen(false)}
        onSuccess={() => {
          setChangePwdOpen(false);
          setAuthUser(prev => (prev ? { ...prev, mustResetPassword: false } : null));
        }}
      />
    </div>
  );
};

export default App;

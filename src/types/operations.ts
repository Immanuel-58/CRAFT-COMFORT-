import type { UserRole } from './auth';

export type NotificationSeverity = 'info' | 'warning' | 'critical';

export interface SystemNotification {
  id: string;
  category: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface BackupRecord {
  id: string;
  filename: string;
  backupType: 'manual' | 'auto' | 'pre-restore' | 'pre-migration';
  sizeBytes: number;
  checksum: string;
  integrityStatus: string;
  fileExists: boolean;
  createdBy: string | null;
  createdAt: string;
}

export interface BackupSettings {
  autoDailyEnabled: boolean;
  retentionDays: number;
  lastAutoBackupAt: string | null;
  emailNotifications: {
    enabled: boolean;
    smtpHost?: string;
    smtpPort?: number;
    fromAddress?: string;
    recipientAddresses?: string;
  };
}

export interface AuditLogEntry {
  id: number;
  actorUserId: string | null;
  actorUsername: string;
  actorRole: UserRole | string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export type DocSequenceType =
  | 'quotation'
  | 'invoice'
  | 'amc'
  | 'service_ticket'
  | 'credit_note'
  | 'debit_note'
  | 'inventory_item';

export interface SequenceConfig {
  docType: DocSequenceType;
  prefix: string;
  nextNumber: number;
  financialYear: string;
  padding: number;
  formatPattern: string;
  updatedAt: string;
  previewNext: string;
}

export interface BusinessReportData {
  monthlyQuotations: Array<{
    month: string;
    count: number;
    approved: number;
    totalValue: number;
  }>;
  monthlyInvoices: Array<{
    month: string;
    count: number;
    taxableValue: number;
    gstAmount: number;
    totalValue: number;
    collected: number;
  }>;
  customerSales: Array<{
    customerId: string;
    customerName: string;
    quotationCount: number;
    invoiceCount: number;
    totalInvoiced: number;
    paymentsReceived: number;
    outstandingAmount: number;
  }>;
  outstandingPayments: Array<{
    id: string;
    invoiceNumber: string;
    customerName: string;
    documentDate: string;
    dueDate: string;
    invoiceTotal: number;
    amountReceived: number;
    outstandingBalance: number;
    paymentStatus: string;
  }>;
  gstSummary: {
    totalTaxable: number;
    totalCgst: number;
    totalSgst: number;
    totalIgst: number;
    totalGst: number;
  };
  amcRevenue: {
    totalContracts: number;
    activeContracts: number;
    contractValueSubtotal: number;
    totalGst: number;
    totalAmcValue: number;
  };
  amcExpiryList: Array<{
    id: string;
    amcNumber: string;
    customerName: string;
    capacityLabel: string;
    startDate: string;
    expiryDate: string;
    totalValue: number;
    status: string;
    daysRemaining: number | null;
  }>;
  servicePerformance: {
    totalTickets: number;
    openTickets: number;
    resolvedTickets: number;
    criticalTickets: number;
    byStatus: Array<{ status: string; count: number }>;
  };
  inventorySummary: {
    totalItems: number;
    lowStockItems: number;
    totalPurchaseValuation: number;
    totalSellingValuation: number;
    items: Array<{
      itemCode: string;
      itemName: string;
      category: string;
      currentStock: number;
      minimumStock: number;
      unit: string;
      purchaseValue: number;
      sellingValue: number;
    }>;
  };
}

import { getDb } from '../db.ts';
import { requireAuth, requireRole } from '../auth.ts';
import { parseFlexibleDate, round2, sendJson } from '../httpUtils.ts';
import { syncSystemNotifications } from '../notifications.ts';
import { mapDocumentRow } from './documentRoutes.ts';
import type { RequestContext } from '../types.ts';

function isWithinFilters(
  dateStr: string | null | undefined,
  createdAt: string,
  dateFrom: string,
  dateTo: string,
  fy: string
): boolean {
  const dt = parseFlexibleDate(dateStr) || new Date(createdAt);
  if (isNaN(dt.getTime())) return true;

  if (dateFrom) {
    const fromDt = parseFlexibleDate(dateFrom);
    if (fromDt && dt < fromDt) return false;
  }
  if (dateTo) {
    const toDt = parseFlexibleDate(dateTo);
    if (toDt) {
      toDt.setHours(23, 59, 59, 999);
      if (dt > toDt) return false;
    }
  }
  if (fy && fy !== 'all') {
    const parts = fy.split('-');
    if (parts.length === 2) {
      const startYr = 2000 + Number(parts[0]);
      const endYr = 2000 + Number(parts[1]);
      const fyStart = new Date(startYr, 3, 1); // April 1
      const fyEnd = new Date(endYr, 2, 31, 23, 59, 59, 999); // March 31
      if (dt < fyStart || dt > fyEnd) return false;
    }
  }
  return true;
}

export async function handleReportsRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, res } = ctx;
  const pathname = url.pathname;

  // Notifications
  if (pathname === '/api/notifications' && method === 'GET') {
    requireAuth(ctx);
    syncSystemNotifications();
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM notifications ORDER BY is_read ASC, created_at DESC LIMIT 80')
      .all() as any[];

    const notifications = rows.map(r => ({
      id: r.id,
      category: r.category,
      severity: r.severity,
      title: r.title,
      message: r.message,
      entityType: r.entity_type,
      entityId: r.entity_id,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    }));

    const unreadCount = notifications.filter(n => !n.isRead).length;
    sendJson(res, 200, { notifications, unreadCount });
    return true;
  }

  const readMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (readMatch && method === 'PATCH') {
    requireAuth(ctx);
    const id = decodeURIComponent(readMatch[1]);
    const db = getDb();
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === '/api/notifications/mark-all-read' && method === 'POST') {
    requireAuth(ctx);
    const db = getDb();
    db.prepare('UPDATE notifications SET is_read = 1 WHERE is_read = 0').run();
    sendJson(res, 200, { ok: true });
    return true;
  }

  // Enterprise Dashboard Metrics (Real DB figures)
  if (pathname === '/api/dashboard' && method === 'GET') {
    requireAuth(ctx);
    syncSystemNotifications();
    const db = getDb();

    const allDocs = db
      .prepare('SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC')
      .all()
      .map(mapDocumentRow);

    const totalCustomersRow = db
      .prepare('SELECT COUNT(*) as cnt FROM customers WHERE deleted_at IS NULL')
      .get() as { cnt: number };

    const quotations = allDocs.filter(d => d.documentType === 'quotation');
    const invoices = allDocs.filter(d => d.documentType === 'invoice');

    const totalQuotations = quotations.length;
    const approvedQuotations = quotations.filter(
      q => q.status === 'Approved' || q.status === 'Completed' || Boolean(q.convertedToId)
    ).length;
    const pendingQuotations = quotations.filter(
      q => q.status === 'Draft' || q.status === 'Sent'
    ).length;
    const convertedQuotations = quotations.filter(q => Boolean(q.convertedToId)).length;
    const quotationConversionRate =
      totalQuotations > 0 ? round2((convertedQuotations / totalQuotations) * 100) : 0;

    const activeInvoices = invoices.filter(
      inv => inv.status !== 'Cancelled' && inv.status !== 'Rejected'
    );
    const totalInvoices = invoices.length;
    const totalRevenueInvoiced = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount), 0)
    );
    const paymentsReceived = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.amountReceived ?? 0), 0)
    );
    const outstandingInvoiceAmount = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.outstandingBalance ?? inv.totalAmount), 0)
    );
    const overdueInvoices = activeInvoices.filter(
      inv => inv.paymentSummary?.paymentStatus === 'Overdue'
    ).length;

    const amcContracts = db.prepare('SELECT * FROM amc_contracts').all() as any[];
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const in30Days = new Date(today.getTime() + 30 * 86400000);

    let activeAmcs = 0;
    let expiringAmcs = 0;

    for (const c of amcContracts) {
      if (c.status === 'Cancelled' || c.status === 'Draft') continue;
      const exp = parseFlexibleDate(c.expiry_date);
      if (c.status === 'Active' || c.status === 'Pending Renewal') {
        activeAmcs++;
      }
      if (exp && exp >= today && exp <= in30Days) {
        expiringAmcs++;
      }
    }

    const openTicketsRow = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM service_tickets WHERE status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts')"
      )
      .get() as { cnt: number };

    const lowStockRow = db
      .prepare('SELECT COUNT(*) as cnt FROM inventory_items WHERE is_active = 1 AND current_stock <= minimum_stock')
      .get() as { cnt: number };

    const unreadNotifRow = db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE is_read = 0')
      .get() as { cnt: number };

    const recentHistoryRows = db
      .prepare(
        `SELECT h.*, d.document_number, d.document_type, d.customer_name
         FROM document_history h
         JOIN documents d ON d.id = h.document_id
         WHERE d.deleted_at IS NULL
         ORDER BY h.id DESC
         LIMIT 15`
      )
      .all() as any[];

    const recentHistory = recentHistoryRows.map(h => ({
      id: h.id,
      documentId: h.document_id,
      action: h.action,
      previousStatus: h.previous_status,
      newStatus: h.new_status,
      note: h.note,
      createdAt: h.created_at,
      documentNumber: h.document_number,
      documentType: h.document_type,
      customerName: h.customer_name,
    }));

    sendJson(res, 200, {
      totalCustomers: totalCustomersRow.cnt,
      totalQuotations,
      approvedQuotations,
      pendingQuotations,
      quotationConversionRate,
      totalInvoices,
      totalRevenueInvoiced,
      paymentsReceived,
      outstandingInvoiceAmount,
      overdueInvoices,
      activeAmcs,
      expiringAmcs,
      openServiceTickets: openTicketsRow.cnt,
      lowStockItems: lowStockRow.cnt,
      unreadNotifications: unreadNotifRow.cnt,
      recentDocuments: allDocs.slice(0, 10),
      recentHistory,
    });
    return true;
  }

  // Comprehensive Business Reports (Administrator & Manager; Staff gets read-only operational or denied? Allow Auth or Admin/Manager)
  if (pathname === '/api/reports' && method === 'GET') {
    requireRole(ctx, ['Administrator', 'Manager']);
    const dateFrom = url.searchParams.get('dateFrom') || '';
    const dateTo = url.searchParams.get('dateTo') || '';
    const fy = url.searchParams.get('financialYear') || 'all';
    const customerId = url.searchParams.get('customerId') || '';

    const db = getDb();
    const allDocs = db
      .prepare('SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC')
      .all()
      .map(mapDocumentRow)
      .filter(d => {
        if (customerId && d.customerId !== customerId) return false;
        return isWithinFilters(d.documentDate, d.createdAt, dateFrom, dateTo, fy);
      });

    const quotes = allDocs.filter(d => d.documentType === 'quotation');
    const invoices = allDocs.filter(d => d.documentType === 'invoice');

    // 1. Monthly Quotation Report
    const monthlyQuoteMap: Record<string, { month: string; count: number; approved: number; totalValue: number }> = {};
    for (const q of quotes) {
      const dt = parseFlexibleDate(q.documentDate) || new Date(q.createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      if (!monthlyQuoteMap[key]) monthlyQuoteMap[key] = { month: key, count: 0, approved: 0, totalValue: 0 };
      monthlyQuoteMap[key].count++;
      if (q.status === 'Approved' || q.status === 'Completed') monthlyQuoteMap[key].approved++;
      monthlyQuoteMap[key].totalValue = round2(monthlyQuoteMap[key].totalValue + q.totalAmount);
    }

    // 2. Monthly Invoice Report
    const monthlyInvMap: Record<
      string,
      { month: string; count: number; taxableValue: number; gstAmount: number; totalValue: number; collected: number }
    > = {};
    for (const inv of invoices.filter(i => i.status !== 'Cancelled' && i.status !== 'Rejected')) {
      const dt = parseFlexibleDate(inv.documentDate) || new Date(inv.createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      if (!monthlyInvMap[key]) {
        monthlyInvMap[key] = { month: key, count: 0, taxableValue: 0, gstAmount: 0, totalValue: 0, collected: 0 };
      }
      monthlyInvMap[key].count++;
      const netTotal = inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount;
      const taxable = round2(netTotal - inv.gstAmount);
      monthlyInvMap[key].taxableValue = round2(monthlyInvMap[key].taxableValue + taxable);
      monthlyInvMap[key].gstAmount = round2(monthlyInvMap[key].gstAmount + inv.gstAmount);
      monthlyInvMap[key].totalValue = round2(monthlyInvMap[key].totalValue + netTotal);
      monthlyInvMap[key].collected = round2(monthlyInvMap[key].collected + (inv.paymentSummary?.amountReceived ?? 0));
    }

    // 3. Customer-wise Sales & Outstanding Report
    const custSalesMap: Record<
      string,
      {
        customerId: string;
        customerName: string;
        quotationCount: number;
        invoiceCount: number;
        totalInvoiced: number;
        paymentsReceived: number;
        outstandingAmount: number;
      }
    > = {};

    for (const d of allDocs) {
      const key = d.customerId || d.customerName || 'Unassigned';
      if (!custSalesMap[key]) {
        custSalesMap[key] = {
          customerId: d.customerId || '',
          customerName: d.customerName || 'Unassigned',
          quotationCount: 0,
          invoiceCount: 0,
          totalInvoiced: 0,
          paymentsReceived: 0,
          outstandingAmount: 0,
        };
      }
      if (d.documentType === 'quotation') custSalesMap[key].quotationCount++;
      if (d.documentType === 'invoice' && d.status !== 'Cancelled' && d.status !== 'Rejected') {
        custSalesMap[key].invoiceCount++;
        custSalesMap[key].totalInvoiced = round2(
          custSalesMap[key].totalInvoiced + (d.paymentSummary?.netInvoiceTotal ?? d.totalAmount)
        );
        custSalesMap[key].paymentsReceived = round2(
          custSalesMap[key].paymentsReceived + (d.paymentSummary?.amountReceived ?? 0)
        );
        custSalesMap[key].outstandingAmount = round2(
          custSalesMap[key].outstandingAmount + (d.paymentSummary?.outstandingBalance ?? d.totalAmount)
        );
      }
    }

    // 4. Outstanding Payment Report
    const outstandingInvoices = invoices
      .filter(
        inv =>
          inv.status !== 'Cancelled' &&
          inv.status !== 'Rejected' &&
          (inv.paymentSummary?.outstandingBalance ?? 0) > 0.01
      )
      .map(inv => ({
        id: inv.id,
        invoiceNumber: inv.documentNumber,
        customerName: inv.customerName,
        documentDate: inv.documentDate,
        dueDate: inv.dueDate || '-',
        invoiceTotal: inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount,
        amountReceived: inv.paymentSummary?.amountReceived ?? 0,
        outstandingBalance: inv.paymentSummary?.outstandingBalance ?? inv.totalAmount,
        paymentStatus: inv.paymentSummary?.paymentStatus ?? 'Unpaid',
      }));

    // 5. GST Summary Report
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let totalGst = 0;
    for (const inv of invoices.filter(i => i.status !== 'Cancelled' && i.status !== 'Rejected')) {
      const g = inv.gstDetails as any;
      const taxableVal =
        g?.subtotal !== undefined && g?.subtotal !== null
          ? Number(g.subtotal)
          : Math.max(0, round2(inv.totalAmount - inv.gstAmount));
      totalTaxable = round2(totalTaxable + taxableVal);

      const hasSplit =
        g?.cgstAmount !== undefined || g?.sgstAmount !== undefined || g?.igstAmount !== undefined;
      if (hasSplit) {
        totalCgst = round2(totalCgst + (Number(g.cgstAmount) || 0));
        totalSgst = round2(totalSgst + (Number(g.sgstAmount) || 0));
        totalIgst = round2(totalIgst + (Number(g.igstAmount) || 0));
      } else if (g?.isInterState) {
        totalIgst = round2(totalIgst + inv.gstAmount);
      } else {
        const half = round2(inv.gstAmount / 2);
        totalCgst = round2(totalCgst + half);
        totalSgst = round2(totalSgst + round2(inv.gstAmount - half));
      }
      totalGst = round2(totalGst + inv.gstAmount);
    }

    // 6 & 7. AMC Revenue & Expiry Reports
    const amcContracts = (db.prepare('SELECT * FROM amc_contracts ORDER BY expiry_date ASC').all() as any[]).filter(c => {
      if (customerId && c.customer_id !== customerId) return false;
      return isWithinFilters(c.start_date, c.created_at, dateFrom, dateTo, fy);
    });

    const amcRevenue = {
      totalContracts: amcContracts.length,
      activeContracts: amcContracts.filter(c => c.status === 'Active' || c.status === 'Pending Renewal').length,
      contractValueSubtotal: round2(amcContracts.reduce((s, c) => s + (Number(c.contract_value) || 0), 0)),
      totalGst: round2(amcContracts.reduce((s, c) => s + (Number(c.gst_amount) || 0), 0)),
      totalAmcValue: round2(amcContracts.reduce((s, c) => s + (Number(c.total_value) || 0), 0)),
    };

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const amcExpiryList = amcContracts.map(c => {
      const exp = parseFlexibleDate(c.expiry_date);
      const daysRemaining = exp ? Math.ceil((exp.getTime() - today.getTime()) / 86400000) : null;
      return {
        id: c.id,
        amcNumber: c.amc_number,
        customerName: c.customer_name,
        capacityLabel: c.capacity_label,
        startDate: c.start_date,
        expiryDate: c.expiry_date,
        totalValue: round2(Number(c.total_value) || 0),
        status: c.status,
        daysRemaining,
      };
    });

    // 8. Service Performance Report
    const tickets = (db.prepare('SELECT * FROM service_tickets ORDER BY created_at DESC').all() as any[]).filter(t => {
      if (customerId && t.customer_id !== customerId) return false;
      return isWithinFilters(t.complaint_date, t.created_at, dateFrom, dateTo, fy);
    });

    const servicePerformance = {
      totalTickets: tickets.length,
      openTickets: tickets.filter(t => !['Resolved', 'Closed'].includes(t.status)).length,
      resolvedTickets: tickets.filter(t => ['Resolved', 'Closed'].includes(t.status)).length,
      criticalTickets: tickets.filter(t => t.priority === 'Critical' || t.priority === 'High').length,
      byStatus: ['New', 'Assigned', 'In Progress', 'Waiting for Parts', 'Resolved', 'Closed'].map(st => ({
        status: st,
        count: tickets.filter(t => t.status === st).length,
      })),
    };

    // 9. Inventory Report
    const invItems = db.prepare('SELECT * FROM inventory_items WHERE is_active = 1 ORDER BY item_name ASC').all() as any[];
    const inventorySummary = {
      totalItems: invItems.length,
      lowStockItems: invItems.filter(i => Number(i.current_stock) <= Number(i.minimum_stock)).length,
      totalPurchaseValuation: round2(
        invItems.reduce((s, i) => s + (Number(i.current_stock) || 0) * (Number(i.purchase_price) || 0), 0)
      ),
      totalSellingValuation: round2(
        invItems.reduce((s, i) => s + (Number(i.current_stock) || 0) * (Number(i.selling_price) || 0), 0)
      ),
      items: invItems.map(i => ({
        itemCode: i.item_code,
        itemName: i.item_name,
        category: i.category,
        currentStock: Number(i.current_stock),
        minimumStock: Number(i.minimum_stock),
        unit: i.unit,
        purchaseValue: round2((Number(i.current_stock) || 0) * (Number(i.purchase_price) || 0)),
        sellingValue: round2((Number(i.current_stock) || 0) * (Number(i.selling_price) || 0)),
      })),
    };

    sendJson(res, 200, {
      monthlyQuotations: Object.values(monthlyQuoteMap).sort((a, b) => a.month.localeCompare(b.month)),
      monthlyInvoices: Object.values(monthlyInvMap).sort((a, b) => a.month.localeCompare(b.month)),
      customerSales: Object.values(custSalesMap).sort((a, b) => b.totalInvoiced - a.totalInvoiced),
      outstandingPayments: outstandingInvoices,
      gstSummary: { totalTaxable, totalCgst, totalSgst, totalIgst, totalGst },
      amcRevenue,
      amcExpiryList,
      servicePerformance,
      inventorySummary,
    });
    return true;
  }

  return false;
}

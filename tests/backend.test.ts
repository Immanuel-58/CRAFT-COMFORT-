import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const TEST_DIR = path.resolve(process.cwd(), 'tests', 'tmp_run_' + Date.now());
fs.mkdirSync(TEST_DIR, { recursive: true });
process.env.CRAFT_COMFORT_DB_PATH = path.join(TEST_DIR, 'qa_craft_comfort.db');
process.env.CRAFT_COMFORT_BACKUPS_DIR = path.join(TEST_DIR, 'backups');

const { initializeServerApp } = await import('../server/index.ts');
const { closeDb } = await import('../server/db.ts');

const server = await initializeServerApp();
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
const addr = server.address() as { port: number };
const BASE = `http://127.0.0.1:${addr.port}`;

class ClientSession {
  cookie = '';
  csrf = '';

  async req(method: string, urlPath: string, body?: unknown, extraHeaders?: Record<string, string>) {
    const headers: Record<string, string> = {
      ...(body !== undefined && !(body instanceof Buffer) ? { 'Content-Type': 'application/json' } : {}),
      ...(this.cookie ? { Cookie: this.cookie } : {}),
      ...(this.csrf && method !== 'GET' ? { 'X-CSRF-Token': this.csrf } : {}),
      ...extraHeaders,
    };

    const res = await fetch(`${BASE}${urlPath}`, {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : body instanceof Buffer
          ? body
          : JSON.stringify(body),
    });

    const setCookie = res.headers.getSetCookie?.() || [];
    for (const c of setCookie) {
      const [nv] = c.split(';');
      const eq = nv.indexOf('=');
      const name = nv.slice(0, eq).trim();
      const val = decodeURIComponent(nv.slice(eq + 1).trim());
      if (name === 'cc_session') {
        this.cookie = val ? `cc_session=${encodeURIComponent(val)}` : '';
      } else if (name === 'cc_csrf') {
        this.csrf = val;
      }
    }

    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, data: json, headers: res.headers };
  }
}

try {
  console.log('1. Testing unauthorized access protection...');
  const anon = new ClientSession();
  const unauthRes = await anon.req('GET', '/api/customers');
  assert.equal(unauthRes.status, 401, 'Unauthenticated customer access must return 401');

  const statusRes = await anon.req('GET', '/api/auth/status');
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.data.needsSetup, true);

  console.log('2. Testing Initial Administrator setup & CSRF protection...');
  const admin = new ClientSession();
  const setupRes = await admin.req('POST', '/api/auth/setup', {
    username: 'admin',
    fullName: 'Craft Admin',
    password: 'AdminPass123',
  });
  assert.equal(setupRes.status, 201);
  assert.equal(setupRes.data.user.role, 'Administrator');

  // Re-running setup must be blocked
  const setupAgain = await anon.req('POST', '/api/auth/setup', {
    username: 'hacker',
    password: 'HackerPass123',
  });
  assert.equal(setupAgain.status, 403);

  // CSRF check: mutating request without X-CSRF-Token must fail 403
  const savedCsrf = admin.csrf;
  admin.csrf = '';
  const noCsrfRes = await admin.req('POST', '/api/customers', { name: 'Bad' });
  assert.equal(noCsrfRes.status, 403, 'Missing CSRF token must return 403');
  admin.csrf = savedCsrf;

  console.log('3. Creating Staff user & enforcing Role-Based Access Control...');
  const createStaff = await admin.req('POST', '/api/users', {
    username: 'staff1',
    fullName: 'HVAC Staff',
    role: 'Staff',
    password: 'StaffPass123',
  });
  assert.equal(createStaff.status, 201);

  const staff = new ClientSession();
  const staffLogin = await staff.req('POST', '/api/auth/login', {
    username: 'staff1',
    password: 'StaffPass123',
  });
  assert.equal(staffLogin.status, 200);

  // Staff blocked from admin endpoints
  assert.equal((await staff.req('GET', '/api/users')).status, 403);
  assert.equal((await staff.req('PUT', '/api/company', { name: 'Hacked' })).status, 403);
  assert.equal((await staff.req('POST', '/api/backups')).status, 403);
  assert.equal((await staff.req('GET', '/api/audit-logs')).status, 403);

  console.log('4. Testing Login attempt lockout protection...');
  const brute = new ClientSession();
  for (let i = 0; i < 4; i++) {
    const r = await brute.req('POST', '/api/auth/login', { username: 'staff1', password: 'wrong' });
    assert.equal(r.status, 401);
  }
  const lockedRes = await brute.req('POST', '/api/auth/login', { username: 'staff1', password: 'wrong' });
  assert.equal(lockedRes.status, 429, '5th failed attempt must lock account');

  console.log('5. Testing Customer Management (LFC, NFCL, Paytm)...');
  const lfc = (await staff.req('POST', '/api/customers', {
    name: 'LFC',
    category: 'Industrial',
    gstin: '37AAACL1111A1Z1',
    state: 'Andhra Pradesh',
    stateCode: '37',
    billingAddress: 'Vijayawada Plot 12',
    shippingAddress: 'Autonagar Site B',
    phone: '9849000001',
  })).data;
  const nfcl = (await staff.req('POST', '/api/customers', {
    name: 'NFCL',
    gstin: '37AAACN2222B1Z2',
    state: 'Andhra Pradesh',
    stateCode: '37',
  })).data;
  const paytm = (await staff.req('POST', '/api/customers', {
    name: 'Paytm',
    gstin: '07AAACP3333C1Z3',
    state: 'Uttar Pradesh',
    stateCode: '07',
  })).data;
  assert.ok(lfc.id && nfcl.id && paytm.id);

  console.log('6. Testing Quotation Creation, Staff Approval Restriction, Revision & Conversion to Invoice...');
  const q1 = await staff.req('POST', '/api/documents', {
    documentType: 'quotation',
    documentNumber: 'CC 26-27/001',
    customerId: lfc.id,
    customerName: 'LFC',
    documentDate: '27-11-2026',
    validUntil: '2026-12-27',
    totalAmount: 118000,
    gstAmount: 18000,
    status: 'Sent',
    data: {
      quotationNumber: 'CC 26-27/001',
      customerId: lfc.id,
      customer: { name: 'LFC', address: 'Vijayawada', phone: '9849000001', city: 'Vijayawada' },
      equipmentItems: [{ id: '1', sNo: 1, description: 'Split AC 2.2 TR', quantity: 1, price: 118000, specialPrice: 118000, amount: 118000 }],
      gstInclusiveRate: 18,
    },
  });
  assert.equal(q1.status, 201);

  // Staff cannot approve quotation
  const staffApprove = await staff.req('PATCH', `/api/documents/${q1.data.id}/status`, { status: 'Approved' });
  assert.equal(staffApprove.status, 403);

  // Admin approves & revises quotation
  assert.equal((await admin.req('PATCH', `/api/documents/${q1.data.id}/status`, { status: 'Approved' })).status, 200);
  const revRes = await admin.req('POST', `/api/documents/${q1.data.id}/revise`, {
    totalAmount: 118000,
    changeSummary: 'Confirmed commercial discount terms',
  });
  assert.equal(revRes.status, 200);
  assert.equal(revRes.data.revisionNumber, 2);

  // Duplicate document number prevention
  const dupQ = await admin.req('POST', '/api/documents', {
    documentType: 'quotation',
    documentNumber: 'CC 26-27/001',
    customerName: 'LFC',
    documentDate: '27-11-2026',
    totalAmount: 50000,
    status: 'Draft',
  });
  assert.equal(dupQ.status, 409);

  // Convert Quotation to Tax Invoice (preserving original quotation!)
  const convRes = await admin.req('POST', `/api/documents/${q1.data.id}/convert-to-invoice`);
  assert.equal(convRes.status, 201);
  assert.equal(convRes.data.documentType, 'invoice');
  assert.equal(convRes.data.parentDocumentId, q1.data.id);

  // Check original quotation is preserved
  const origQuoteCheck = await admin.req('GET', `/api/documents/${q1.data.id}`);
  assert.equal(origQuoteCheck.data.document.convertedToId, convRes.data.id);
  assert.equal(origQuoteCheck.data.revisions.length, 2);

  console.log('7. Testing Multiple Partial Payments, Outstanding Balance & Credit Notes...');
  const invId = convRes.data.id;
  const invTotal = convRes.data.totalAmount;
  const p1 = await admin.req('POST', '/api/payments', {
    invoiceId: invId,
    paymentDate: '2026-11-27',
    amount: 50000,
    paymentMethod: 'NEFT',
    referenceNumber: 'UTR001',
  });
  assert.equal(p1.status, 201);

  const p2 = await admin.req('POST', '/api/payments', {
    invoiceId: invId,
    paymentDate: '2026-11-28',
    amount: 30000,
    paymentMethod: 'UPI',
    referenceNumber: 'UPI002',
  });
  assert.equal(p2.status, 201);

  // Overpayment must fail
  const overPay = await admin.req('POST', '/api/payments', {
    invoiceId: invId,
    paymentDate: '2026-11-28',
    amount: invTotal,
    paymentMethod: 'Cash',
  });
  assert.equal(overPay.status, 400);

  const invDetail = await admin.req('GET', `/api/documents/${invId}`);
  assert.equal(invDetail.data.document.paymentSummary.amountReceived, 80000);
  assert.equal(invDetail.data.document.paymentSummary.paymentStatus, 'Partially Paid');
  assert.equal(
    invDetail.data.document.paymentSummary.outstandingBalance,
    Math.round((invTotal - 80000) * 100) / 100
  );

  // Credit Note
  const cnRes = await admin.req('POST', '/api/adjustment-notes', {
    noteType: 'credit_note',
    invoiceId: invId,
    noteDate: '2026-11-29',
    reason: 'Post-billing commercial discount',
    subtotal: 5000,
    gstAmount: 900,
  });
  assert.equal(cnRes.status, 201);

  console.log('8. Testing AMC Contracts, 4 Maintenance Visits & Renewal...');
  const amcRes = await admin.req('POST', '/api/amc-contracts', {
    customerId: nfcl.id,
    customerName: 'NFCL',
    equipmentDetails: 'Mitsubishi VRF 120 HP',
    capacityLabel: '120 HP',
    serialNumbers: 'SN-001, SN-002',
    startDate: '2026-11-01',
    expiryDate: '2026-12-10', // Expiring soon!
    contractValue: 300000,
    gstAmount: 54000,
  });
  assert.equal(amcRes.status, 201);
  assert.equal(amcRes.data.visits.length, 4, 'Must auto-create 4 annual visits');

  const visitId = amcRes.data.visits[0].id;
  const updVisit = await staff.req('PUT', `/api/amc-visits/${visitId}`, {
    actualVisitDate: '2026-11-27',
    serviceEngineer: 'Ramesh',
    equipmentCondition: 'Good',
    workPerformed: 'Filter cleaning & pressure check',
    status: 'Completed',
  });
  assert.equal(updVisit.status, 200);
  assert.equal(updVisit.data.status, 'Completed');

  const renewRes = await admin.req('POST', `/api/amc-contracts/${amcRes.data.id}/renew`, {});
  assert.equal(renewRes.status, 201);
  assert.equal(renewRes.data.renewedFromId, amcRes.data.id);

  console.log('9. Testing Service Tickets & Inventory Stock Movements...');
  const tktRes = await staff.req('POST', '/api/service-tickets', {
    customerId: paytm.id,
    customerName: 'Paytm',
    equipment: 'Cassette AC 3 TR',
    complaintDate: '2026-11-27',
    complaintDescription: 'Low cooling on 3rd floor',
    priority: 'High',
  });
  assert.equal(tktRes.status, 201);
  const tktUpd = await staff.req('PUT', `/api/service-tickets/${tktRes.data.id}`, {
    status: 'Resolved',
    diagnosis: 'Gas leak at flare nut',
    workPerformed: 'Re-flared & topped up R410A',
  });
  assert.equal(tktUpd.status, 200);
  assert.ok(tktUpd.data.resolvedAt);

  const partRes = await admin.req('POST', '/api/inventory', {
    itemName: 'R410A Refrigerant Cylinder',
    category: 'Refrigerant',
    unit: 'Kg',
    purchasePrice: 650,
    sellingPrice: 950,
    currentStock: 20,
    minimumStock: 5,
  });
  assert.equal(partRes.status, 201);

  const movRes = await staff.req('POST', `/api/inventory/${partRes.data.id}/movement`, {
    movementType: 'Service Consumption',
    quantity: 16,
    notes: 'Used in Paytm service ticket',
  });
  assert.equal(movRes.status, 200);
  assert.equal(movRes.data.currentStock, 4);
  assert.equal(movRes.data.isLowStock, true);

  console.log('10. Testing Dashboard, Reports, Notifications & Company Snapshot Freeze...');
  const dashRes = await admin.req('GET', '/api/dashboard');
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.data.totalCustomers, 3);
  assert.equal(dashRes.data.paymentsReceived, 80000);
  assert.equal(dashRes.data.lowStockItems, 1);

  const repRes = await admin.req('GET', '/api/reports');
  assert.equal(repRes.status, 200);
  assert.ok(repRes.data.customerSales.length >= 1);

  const notifRes = await admin.req('GET', '/api/notifications');
  assert.equal(notifRes.status, 200);
  assert.ok(notifRes.data.unreadCount >= 1);

  // Edit company settings and verify issued invoice snapshot stays preserved
  await admin.req('PUT', '/api/company', {
    name: 'CRAFT COMFORT UPDATED',
    address: 'New Address',
    phone: '9999999999',
    gstin: '37AMPPP7762B1ZM',
    state: 'Andhra Pradesh',
    stateCode: '37',
    bankDetails: { beneficiaryName: 'CC', bankName: 'ICICI', accountType: 'CA', accountNumber: '123', ifscCode: 'ICIC', branchAddress: 'KKD' },
    branding: { mitsubishiLogoUrl: '', stampImageUrl: '', showStamp: true, showMitsubishiLogo: true, authorizedSignatoryLabel: 'for CC' },
  });
  const issuedQ = await admin.req('GET', `/api/documents/${q1.data.id}`);
  assert.equal(issuedQ.data.document.companySnapshot.name, 'CRAFT COMFORT', 'Issued doc snapshot must NOT change retroactively');

  console.log('11. Testing Database Backup & Restore Integrity...');
  const bkpRes = await admin.req('POST', '/api/backups');
  assert.equal(bkpRes.status, 201);
  const bkpId = bkpRes.data.id;

  // Delete a customer after backup, then restore backup to prove recovery!
  await admin.req('DELETE', `/api/customers/${paytm.id}`);
  const custBeforeRestore = await admin.req('GET', '/api/customers');
  assert.equal(custBeforeRestore.data.length, 2);

  const restoreRes = await admin.req('POST', `/api/backups/${bkpId}/restore`);
  assert.equal(restoreRes.status, 200);
  assert.equal(restoreRes.data.restored, true);

  const custAfterRestore = await admin.req('GET', '/api/customers');
  assert.equal(custAfterRestore.data.length, 3, 'Paytm customer must be restored from backup!');

  console.log('ALL BACKEND PHASE 3 TESTS PASSED!');
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  closeDb();
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
}

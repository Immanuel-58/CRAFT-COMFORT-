import crypto from 'node:crypto';
import { bumpSequencePast, getDb, getNextAvailableDocumentNumber, runInTransaction } from '../db.ts';
import { logAudit, requireAuth, requireRole } from '../auth.ts';
import { HttpError, readJsonBody, round2, sendJson } from '../httpUtils.ts';
import type { RequestContext } from '../types.ts';

const VALID_MOVEMENT_TYPES = new Set([
  'Stock In',
  'Stock Out',
  'Adjustment',
  'Purchase',
  'Service Consumption',
]);

function mapItemRow(r: any) {
  const currentStock = Number(r.current_stock) || 0;
  const minimumStock = Number(r.minimum_stock) || 0;
  const purchasePrice = round2(Number(r.purchase_price) || 0);
  const sellingPrice = round2(Number(r.selling_price) || 0);

  return {
    id: r.id,
    itemCode: r.item_code,
    itemName: r.item_name,
    category: r.category,
    manufacturer: r.manufacturer || '',
    model: r.model || '',
    unit: r.unit || 'Nos',
    purchasePrice,
    sellingPrice,
    gstRate: Number(r.gst_rate) || 18,
    hsnCode: r.hsn_code || '84159000',
    currentStock,
    minimumStock,
    location: r.location || 'Main Warehouse',
    isLowStock: currentStock <= minimumStock,
    stockValuePurchase: round2(currentStock * purchasePrice),
    stockValueSelling: round2(currentStock * sellingPrice),
    isActive: Boolean(r.is_active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapMovementRow(m: any) {
  return {
    id: m.id,
    itemId: m.item_id,
    itemCode: m.item_code || '',
    itemName: m.item_name || '',
    movementType: m.movement_type,
    quantity: Number(m.quantity) || 0,
    previousStock: Number(m.previous_stock) || 0,
    newStock: Number(m.new_stock) || 0,
    unitCost: round2(Number(m.unit_cost) || 0),
    referenceType: m.reference_type || null,
    referenceId: m.reference_id || null,
    notes: m.notes || '',
    createdBy: m.created_by || null,
    createdAt: m.created_at,
  };
}

export async function handleInventoryRoutes(ctx: RequestContext): Promise<boolean> {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;

  if (pathname === '/api/inventory/movements' && method === 'GET') {
    requireAuth(ctx);
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT m.*, i.item_code, i.item_name
         FROM stock_movements m
         JOIN inventory_items i ON i.id = m.item_id
         ORDER BY m.created_at DESC LIMIT 200`
      )
      .all();
    sendJson(res, 200, rows.map(mapMovementRow));
    return true;
  }

  if (pathname === '/api/inventory') {
    if (method === 'GET') {
      requireAuth(ctx);
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      const category = url.searchParams.get('category') || 'all';
      const lowOnly = url.searchParams.get('lowStock') === 'true';

      const db = getDb();
      const rows = db.prepare('SELECT * FROM inventory_items WHERE is_active = 1 ORDER BY item_name COLLATE NOCASE ASC').all();
      const allItems = rows.map(mapItemRow);

      let items = allItems;
      if (category !== 'all') items = items.filter(i => i.category === category);
      if (lowOnly) items = items.filter(i => i.isLowStock);
      if (search) {
        items = items.filter(
          i =>
            i.itemCode.toLowerCase().includes(search) ||
            i.itemName.toLowerCase().includes(search) ||
            i.manufacturer.toLowerCase().includes(search) ||
            i.model.toLowerCase().includes(search) ||
            i.hsnCode.toLowerCase().includes(search)
        );
      }

      const valuation = {
        totalItems: allItems.length,
        lowStockCount: allItems.filter(i => i.isLowStock).length,
        totalPurchaseValue: round2(allItems.reduce((s, i) => s + i.stockValuePurchase, 0)),
        totalSellingValue: round2(allItems.reduce((s, i) => s + i.stockValueSelling, 0)),
      };

      sendJson(res, 200, { items, valuation });
      return true;
    }

    if (method === 'POST') {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const itemName = String(body.itemName || '').trim();
      if (!itemName) throw new HttpError(400, 'Item name is required.');

      const db = getDb();
      const id = `INV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      let itemCode = String(body.itemCode || '').trim().toUpperCase();
      const rawInitStock = Number(body.currentStock ?? 0);
      const rawMinStock = Number(body.minimumStock ?? 0);
      const purchasePrice = round2(Number(body.purchasePrice) || 0);
      const sellingPrice = round2(Number(body.sellingPrice) || 0);
      if (!Number.isFinite(rawInitStock) || rawInitStock < 0) {
        throw new HttpError(400, 'Opening stock cannot be negative.');
      }
      if (!Number.isFinite(rawMinStock) || rawMinStock < 0) {
        throw new HttpError(400, 'Minimum alert stock cannot be negative.');
      }
      if (purchasePrice < 0 || sellingPrice < 0) {
        throw new HttpError(400, 'Purchase and selling prices cannot be negative.');
      }
      const initialStock = round2(rawInitStock);
      const rawGst = body.gstRate;
      const gstRate =
        rawGst !== undefined && rawGst !== null && String(rawGst) !== '' && Number(rawGst) >= 0
          ? Number(rawGst)
          : 18;

      runInTransaction(() => {
        if (!itemCode) {
          itemCode = getNextAvailableDocumentNumber('inventory_item').documentNumber;
        } else {
          const dup = db.prepare('SELECT id FROM inventory_items WHERE item_code = ?').get(itemCode);
          if (dup) throw new HttpError(409, `Item code "${itemCode}" already exists.`);
        }

        db.prepare(
          `INSERT INTO inventory_items (
            id, item_code, item_name, category, manufacturer, model, unit,
            purchase_price, selling_price, gst_rate, hsn_code, current_stock,
            minimum_stock, location, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          id,
          itemCode,
          itemName,
          String(body.category || 'Spare Parts').trim(),
          String(body.manufacturer || '').trim(),
          String(body.model || '').trim(),
          String(body.unit || 'Nos').trim(),
          purchasePrice,
          sellingPrice,
          gstRate,
          String(body.hsnCode || '84159000').trim(),
          initialStock,
          round2(rawMinStock),
          String(body.location || 'Main Warehouse').trim(),
          now,
          now
        );

        if (initialStock > 0) {
          db.prepare(
            `INSERT INTO stock_movements (
              id, item_id, movement_type, quantity, previous_stock, new_stock,
              unit_cost, notes, created_by, created_at
            ) VALUES (?, ?, 'Stock In', ?, 0, ?, ?, 'Opening stock entry', ?, ?)`
          ).run(
            `MOV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            id,
            initialStock,
            initialStock,
            purchasePrice,
            user.username,
            now
          );
        }

        bumpSequencePast('inventory_item', itemCode);
      });

      logAudit(user, 'inventory_item_created', 'inventory_item', id, { itemCode, itemName }, ip);
      const created = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
      sendJson(res, 201, mapItemRow(created));
      return true;
    }
  }

  // Stock Movement Transaction
  const moveMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/movement$/);
  if (moveMatch && method === 'POST') {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(moveMatch[1]);
    const body = await readJsonBody(req);
    const movementType = String(body.movementType || '');
    const qty = Number(body.quantity);

    if (!VALID_MOVEMENT_TYPES.has(movementType)) {
      throw new HttpError(400, 'Invalid movement type');
    }
    if (movementType !== 'Adjustment' && (!Number.isFinite(qty) || qty <= 0)) {
      throw new HttpError(400, 'Quantity must be positive');
    }
    if (movementType === 'Adjustment' && body.newAbsoluteStock === undefined && !Number.isFinite(qty)) {
      throw new HttpError(400, 'Valid adjustment quantity or newAbsoluteStock is required');
    }

    const db = getDb();
    const now = new Date().toISOString();
    const movId = `MOV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    let itemCode = '';
    let prevStock = 0;
    let newStock = 0;

    runInTransaction(() => {
      const item = db.prepare('SELECT * FROM inventory_items WHERE id = ? AND is_active = 1').get(id) as any;
      if (!item) throw new HttpError(404, 'Inventory item not found');

      itemCode = item.item_code;
      prevStock = Number(item.current_stock) || 0;
      let loggedQty = qty;

      if (movementType === 'Stock In' || movementType === 'Purchase') {
        newStock = round2(prevStock + qty);
      } else if (movementType === 'Stock Out' || movementType === 'Service Consumption') {
        if (qty > prevStock) {
          throw new HttpError(400, `Insufficient stock (${prevStock} ${item.unit} available). Stock cannot become negative.`);
        }
        newStock = round2(prevStock - qty);
      } else if (movementType === 'Adjustment') {
        if (body.newAbsoluteStock !== undefined) {
          const target = round2(Number(body.newAbsoluteStock));
          if (!Number.isFinite(target) || target < 0) {
            throw new HttpError(400, 'Adjusted stock level cannot be negative.');
          }
          newStock = target;
          loggedQty = round2(newStock - prevStock);
        } else {
          const candidate = round2(prevStock + qty);
          if (candidate < 0) {
            throw new HttpError(400, `Adjustment would reduce stock below zero (${candidate}). Stock cannot become negative.`);
          }
          newStock = candidate;
        }
      }

      db.prepare('UPDATE inventory_items SET current_stock = ?, updated_at = ? WHERE id = ?').run(
        newStock,
        now,
        id
      );
      db.prepare(
        `INSERT INTO stock_movements (
          id, item_id, movement_type, quantity, previous_stock, new_stock,
          unit_cost, reference_type, reference_id, notes, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        movId,
        id,
        movementType,
        loggedQty,
        prevStock,
        newStock,
        Math.max(0, round2(Number(body.unitCost) || Number(item.purchase_price) || 0)),
        body.referenceType ? String(body.referenceType) : null,
        body.referenceId ? String(body.referenceId) : null,
        String(body.notes || '').trim(),
        user.username,
        now
      );
    });

    logAudit(
      user,
      'inventory_stock_movement',
      'inventory_item',
      id,
      { itemCode, movementType, prevStock, newStock },
      ip
    );
    const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
    sendJson(res, 200, mapItemRow(updated));
    return true;
  }

  const itemMovementsMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/movements$/);
  if (itemMovementsMatch && method === 'GET') {
    requireAuth(ctx);
    const id = decodeURIComponent(itemMovementsMatch[1]);
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT m.*, i.item_code, i.item_name
         FROM stock_movements m
         JOIN inventory_items i ON i.id = m.item_id
         WHERE m.item_id = ?
         ORDER BY m.created_at DESC`
      )
      .all(id);
    sendJson(res, 200, rows.map(mapMovementRow));
    return true;
  }

  const itemMatch = pathname.match(/^\/api\/inventory\/([^/]+)$/);
  if (itemMatch) {
    const id = decodeURIComponent(itemMatch[1]);
    const db = getDb();

    if (method === 'PUT') {
      const user = requireAuth(ctx);
      const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'Inventory item not found');

      const body = await readJsonBody(req);
      const purchasePrice = round2(Number(body.purchasePrice ?? existing.purchase_price));
      const sellingPrice = round2(Number(body.sellingPrice ?? existing.selling_price));
      const gstRate = Number(body.gstRate ?? existing.gst_rate);
      const minimumStock = round2(Number(body.minimumStock ?? existing.minimum_stock));
      if (purchasePrice < 0 || sellingPrice < 0 || !Number.isFinite(gstRate) || gstRate < 0 || minimumStock < 0) {
        throw new HttpError(400, 'Prices, GST rate, and minimum stock cannot be negative.');
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE inventory_items SET
          item_name = ?, category = ?, manufacturer = ?, model = ?, unit = ?,
          purchase_price = ?, selling_price = ?, gst_rate = ?, hsn_code = ?,
          minimum_stock = ?, location = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        String(body.itemName ?? existing.item_name).trim(),
        String(body.category ?? existing.category).trim(),
        String(body.manufacturer ?? existing.manufacturer).trim(),
        String(body.model ?? existing.model).trim(),
        String(body.unit ?? existing.unit).trim(),
        purchasePrice,
        sellingPrice,
        gstRate,
        String(body.hsnCode ?? existing.hsn_code).trim(),
        minimumStock,
        String(body.location ?? existing.location).trim(),
        now,
        id
      );

      logAudit(user, 'inventory_item_updated', 'inventory_item', id, { itemCode: existing.item_code }, ip);
      const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
      sendJson(res, 200, mapItemRow(updated));
      return true;
    }

    if (method === 'DELETE') {
      const admin = requireRole(ctx, ['Administrator']);
      const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id) as any;
      if (!existing) throw new HttpError(404, 'Inventory item not found');
      db.prepare('DELETE FROM inventory_items WHERE id = ?').run(id);
      logAudit(admin, 'inventory_item_deleted', 'inventory_item', id, { itemCode: existing.item_code }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  return false;
}

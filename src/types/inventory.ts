export type StockMovementType =
  | 'Stock In'
  | 'Stock Out'
  | 'Adjustment'
  | 'Purchase'
  | 'Service Consumption';

export const STOCK_MOVEMENT_TYPES: StockMovementType[] = [
  'Stock In',
  'Stock Out',
  'Purchase',
  'Service Consumption',
  'Adjustment',
];

export interface InventoryItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  manufacturer: string;
  model: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  hsnCode: string;
  currentStock: number;
  minimumStock: number;
  location: string;
  isLowStock: boolean;
  stockValuePurchase: number;
  stockValueSelling: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  movementType: StockMovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  unitCost: number;
  referenceType: string | null;
  referenceId: string | null;
  notes: string;
  createdBy: string | null;
  createdAt: string;
}

export interface InventoryValuation {
  totalItems: number;
  lowStockCount: number;
  totalPurchaseValue: number;
  totalSellingValue: number;
}

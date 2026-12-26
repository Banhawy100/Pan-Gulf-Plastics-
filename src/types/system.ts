export type DepartmentId =
  | 'dashboard'
  | 'planning'
  | 'warehouse'
  | 'production'
  | 'quality'
  | 'quarantine'
  | 'recall'
  | 'settings';

export type ProtectedDepartment =
  | 'planning'
  | 'warehouse'
  | 'production'
  | 'quality'
  | 'settings';

export type OrderStatus =
  | 'PENDING_WAREHOUSE'
  | 'WAREHOUSE_APPROVED'
  | 'WAREHOUSE_REJECTED'
  | 'IN_PRODUCTION';

export type PalletQcStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'SORT'
  | 'SCRAP'
  | 'REJECTED';

export function isQuarantineQcStatus(status: PalletQcStatus): boolean {
  return status === 'SORT' || status === 'SCRAP' || status === 'REJECTED';
}

/** Returns SCRAP when a pallet has been sent to or received for crushing. */
export function getEffectiveQcStatus(
  card: Pick<
    ProductCard,
    'qcStatus' | 'quarantineDisposition' | 'scrapReceivedByProduction'
  >
): PalletQcStatus {
  if (
    card.quarantineDisposition === 'SCRAP_SENT' ||
    Boolean(card.scrapReceivedByProduction)
  ) {
    return 'SCRAP';
  }
  return card.qcStatus;
}

export type ShiftCode = 'A' | 'B' | 'C';

export interface ProductionOrder {
  id: string;
  productionOrder: string; // أمر الانتاج (UNIQUE)
  productName: string; // أسم المنتج
  machine: string; // الماكينة
  productCode: string; // كود المنتج الداخلي
  colorCode: string; // كود اللون الداخلي
  materialCode: string; // كود الخامة الداخلي
  materialName: string; // اسم الخامة
  colorName: string; // اسم اللون
  requiredQty: number; // كمية الانتاج المطلوبة
  orderDate: string; // تاريخ الطلب YYYY-MM-DD
  status: OrderStatus;
  warehouseReviewedBy?: string;
  warehouseReviewedAt?: string;
  warehouseRejectReason?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCard {
  id: string;
  orderId: string;
  // Snapshot of Planning fields (read-only after issuance)
  productionOrder: string;
  productName: string;
  machine: string;
  productCode: string;
  colorCode: string;
  materialCode: string;
  materialName: string;
  colorName: string;
  requiredQty: number;
  orderDate: string;
  // Production fields
  productionDate: string; // تاريخ الانتاج YYYY-MM-DD
  shift: ShiftCode; // الوردية
  batchNo: string; // رقم التشغيلة
  palletNumber: string; // رقم البالتة
  palletQty: number; // العدد بالبالتة
  operator: string; // المشغل
  barcode: string; // الباركود (UNIQUE)
  // Quality fields
  qcStatus: PalletQcStatus; // حالة البالتة
  qcStamp?: string; // ختم الجودة
  qcInspector?: string;
  qcControllerName?: string; // اسم مراقب الجودة (لا يضاف لكارت المنتج)
  qcNotes?: string;
  qcRejectReason?: string;
  qcCheckedAt?: string;
  // Warehouse receipt for Approved pallets
  warehouseReceived: boolean;
  warehouseReceivedBy?: string;
  warehouseReceivedAt?: string;
  // Customer delivery status after warehouse receipt
  deliveredToCustomer?: boolean;
  deliveredToCustomerBy?: string;
  deliveredToCustomerAt?: string;
  // Production quarantine transfer for Sort / Scrap pallets
  quarantineMoved: boolean;
  quarantineMovedBy?: string;
  quarantineMovedAt?: string;
  // Quality-owned Quarantine Area receipt & approval
  quarantineReceived?: boolean;
  quarantineReceivedBy?: string;
  quarantineReceivedAt?: string;
  quarantineNotes?: string;
  quarantineRejectReason?: string;
  // Disposition after Quarantine receipt (Rework -> Warehouse, Scrap -> Production)
  quarantineDisposition?: 'REWORK' | 'SCRAP_SENT';
  quarantineDispositionBy?: string;
  quarantineDispositionAt?: string;
  scrapReceivedByProduction?: boolean;
  scrapReceivedByProductionBy?: string;
  scrapReceivedByProductionAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogItem {
  id: string;
  productName: string; // أسم المنتج
  machine: string; // الماكينة
  productCode: string; // كود المنتج الداخلي
  colorCode: string; // كود اللون الداخلي
  materialCode: string; // كود الخامة الداخلي
  materialName: string; // اسم الخامة
  colorName: string; // اسم اللون
}

export interface OperatorItem {
  id: string;
  name: string;
  defaultShift: ShiftCode;
}

export type PermissionKey =
  | 'create_order'
  | 'approve_warehouse'
  | 'receive_pallets'
  | 'issue_card'
  | 'move_quarantine'
  | 'qc_inspect'
  | 'print_card'
  | 'manage_settings';

export const MAX_USERS_PER_DEPARTMENT = 6;

export interface AuthSlot {
  slotNumber: number;
  label: string;
  passwordHash: string;
  isDefault: boolean;
  active: boolean;
  permissions: PermissionKey[];
  updatedAt: string;
}

export interface DepartmentAuth {
  department: ProtectedDepartment;
  slots: AuthSlot[];
}

export interface ActiveSession {
  department: ProtectedDepartment;
  slotNumber: number;
  label: string;
  permissions: PermissionKey[];
  unlockedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  department: ProtectedDepartment;
  actor: string;
  action: string;
  entityRef: string;
  details: string;
}

export interface BackupPayload {
  schemaVersion: 1;
  app: 'pan-gulf-product-cards';
  exportedAt: string;
  checksum: string;
  data: {
    orders: ProductionOrder[];
    cards: ProductCard[];
    catalog: CatalogItem[];
    operators: OperatorItem[];
    auth: DepartmentAuth[];
    auditLog: AuditLogEntry[];
  };
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}

export const DEPARTMENT_LABELS: Record<DepartmentId, string> = {
  dashboard: 'الرئيسية',
  planning: 'التخطيط',
  warehouse: 'المخازن',
  production: 'الانتاج',
  quality: 'الجودة',
  quarantine: 'منطقة المحجوزات',
  recall: 'استدعاء',
  settings: 'الضبط',
};

export const SHIFT_LABELS: Record<ShiftCode, string> = {
  A: 'الوردية A (الصباحية)',
  B: 'الوردية B (المسائية)',
  C: 'الوردية C (الليلية)',
};

export const QC_STATUS_META: Record<
  PalletQcStatus,
  { ar: string; en: string; short: string }
> = {
  PENDING: { ar: 'بانتظار فحص الجودة', en: 'Pending QC', short: 'معلق' },
  APPROVED: { ar: 'موافقة', en: 'Approved', short: 'Approved' },
  SORT: { ar: 'فرز', en: 'Sort', short: 'Sort' },
  SCRAP: { ar: 'تكسير', en: 'Scrap', short: 'Scrap' },
  REJECTED: { ar: 'مرفوض (إعادة للإنتاج)', en: 'Rejected', short: 'مرفوض' },
};

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { ar: string; short: string }
> = {
  PENDING_WAREHOUSE: { ar: 'بانتظار موافقة المخازن', short: 'انتظار المخازن' },
  WAREHOUSE_APPROVED: { ar: 'معتمد من المخازن — جاهز للإنتاج', short: 'معتمد' },
  WAREHOUSE_REJECTED: { ar: 'مرفوض من المخازن', short: 'مرفوض' },
  IN_PRODUCTION: { ar: 'قيد التشغيل وإصدار الكروت', short: 'قيد الإنتاج' },
};

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  create_order: 'إصدار طلب تشغيل منتج',
  approve_warehouse: 'موافقة / رفض أوامر الشغل',
  receive_pallets: 'استلام البالتات المقبولة',
  issue_card: 'إصدار كارت تعريف المنتج',
  move_quarantine: 'نقل المحجوزات (فرز / تكسير)',
  qc_inspect: 'فحص واعتماد الجودة',
  print_card: 'طباعة كارت المنتج',
  manage_settings: 'إدارة الضبط والصلاحيات والنسخ الاحتياطي',
};

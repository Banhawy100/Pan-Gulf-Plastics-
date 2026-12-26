import {
  AuditLogEntry,
  BackupPayload,
  CatalogItem,
  DepartmentAuth,
  MAX_USERS_PER_DEPARTMENT,
  OperatorItem,
  PermissionKey,
  ProductCard,
  ProductionOrder,
  ProtectedDepartment,
} from '../types/system';
import { generateId, hashPassword, sha256Hex } from './crypto';
import { normalizeOrderKey } from './barcode';

const DB_NAME = 'pan_gulf_product_card_db';
// Version 2 adds high-volume indexes designed for 3 years × 150,000 pallets = 450,000 records
const DB_VERSION = 2;

export const THREE_YEAR_TARGET_PALLETS = 450_000;
export const YEARLY_TARGET_PALLETS = 150_000;
const RESTORE_BATCH_SIZE = 5_000;
const SKIP_SEED_KEY = 'pg_skip_default_seed';

const STORES = {
  orders: 'orders',
  cards: 'cards',
  catalog: 'catalog',
  operators: 'operators',
  auth: 'auth',
  auditLog: 'auditLog',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function ensureIndex(
  store: IDBObjectStore,
  name: string,
  keyPath: string,
  options?: IDBIndexParameters
) {
  if (!store.indexNames.contains(name)) {
    store.createIndex(name, keyPath, options);
  }
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const req = event.target as IDBOpenDBRequest;
      const db = req.result;
      const tx = req.transaction!;

      let orderStore: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORES.orders)) {
        orderStore = db.createObjectStore(STORES.orders, { keyPath: 'id' });
      } else {
        orderStore = tx.objectStore(STORES.orders);
      }
      ensureIndex(orderStore, 'productionOrderKey', 'productionOrderKey', {
        unique: true,
      });
      ensureIndex(orderStore, 'status', 'status', { unique: false });
      ensureIndex(orderStore, 'createdAt', 'createdAt', { unique: false });

      let cardStore: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORES.cards)) {
        cardStore = db.createObjectStore(STORES.cards, { keyPath: 'id' });
      } else {
        cardStore = tx.objectStore(STORES.cards);
      }
      ensureIndex(cardStore, 'barcode', 'barcode', { unique: true });
      ensureIndex(cardStore, 'orderId', 'orderId', { unique: false });
      ensureIndex(cardStore, 'qcStatus', 'qcStatus', { unique: false });
      ensureIndex(cardStore, 'productionOrder', 'productionOrder', {
        unique: false,
      });
      ensureIndex(cardStore, 'productionDate', 'productionDate', {
        unique: false,
      });
      ensureIndex(cardStore, 'createdAt', 'createdAt', { unique: false });

      if (!db.objectStoreNames.contains(STORES.catalog)) {
        db.createObjectStore(STORES.catalog, { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains(STORES.operators)) {
        db.createObjectStore(STORES.operators, { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains(STORES.auth)) {
        db.createObjectStore(STORES.auth, { keyPath: 'department' });
      }

      let auditStore: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORES.auditLog)) {
        auditStore = db.createObjectStore(STORES.auditLog, { keyPath: 'id' });
      } else {
        auditStore = tx.objectStore(STORES.auditLog);
      }
      ensureIndex(auditStore, 'timestamp', 'timestamp', { unique: false });
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(
        request.error || new Error('تعذر فتح قاعدة البيانات المحلية IndexedDB')
      );
    };
  });

  return dbPromise;
}

function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

function putInStore<T>(
  db: IDBDatabase,
  storeName: string,
  value: T
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function deleteFromStore(
  db: IDBDatabase,
  storeName: string,
  key: IDBValidKey
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const DEFAULT_CATALOG: CatalogItem[] = [
  {
    id: 'cat_1',
    productName: 'غطاء عبوة مياه 30/25 مم',
    machine: 'SACMI CCM 24',
    productCode: 'P55555',
    colorCode: 'C-102',
    materialCode: 'M-HDPE-01',
    materialName: 'HDPE بولي إيثيلين عالي الكثافة',
    colorName: 'أزرق سماوي',
  },
  {
    id: 'cat_2',
    productName: 'بريفورم زجاجة 1.5 لتر 28 جم',
    machine: 'HUSKY H300',
    productCode: 'P40120',
    colorCode: 'C-001',
    materialCode: 'M-PET-04',
    materialName: 'PET بولي إيثيلين تيريفثالات',
    colorName: 'شفاف طبيعي',
  },
  {
    id: 'cat_3',
    productName: 'جركن زيوت صناعية 5 لتر',
    machine: 'BEKUM H121',
    productCode: 'P70210',
    colorCode: 'C-305',
    materialCode: 'M-HDPE-08',
    materialName: 'HDPE نفخ ثقيل',
    colorName: 'رمادي معدني',
  },
  {
    id: 'cat_4',
    productName: 'غطاء مشروبات غازية CSD 28 مم',
    machine: 'SACMI CCM 32',
    productCode: 'P55890',
    colorCode: 'C-210',
    materialCode: 'M-HDPE-02',
    materialName: 'HDPE درجات غذائية',
    colorName: 'أحمر قياسي',
  },
  {
    id: 'cat_5',
    productName: 'صندوق تعبئة ألبان 12 عبوة',
    machine: 'HAITIAN MA3200',
    productCode: 'P81040',
    colorCode: 'C-412',
    materialCode: 'M-PP-03',
    materialName: 'PP بولي بروبيلين مقاوم للصدمات',
    colorName: 'أخضر داكن',
  },
];

const DEFAULT_OPERATORS: OperatorItem[] = [
  { id: 'op_1', name: 'أحمد محمود', defaultShift: 'A' },
  { id: 'op_2', name: 'محمد حسن', defaultShift: 'A' },
  { id: 'op_3', name: 'كريم السيد', defaultShift: 'B' },
  { id: 'op_4', name: 'إسلام عبد الرحمن', defaultShift: 'B' },
  { id: 'op_5', name: 'يوسف إبراهيم', defaultShift: 'C' },
];

export const DEFAULT_DEPT_PERMISSIONS: Record<
  ProtectedDepartment,
  PermissionKey[]
> = {
  planning: ['create_order', 'print_card'],
  warehouse: ['approve_warehouse', 'receive_pallets', 'print_card'],
  production: ['issue_card', 'move_quarantine', 'print_card'],
  quality: ['qc_inspect', 'print_card'],
  settings: [
    'create_order',
    'approve_warehouse',
    'receive_pallets',
    'issue_card',
    'move_quarantine',
    'qc_inspect',
    'print_card',
    'manage_settings',
  ],
};

async function buildDefaultAuth(): Promise<DepartmentAuth[]> {
  const now = new Date().toISOString();
  const hash1 = await hashPassword('1111');
  const hash2 = await hashPassword('2222');
  const depts: ProtectedDepartment[] = [
    'planning',
    'warehouse',
    'production',
    'quality',
    'settings',
  ];

  return depts.map((department) => ({
    department,
    slots: [
      {
        slotNumber: 1,
        label: 'مستخدم 1 (أساسي)',
        passwordHash: hash1,
        isDefault: true,
        active: true,
        permissions: [...DEFAULT_DEPT_PERMISSIONS[department]],
        updatedAt: now,
      },
      {
        slotNumber: 2,
        label: 'مستخدم 2 (احتياطي / مشرف)',
        passwordHash: hash2,
        isDefault: true,
        active: true,
        permissions: [...DEFAULT_DEPT_PERMISSIONS[department]],
        updatedAt: now,
      },
    ],
  }));
}

export interface DatabaseSnapshot {
  orders: ProductionOrder[];
  cards: ProductCard[];
  catalog: CatalogItem[];
  operators: OperatorItem[];
  auth: DepartmentAuth[];
  auditLog: AuditLogEntry[];
}

export async function initializeAndLoadAll(): Promise<DatabaseSnapshot> {
  const db = await openDatabase();

  let [orders, cards, catalog, operators, auth, auditLog] = await Promise.all([
    getAllFromStore<ProductionOrder>(db, STORES.orders),
    getAllFromStore<ProductCard>(db, STORES.cards),
    getAllFromStore<CatalogItem>(db, STORES.catalog),
    getAllFromStore<OperatorItem>(db, STORES.operators),
    getAllFromStore<DepartmentAuth>(db, STORES.auth),
    getAllFromStore<AuditLogEntry>(db, STORES.auditLog),
  ]);

  const skipDefaultSeed =
    typeof localStorage !== 'undefined' &&
    localStorage.getItem(SKIP_SEED_KEY) === '1';

  if (catalog.length === 0 && !skipDefaultSeed) {
    const tx = db.transaction(STORES.catalog, 'readwrite');
    const store = tx.objectStore(STORES.catalog);
    for (const item of DEFAULT_CATALOG) store.put(item);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    catalog = [...DEFAULT_CATALOG];
  }

  if (operators.length === 0 && !skipDefaultSeed) {
    const tx = db.transaction(STORES.operators, 'readwrite');
    const store = tx.objectStore(STORES.operators);
    for (const item of DEFAULT_OPERATORS) store.put(item);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    operators = [...DEFAULT_OPERATORS];
  }

  if (auth.length === 0) {
    const defaults = await buildDefaultAuth();
    const tx = db.transaction(STORES.auth, 'readwrite');
    const store = tx.objectStore(STORES.auth);
    for (const item of defaults) store.put(item);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    auth = defaults;
  } else {
    // Normalize any legacy auth records cleanly to up to 6 slots
    auth = auth.map((entry) => ({
      ...entry,
      slots: Array.isArray(entry.slots)
        ? entry.slots.slice(0, MAX_USERS_PER_DEPARTMENT)
        : [],
    }));
  }

  // Sort orders & cards newest first
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  cards.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  auditLog.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return { orders, cards, catalog, operators, auth, auditLog };
}

export async function addAuditLog(
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): Promise<AuditLogEntry> {
  const db = await openDatabase();
  const full: AuditLogEntry = {
    ...entry,
    id: generateId('log'),
    timestamp: new Date().toISOString(),
  };
  await putInStore(db, STORES.auditLog, full);
  return full;
}

export async function saveOrder(order: ProductionOrder): Promise<void> {
  const db = await openDatabase();
  const record = {
    ...order,
    productionOrderKey: normalizeOrderKey(order.productionOrder),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.orders, 'readwrite');
    tx.objectStore(STORES.orders).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const err = tx.error;
      if (err && err.name === 'ConstraintError') {
        reject(new Error('DUPLICATE_ORDER'));
      } else {
        reject(err || new Error('فشل حفظ أمر الشغل'));
      }
    };
  });
}

export async function saveCard(card: ProductCard): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.cards, 'readwrite');
    tx.objectStore(STORES.cards).put(card);
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const err = tx.error;
      if (err && err.name === 'ConstraintError') {
        reject(new Error('DUPLICATE_BARCODE'));
      } else {
        reject(err || new Error('فشل حفظ كارت المنتج'));
      }
    };
  });
}

export async function saveCatalogItem(item: CatalogItem): Promise<void> {
  const db = await openDatabase();
  await putInStore(db, STORES.catalog, item);
}

export async function deleteCatalogItem(id: string): Promise<void> {
  const db = await openDatabase();
  await deleteFromStore(db, STORES.catalog, id);
}

export async function replaceCatalog(items: CatalogItem[]): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.catalog, 'readwrite');
    const store = tx.objectStore(STORES.catalog);
    store.clear();
    for (const item of items) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveOperator(item: OperatorItem): Promise<void> {
  const db = await openDatabase();
  await putInStore(db, STORES.operators, item);
}

export async function deleteOperator(id: string): Promise<void> {
  const db = await openDatabase();
  await deleteFromStore(db, STORES.operators, id);
}

export async function saveDepartmentAuth(item: DepartmentAuth): Promise<void> {
  const db = await openDatabase();
  const normalized: DepartmentAuth = {
    ...item,
    slots: item.slots.slice(0, MAX_USERS_PER_DEPARTMENT),
  };
  await putInStore(db, STORES.auth, normalized);
}

/**
 * Dynamically derives the backup filename from the current application name (document.title).
 * Removes forbidden filesystem characters while preserving Arabic and English letters.
 */
export function getBackupFilename(): string {
  const rawName =
    typeof document !== 'undefined' && document.title.trim()
      ? document.title.trim()
      : 'Pan Gulf Plastics';
  const sanitized = rawName
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${sanitized || 'backup'}.json`;
}

/**
 * Creates a compact, memory-safe JSON Blob backup suitable for large datasets (up to 450,000+ pallets).
 * Builds the JSON in chunks so it avoids giant intermediate pretty-printed strings.
 */
export async function createBackupBlob(): Promise<{
  blob: Blob;
  filename: string;
  ordersCount: number;
  cardsCount: number;
}> {
  const snapshot = await initializeAndLoadAll();
  const useFullChecksum = snapshot.cards.length <= 50_000;

  let checksum = '';
  if (useFullChecksum) {
    checksum = await sha256Hex(JSON.stringify(snapshot));
  } else {
    // Fast structural integrity fingerprint for very large 3-year archives
    const firstBarcode = snapshot.cards[0]?.barcode || '';
    const lastBarcode =
      snapshot.cards[snapshot.cards.length - 1]?.barcode || '';
    checksum =
      'fp:' +
      (await sha256Hex(
        `${snapshot.orders.length}|${snapshot.cards.length}|${snapshot.catalog.length}|${firstBarcode}|${lastBarcode}`
      ));
  }

  const writeChunkedArray = <T,>(parts: BlobPart[], items: T[]) => {
    parts.push('[');
    for (let i = 0; i < items.length; i += RESTORE_BATCH_SIZE) {
      const slice = items.slice(i, i + RESTORE_BATCH_SIZE);
      const serialized = slice.map((item) => JSON.stringify(item)).join(',');
      if (i > 0) parts.push(',');
      parts.push(serialized);
    }
    parts.push(']');
  };

  const parts: BlobPart[] = [
    `{"schemaVersion":1,"app":"pan-gulf-product-cards","exportedAt":${JSON.stringify(
      new Date().toISOString()
    )},"checksum":${JSON.stringify(checksum)},"data":{"orders":`,
  ];
  writeChunkedArray(parts, snapshot.orders);
  parts.push(',"cards":');
  writeChunkedArray(parts, snapshot.cards);
  parts.push(',"catalog":');
  writeChunkedArray(parts, snapshot.catalog);
  parts.push(',"operators":');
  writeChunkedArray(parts, snapshot.operators);
  parts.push(',"auth":');
  writeChunkedArray(parts, snapshot.auth);
  parts.push(',"auditLog":');
  writeChunkedArray(parts, snapshot.auditLog);
  parts.push('}}');

  return {
    blob: new Blob(parts, { type: 'application/json;charset=utf-8' }),
    filename: getBackupFilename(),
    ordersCount: snapshot.orders.length,
    cardsCount: snapshot.cards.length,
  };
}

async function clearStore(db: IDBDatabase, storeName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function writeStoreBatched<T>(
  db: IDBDatabase,
  storeName: string,
  rows: T[],
  mapRow?: (row: T) => unknown
): Promise<void> {
  await clearStore(db, storeName);
  for (let i = 0; i < rows.length; i += RESTORE_BATCH_SIZE) {
    const batch = rows.slice(i, i + RESTORE_BATCH_SIZE);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const row of batch) {
        store.put(mapRow ? mapRow(row) : row);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error || new Error(`فشل استرجاع بيانات ${storeName}`));
    });
  }
}

export async function verifyAndRestoreBackup(
  rawJson: string
): Promise<DatabaseSnapshot> {
  let parsed: BackupPayload;
  try {
    parsed = JSON.parse(rawJson) as BackupPayload;
  } catch {
    throw new Error('ملف النسخة الاحتياطية غير صالح (صيغة JSON غير صحيحة).');
  }

  if (
    !parsed ||
    parsed.app !== 'pan-gulf-product-cards' ||
    parsed.schemaVersion !== 1 ||
    !parsed.data
  ) {
    throw new Error(
      'هذا الملف ليس نسخة احتياطية خاصة بهذا النظام.'
    );
  }

  const {
    orders = [],
    cards = [],
    catalog = [],
    operators = [],
    auth = [],
    auditLog = [],
  } = parsed.data;

  if (parsed.checksum && parsed.checksum.startsWith('fp:')) {
    const firstBarcode = cards[0]?.barcode || '';
    const lastBarcode = cards[cards.length - 1]?.barcode || '';
    const expectedFp =
      'fp:' +
      (await sha256Hex(
        `${orders.length}|${cards.length}|${catalog.length}|${firstBarcode}|${lastBarcode}`
      ));
    if (parsed.checksum !== expectedFp) {
      throw new Error(
        'فشل التحقق من سلامة النسخة الاحتياطية (بصمة التحقق غير مطابقة).'
      );
    }
  } else if (parsed.checksum) {
    const expectedChecksum = await sha256Hex(JSON.stringify(parsed.data));
    if (parsed.checksum !== expectedChecksum) {
      throw new Error(
        'فشل التحقق من سلامة البيانات (Checksum غير مطابق). قد يكون الملف معدلاً أو تالفاً.'
      );
    }
  }

  const db = await openDatabase();
  await writeStoreBatched(db, STORES.orders, orders, (order) => ({
    ...order,
    productionOrderKey: normalizeOrderKey(order.productionOrder),
  }));
  await writeStoreBatched(db, STORES.cards, cards);
  await writeStoreBatched(db, STORES.catalog, catalog);
  await writeStoreBatched(db, STORES.operators, operators);
  await writeStoreBatched(db, STORES.auth, auth, (entry) => ({
    ...entry,
    slots: Array.isArray(entry.slots)
      ? entry.slots.slice(0, MAX_USERS_PER_DEPARTMENT)
      : [],
  }));
  await writeStoreBatched(db, STORES.auditLog, auditLog);

  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(SKIP_SEED_KEY);
  }

  return initializeAndLoadAll();
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.persist === 'function'
  ) {
    try {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

export interface StorageCapacityInfo {
  usageMB: number | null;
  quotaMB: number | null;
  persisted: boolean;
  targetPallets: number;
  estimatedTargetMB: number;
  sufficientForThreeYears: boolean | null;
}

export async function getStorageCapacityInfo(): Promise<StorageCapacityInfo> {
  const estimatedTargetMB = 320; // ~740 bytes avg per card × 450,000 pallets ≈ 320 MB
  let usageMB: number | null = null;
  let quotaMB: number | null = null;
  let persisted = false;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') {
          usageMB = Number((est.usage / (1024 * 1024)).toFixed(2));
        }
        if (typeof est.quota === 'number') {
          quotaMB = Math.round(est.quota / (1024 * 1024));
        }
      }
    } catch {
      // Ignore storage estimate errors in restricted contexts
    }
  }

  return {
    usageMB,
    quotaMB,
    persisted,
    targetPallets: THREE_YEAR_TARGET_PALLETS,
    estimatedTargetMB,
    sufficientForThreeYears:
      quotaMB !== null ? quotaMB >= estimatedTargetMB : null,
  };
}

export async function clearAllDatabaseData(): Promise<DatabaseSnapshot> {
  const db = await openDatabase();
  const defaultAuth = await buildDefaultAuth();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [
        STORES.orders,
        STORES.cards,
        STORES.catalog,
        STORES.operators,
        STORES.auth,
        STORES.auditLog,
      ],
      'readwrite'
    );
    tx.objectStore(STORES.orders).clear();
    tx.objectStore(STORES.cards).clear();
    tx.objectStore(STORES.catalog).clear();
    tx.objectStore(STORES.operators).clear();
    tx.objectStore(STORES.auditLog).clear();
    const authStore = tx.objectStore(STORES.auth);
    authStore.clear();
    for (const entry of defaultAuth) {
      authStore.put(entry);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('فشل مسح قاعدة البيانات'));
  });

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SKIP_SEED_KEY, '1');
  }

  return {
    orders: [],
    cards: [],
    catalog: [],
    operators: [],
    auth: defaultAuth,
    auditLog: [],
  };
}

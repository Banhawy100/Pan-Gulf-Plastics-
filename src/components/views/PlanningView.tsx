import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FileDown,
  FileUp,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  ProductionOrder,
} from '../../types/system';
import { generateId, todayIsoDate } from '../../lib/crypto';
import { normalizeOrderKey } from '../../lib/barcode';
import { downloadCatalogExcel, parseCatalogExcel } from '../../lib/excel';
import { usePreferences } from '../../lib/i18n';
import { ConfirmDialog } from '../ConfirmDialog';

interface PlanningViewProps {
  orders: ProductionOrder[];
  catalog: CatalogItem[];
  actorLabel: string;
  onCreateOrder: (order: ProductionOrder) => Promise<void>;
  onAddCatalogItem: (item: CatalogItem) => Promise<void>;
  onUpdateCatalogItem: (item: CatalogItem) => Promise<void>;
  onDeleteCatalogItem: (id: string) => Promise<void>;
  onReplaceCatalog: (items: CatalogItem[]) => Promise<void>;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

type CatalogFieldKey = keyof Omit<CatalogItem, 'id'>;
type CatalogGroupKey = 'product' | 'machine' | 'material' | 'color';

const ALL_CATALOG_FIELDS: CatalogFieldKey[] = [
  'productName',
  'machine',
  'productCode',
  'colorCode',
  'materialCode',
  'materialName',
  'colorName',
];

const CATALOG_GROUPS: Array<{
  key: CatalogGroupKey;
  ar: string;
  en: string;
  nameField: CatalogFieldKey;
  nameAr: string;
  nameEn: string;
  codeField: CatalogFieldKey | null;
  codeAr?: string;
  codeEn?: string;
}> = [
  {
    key: 'product',
    ar: 'أسم المنتج + كود المنتج',
    en: 'Product + Code',
    nameField: 'productName',
    nameAr: 'أسم المنتج',
    nameEn: 'Product Name',
    codeField: 'productCode',
    codeAr: 'كود المنتج الداخلي',
    codeEn: 'Product Code',
  },
  {
    key: 'machine',
    ar: 'الماكينة',
    en: 'Machine',
    nameField: 'machine',
    nameAr: 'اسم الماكينة',
    nameEn: 'Machine Name',
    codeField: null,
  },
  {
    key: 'material',
    ar: 'اسم الخامة + كود الخامة',
    en: 'Material + Code',
    nameField: 'materialName',
    nameAr: 'اسم الخامة',
    nameEn: 'Material Name',
    codeField: 'materialCode',
    codeAr: 'كود الخامة الداخلي',
    codeEn: 'Material Code',
  },
  {
    key: 'color',
    ar: 'اسم اللون + كود اللون',
    en: 'Color + Code',
    nameField: 'colorName',
    nameAr: 'اسم اللون',
    nameEn: 'Color Name',
    codeField: 'colorCode',
    codeAr: 'كود اللون الداخلي',
    codeEn: 'Color Code',
  },
];

export function PlanningView({
  orders,
  catalog,
  actorLabel,
  onCreateOrder,
  onAddCatalogItem,
  onUpdateCatalogItem,
  onDeleteCatalogItem,
  onReplaceCatalog,
  onNotify,
}: PlanningViewProps) {
  const { t, isAr, orderStatusLabel } = usePreferences();
  const [activeTab, setActiveTab] = useState<'orders' | 'catalog'>('orders');
  const [formOpen, setFormOpen] = useState(true);
  const [productionOrder, setProductionOrder] = useState('');
  const [productName, setProductName] = useState('');
  const [machine, setMachine] = useState('');
  const [productCode, setProductCode] = useState('');
  const [colorCode, setColorCode] = useState('');
  const [materialCode, setMaterialCode] = useState('');
  const [materialName, setMaterialName] = useState('');
  const [colorName, setColorName] = useState('');
  const [requiredQty, setRequiredQty] = useState('');
  const [orderDate, setOrderDate] = useState(todayIsoDate());
  const [duplicateError, setDuplicateError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Search & filter state for Manufacturing Orders table
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Catalog (مستلزمات الإنتاج) management state
  const [newItemName, setNewItemName] = useState('');
  const [newItemCode, setNewItemCode] = useState('');
  const [newItemGroup, setNewItemGroup] = useState<CatalogGroupKey>('product');
  const [catalogFilter, setCatalogFilter] = useState<'ALL' | CatalogGroupKey>(
    'ALL'
  );
  const [catalogSearch, setCatalogSearch] = useState('');
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingExcelItems, setPendingExcelItems] = useState<
    CatalogItem[] | null
  >(null);

  const uniqueProductNames = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.productName).filter(Boolean))),
    [catalog]
  );
  const uniqueMachines = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.machine).filter(Boolean))),
    [catalog]
  );
  const uniqueProductCodes = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.productCode).filter(Boolean))),
    [catalog]
  );
  const uniqueColorCodes = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.colorCode).filter(Boolean))),
    [catalog]
  );
  const uniqueMaterialCodes = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.materialCode).filter(Boolean))),
    [catalog]
  );
  const uniqueMaterialNames = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.materialName).filter(Boolean))),
    [catalog]
  );
  const uniqueColorNames = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.colorName).filter(Boolean))),
    [catalog]
  );

  const getGroupMeta = (key: CatalogGroupKey) =>
    CATALOG_GROUPS.find((g) => g.key === key) || CATALOG_GROUPS[0];

  const getGroupLabel = (key: CatalogGroupKey) => {
    const meta = getGroupMeta(key);
    return isAr ? meta.ar : meta.en;
  };

  // Deduplicated grouped entries for each category (for counts & filtered table)
  const buildGroupEntries = (
    groupKey: CatalogGroupKey,
    searchText = ''
  ): Array<{ name: string; code: string; rowIds: string[] }> => {
    const meta = getGroupMeta(groupKey);
    const q = searchText.trim().toLowerCase();
    const map = new Map<
      string,
      { name: string; code: string; rowIds: string[] }
    >();
    for (const item of catalog) {
      const name = (item[meta.nameField] || '').trim();
      const code = meta.codeField ? (item[meta.codeField] || '').trim() : '';
      if (!name && !code) continue;
      if (
        q &&
        !name.toLowerCase().includes(q) &&
        !code.toLowerCase().includes(q)
      ) {
        continue;
      }
      const pairKey = `${name.toLowerCase()}||${code.toLowerCase()}`;
      const existing = map.get(pairKey);
      if (existing) {
        existing.rowIds.push(item.id);
      } else {
        map.set(pairKey, { name, code, rowIds: [item.id] });
      }
    }
    return Array.from(map.values());
  };

  const groupCounts = useMemo(
    () => ({
      product: buildGroupEntries('product').length,
      machine: buildGroupEntries('machine').length,
      material: buildGroupEntries('material').length,
      color: buildGroupEntries('color').length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog]
  );

  const filteredGroupEntries = useMemo(() => {
    if (catalogFilter === 'ALL') return [];
    return buildGroupEntries(catalogFilter, catalogSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, catalogFilter, catalogSearch]);

  const filteredCatalogRows = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalog.filter((item) => {
      if (!q) return true;
      return ALL_CATALOG_FIELDS.some((field) =>
        (item[field] || '').toLowerCase().includes(q)
      );
    });
  }, [catalog, catalogSearch]);

  // Auto-fill linked Code <-> Name handlers in the New Production Order form
  const handleSelectProductName = (value: string) => {
    setProductName(value);
    if (!value) {
      setProductCode('');
      return;
    }
    const match = catalog.find(
      (c) => c.productName.trim() === value.trim() && c.productCode.trim()
    );
    if (match) setProductCode(match.productCode);
  };

  const handleSelectProductCode = (value: string) => {
    setProductCode(value);
    if (!value) {
      setProductName('');
      return;
    }
    const match = catalog.find(
      (c) => c.productCode.trim() === value.trim() && c.productName.trim()
    );
    if (match) setProductName(match.productName);
  };

  const handleSelectMaterialName = (value: string) => {
    setMaterialName(value);
    if (!value) {
      setMaterialCode('');
      return;
    }
    const match = catalog.find(
      (c) => c.materialName.trim() === value.trim() && c.materialCode.trim()
    );
    if (match) setMaterialCode(match.materialCode);
  };

  const handleSelectMaterialCode = (value: string) => {
    setMaterialCode(value);
    if (!value) {
      setMaterialName('');
      return;
    }
    const match = catalog.find(
      (c) => c.materialCode.trim() === value.trim() && c.materialName.trim()
    );
    if (match) setMaterialName(match.materialName);
  };

  const handleSelectColorName = (value: string) => {
    setColorName(value);
    if (!value) {
      setColorCode('');
      return;
    }
    const match = catalog.find(
      (c) => c.colorName.trim() === value.trim() && c.colorCode.trim()
    );
    if (match) setColorCode(match.colorCode);
  };

  const handleSelectColorCode = (value: string) => {
    setColorCode(value);
    if (!value) {
      setColorName('');
      return;
    }
    const match = catalog.find(
      (c) => c.colorCode.trim() === value.trim() && c.colorName.trim()
    );
    if (match) setColorName(match.colorName);
  };

  const checkDuplicate = (value: string): boolean => {
    const key = normalizeOrderKey(value);
    if (!key) return false;
    return orders.some((o) => normalizeOrderKey(o.productionOrder) === key);
  };

  const handleOrderNumberChange = (val: string) => {
    setProductionOrder(val);
    setDuplicateError(checkDuplicate(val));
  };

  const resetForm = () => {
    setProductionOrder('');
    setProductName('');
    setMachine('');
    setProductCode('');
    setColorCode('');
    setMaterialCode('');
    setMaterialName('');
    setColorName('');
    setRequiredQty('');
    setOrderDate(todayIsoDate());
    setDuplicateError(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedOrder = productionOrder.trim();

    if (!trimmedOrder) {
      onNotify(
        'error',
        t('أمر الإنتاج مطلوب', 'Production order required'),
        t(
          'يرجى إدخال رقم أمر الإنتاج قبل التأكيد.',
          'Please enter a production order number before submitting.'
        )
      );
      return;
    }

    if (checkDuplicate(trimmedOrder)) {
      setDuplicateError(true);
      onNotify(
        'error',
        t(
          'لم يتم اكتمال العملية — أمر شغل مكرر',
          'Blocked — duplicate production order'
        ),
        t(
          `يوجد أمر شغل قديم مسجل بنفس الرقم (${trimmedOrder}). يرجى إدخال رقم أمر إنتاج مختلف.`,
          `An existing order is already registered with number (${trimmedOrder}). Please enter a different number.`
        )
      );
      return;
    }

    if (!productName.trim() || !productCode.trim() || !machine.trim()) {
      onNotify(
        'error',
        t('بيانات غير مكتملة', 'Incomplete details'),
        t(
          'يرجى اختيار اسم المنتج وكود المنتج الداخلي واسم الماكينة.',
          'Please select the product name, internal product code, and machine.'
        )
      );
      return;
    }

    const qtyNum = Number(requiredQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onNotify(
        'error',
        t('كمية غير صالحة', 'Invalid quantity'),
        t(
          'يرجى إدخال كمية إنتاج مطلوبة أكبر من صفر.',
          'Please enter a required production quantity greater than zero.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const newOrder: ProductionOrder = {
        id: generateId('ord'),
        productionOrder: trimmedOrder,
        productName: productName.trim(),
        machine: machine.trim(),
        productCode: productCode.trim(),
        colorCode: colorCode.trim(),
        materialCode: materialCode.trim(),
        materialName: materialName.trim(),
        colorName: colorName.trim(),
        requiredQty: qtyNum,
        orderDate,
        status: 'PENDING_WAREHOUSE',
        createdBy: actorLabel,
        createdAt: now,
        updatedAt: now,
      };
      await onCreateOrder(newOrder);
      resetForm();
      onNotify(
        'success',
        t(
          'تم إرسال طلب تشغيل المنتج إلى المخازن',
          'Production order sent to Warehouse'
        ),
        t(
          `تم تسجيل أمر الإنتاج ${trimmedOrder} بنجاح ويظهر الآن في إشعارات قسم المخازن.`,
          `Order ${trimmedOrder} was saved and now appears in Warehouse notifications.`
        )
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_ORDER') {
        setDuplicateError(true);
        onNotify(
          'error',
          t(
            'لم يتم اكتمال العملية — أمر شغل مكرر',
            'Blocked — duplicate production order'
          ),
          t(
            `يوجد أمر شغل قديم مسجل بنفس الرقم (${trimmedOrder}).`,
            `An existing order is already registered with number (${trimmedOrder}).`
          )
        );
      } else {
        onNotify(
          'error',
          t('خطأ أثناء الحفظ', 'Save failed'),
          t(
            'تعذر تسجيل أمر الشغل في قاعدة البيانات.',
            'Could not save the production order to the database.'
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'ALL' && order.status !== statusFilter) return false;
      if (!q) return true;
      return [
        order.productionOrder,
        order.productName,
        order.machine,
        order.productCode,
        order.colorCode,
        order.materialCode,
        order.materialName,
        order.colorName,
        order.orderDate,
        String(order.requiredQty),
      ].some((field) => field.toLowerCase().includes(q));
    });
  }, [orders, searchQuery, statusFilter]);

  const handleExcelUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const items = await parseCatalogExcel(file);
      setPendingExcelItems(items);
    } catch (err) {
      onNotify(
        'error',
        t('خطأ في قراءة ملف الإكسيل', 'Failed to read Excel file'),
        err instanceof Error
          ? err.message
          : t('تعذر تحليل الملف.', 'Could not parse the file.')
      );
    }
  };

  const confirmReplaceCatalog = async () => {
    if (!pendingExcelItems) return;
    await onReplaceCatalog(pendingExcelItems);
    onNotify(
      'success',
      t(
        'تم تحديث بيانات مستلزمات الإنتاج',
        'Product catalog updated'
      ),
      t(
        `تم استيراد ${pendingExcelItems.length} صنف بنجاح وتحديث القوائم المنسدلة في التخطيط.`,
        `Imported ${pendingExcelItems.length} items and refreshed Planning dropdowns.`
      )
    );
    setPendingExcelItems(null);
  };

  const handleAddSingleCatalog = async (e: FormEvent) => {
    e.preventDefault();
    const meta = getGroupMeta(newItemGroup);
    const trimmedName = newItemName.trim();
    const trimmedCode = meta.codeField ? newItemCode.trim() : '';

    if (!trimmedName) {
      onNotify(
        'warning',
        t(
          `${isAr ? meta.nameAr : meta.nameEn} مطلوب`,
          `${meta.nameEn} required`
        ),
        t(
          'يرجى كتابة الاسم المطلوب قبل الضغط على إضافة.',
          'Please enter the name before clicking Add.'
        )
      );
      return;
    }

    if (meta.codeField && !trimmedCode) {
      onNotify(
        'warning',
        t(
          `${meta.codeAr} مطلوب`,
          `${meta.codeEn} required`
        ),
        t(
          'يرجى كتابة الكود المرتبط بهذا الصنف ليتم تدوينه تلقائياً عند الاختيار.',
          'Please enter the linked code so it auto-fills when selected.'
        )
      );
      return;
    }

    if (meta.codeField) {
      const codeField = meta.codeField;
      const nameExists = catalog.some(
        (item) =>
          (item[meta.nameField] || '').trim().toLowerCase() ===
            trimmedName.toLowerCase() &&
          Boolean((item[codeField] || '').trim())
      );
      const codeExists = catalog.some(
        (item) =>
          (item[codeField] || '').trim().toLowerCase() ===
          trimmedCode.toLowerCase()
      );
      if (nameExists || codeExists) {
        onNotify(
          'warning',
          t('الصنف أو الكود مسجل مسبقاً', 'Name or code already exists'),
          t(
            `تحقق من قائمة ${getGroupLabel(newItemGroup)} — الاسم (${trimmedName}) أو الكود (${trimmedCode}) موجود بالفعل.`,
            `Check ${getGroupLabel(newItemGroup)} — (${trimmedName}) or (${trimmedCode}) already exists.`
          )
        );
        return;
      }
    } else {
      const exists = catalog.some(
        (item) =>
          (item[meta.nameField] || '').trim().toLowerCase() ===
          trimmedName.toLowerCase()
      );
      if (exists) {
        onNotify(
          'warning',
          t('الصنف موجود بالفعل', 'Item already exists'),
          t(
            `(${trimmedName}) مسجل مسبقاً في قائمة ${getGroupLabel(newItemGroup)}.`,
            `(${trimmedName}) already exists in ${getGroupLabel(newItemGroup)}.`
          )
        );
        return;
      }
    }

    const item: CatalogItem = {
      id: generateId('cat'),
      productName: '',
      machine: '',
      productCode: '',
      colorCode: '',
      materialCode: '',
      materialName: '',
      colorName: '',
      [meta.nameField]: trimmedName,
      ...(meta.codeField ? { [meta.codeField]: trimmedCode } : {}),
    };
    await onAddCatalogItem(item);
    setNewItemName('');
    setNewItemCode('');
    setCatalogFilter(newItemGroup);
    onNotify(
      'success',
      meta.codeField
        ? t(
            `تمت إضافة (${trimmedName} — ${trimmedCode}) بنجاح`,
            `Added (${trimmedName} — ${trimmedCode})`
          )
        : t(
            `تمت إضافة (${trimmedName}) إلى قائمة ${getGroupLabel(newItemGroup)}`,
            `Added (${trimmedName}) to ${getGroupLabel(newItemGroup)}`
          )
    );
  };

  const handleDeleteGroupEntry = async (
    groupKey: CatalogGroupKey,
    entry: { name: string; code: string; rowIds: string[] }
  ) => {
    const meta = getGroupMeta(groupKey);
    const clearedFields = new Set<CatalogFieldKey>([meta.nameField]);
    if (meta.codeField) clearedFields.add(meta.codeField);

    const idSet = new Set(entry.rowIds);
    const affected = catalog.filter((item) => idSet.has(item.id));
    for (const row of affected) {
      const hasOtherFields = ALL_CATALOG_FIELDS.some(
        (field) =>
          !clearedFields.has(field) && Boolean((row[field] || '').trim())
      );
      if (hasOtherFields) {
        const updated: CatalogItem = { ...row };
        for (const f of clearedFields) updated[f] = '';
        await onUpdateCatalogItem(updated);
      } else {
        await onDeleteCatalogItem(row.id);
      }
    }
    const label = entry.code ? `${entry.name} (${entry.code})` : entry.name;
    onNotify(
      'info',
      t(
        `تم حذف (${label}) من قائمة ${getGroupLabel(groupKey)}`,
        `Removed (${label}) from ${getGroupLabel(groupKey)}`
      )
    );
  };

  return (
    <div className="space-y-6 animate-surface-enter">
      {/* Header + Segmented Tabs + Primary Action Button */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t('قسم التخطيط', 'Planning Department')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              'إنشاء أوامر التشغيل وإدارة بيانات مستلزمات الإنتاج (Excel) مع منع تكرار رقم أمر الشغل تلقائياً.',
              'Create production orders and manage the Excel product catalog with automatic duplicate blocking.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(
                `طلبات التصنيع (${orders.length})`,
                `Production Orders (${orders.length})`
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(
                `مستلزمات الإنتاج (${catalog.length})`,
                `Production Supplies (${catalog.length})`
              )}
            </button>
          </div>
          {activeTab === 'orders' && (
            <button
              type="button"
              onClick={() => setFormOpen((prev) => !prev)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#9B2226] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {formOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {formOpen
                ? t('إخفاء نموذج الطلب', 'Hide Form')
                : t('طلب تشغيل منتج', 'New Order')}
            </button>
          )}
        </div>
      </div>

      {activeTab === 'orders' ? (
        <>
          {/* Form matching Image 1_010aa34b.png */}
          {formOpen && (
            <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-6"
        >
          <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              {t('بيانات طلب تشغيل منتج جديد', 'New Production Order Details')}
            </h2>
            <span className="text-xs text-slate-500">
              {t(
                `القوائم المنسدلة مرتبطة بشيت مستلزمات الإنتاج (${catalog.length} صنف)`,
                `Dropdowns linked to Production Supplies (${catalog.length} items)`
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="ord-num" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('أمر الإنتاج *', 'Production Order *')}
              </label>
              <input
                id="ord-num"
                type="text"
                value={productionOrder}
                onChange={(e) => handleOrderNumberChange(e.target.value)}
                placeholder={t('مثال: WO-2026-001', 'e.g. WO-2026-001')}
                className={`w-full rounded-lg border px-3 py-2 font-mono text-sm outline-none transition-colors ${
                  duplicateError
                    ? 'border-red-600 bg-red-50 text-red-950 ring-2 ring-red-200 focus:border-red-600'
                    : 'border-slate-300 bg-white text-slate-900 focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15'
                }`}
                aria-invalid={duplicateError}
              />
              {duplicateError && (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-red-700">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {t('يوجد أمر شغل قديم بنفس الرقم', 'Order number already exists')}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="ord-product" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('أسم المنتج *', 'Product Name *')}
              </label>
              <select
                id="ord-product"
                value={productName}
                onChange={(e) => handleSelectProductName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              >
                <option value="">{t('اختر اسم المنتج...', 'Select product...')}</option>
                {uniqueProductNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-machine" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('الماكينة *', 'Machine *')}
              </label>
              <select
                id="ord-machine"
                value={machine}
                onChange={(e) => setMachine(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              >
                <option value="">{t('اختر الماكينة...', 'Select machine...')}</option>
                {uniqueMachines.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-pcode" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('كود المنتج الداخلي *', 'Product Code *')}
              </label>
              <select
                id="ord-pcode"
                value={productCode}
                onChange={(e) => handleSelectProductCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              >
                <option value="">{t('اختر كود المنتج...', 'Select product code...')}</option>
                {uniqueProductCodes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-ccode" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('كود اللون الداخلي', 'Color Code')}
              </label>
              <select
                id="ord-ccode"
                value={colorCode}
                onChange={(e) => handleSelectColorCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              >
                <option value="">{t('اختر كود اللون...', 'Select color code...')}</option>
                {uniqueColorCodes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-mcode" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('كود الخامة الداخلي', 'Material Code')}
              </label>
              <select
                id="ord-mcode"
                value={materialCode}
                onChange={(e) => handleSelectMaterialCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              >
                <option value="">{t('اختر كود الخامة...', 'Select material code...')}</option>
                {uniqueMaterialCodes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-mname" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('اسم الخامة', 'Material Name')}
              </label>
              <select
                id="ord-mname"
                value={materialName}
                onChange={(e) => handleSelectMaterialName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              >
                <option value="">{t('اختر اسم الخامة...', 'Select material...')}</option>
                {uniqueMaterialNames.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-cname" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('اسم اللون', 'Color Name')}
              </label>
              <select
                id="ord-cname"
                value={colorName}
                onChange={(e) => handleSelectColorName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              >
                <option value="">{t('اختر اللون المستخدم...', 'Select color...')}</option>
                {uniqueColorNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-qty" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('كمية الإنتاج المطلوبة *', 'Required Qty *')}
              </label>
              <input
                id="ord-qty"
                type="number"
                min="1"
                step="1"
                value={requiredQty}
                onChange={(e) => setRequiredQty(e.target.value)}
                placeholder={t('مثال: 50000', 'e.g. 50000')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              />
            </div>

            <div>
              <label htmlFor="ord-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('تاريخ الطلب', 'Order Date')}
              </label>
              <input
                id="ord-date"
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs text-slate-500">
              {t(
                'اختر كل بند بشكل مستقل من القوائم المنسدلة المرتبطة بمستلزمات الإنتاج.',
                'Select each field independently from the Production Supplies dropdowns.'
              )}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
              >
                {t('مسح الحقول', 'Clear')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#9B2226] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? t('جارٍ التأكيد...', 'Submitting...')
                  : t('تأكيد وإضافة الطلب', 'Confirm & Submit Order')}
              </button>
            </div>
          </div>
        </form>
      )}

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
          <h2 className="font-display text-base font-bold text-slate-900">
            {t(
              `طلبات التصنيع (${filteredOrders.length})`,
              `Production Orders (${filteredOrders.length})`
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-72">
              <Search
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                  isAr ? 'right-3' : 'left-3'
                }`}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('بحث بأي بند من البنود التالية...', 'Search orders...')}
                className={`w-full rounded-lg border border-slate-300 bg-white py-1.5 text-sm outline-none focus:border-[#9B2226] ${
                  isAr ? 'pl-3 pr-9' : 'pl-9 pr-3'
                }`}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-[#9B2226]"
              aria-label={t('فلتر بحث بالحالة', 'Filter by status')}
            >
              <option value="ALL">{t('كل الحالات', 'All Statuses')}</option>
              <option value="PENDING_WAREHOUSE">{t('انتظار المخازن', 'Pending WH')}</option>
              <option value="WAREHOUSE_APPROVED">{t('معتمد من المخازن', 'WH Approved')}</option>
              <option value="IN_PRODUCTION">{t('قيد الإنتاج', 'In Production')}</option>
              <option value="WAREHOUSE_REJECTED">{t('مرفوض من المخازن', 'WH Rejected')}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-start text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3.5 py-3 text-start font-semibold">{t('أمر الإنتاج', 'Order No.')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('أسم المنتج', 'Product Name')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('الماكينة', 'Machine')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('كود المنتج', 'Product Code')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('كود اللون', 'Color Code')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('كود الخامة', 'Material Code')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('اسم الخامة', 'Material')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('اسم اللون', 'Color')}</th>
                <th className="px-3.5 py-3 text-end font-semibold">{t('الكمية', 'Qty')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('تاريخ الطلب', 'Order Date')}</th>
                <th className="px-3.5 py-3 text-start font-semibold">{t('الحالة', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-sm text-slate-500">
                    {t(
                      'لا توجد طلبات تصنيع مطابقة للبحث الحالي.',
                      'No production orders match the current filter.'
                    )}
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-3 font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {order.productionOrder}
                    </td>
                    <td className="px-3.5 py-3 font-medium text-slate-800">
                      {order.productName}
                    </td>
                    <td className="px-3.5 py-3 text-slate-600 whitespace-nowrap">
                      {order.machine}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-700 whitespace-nowrap">
                      {order.productCode}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {order.colorCode || '—'}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {order.materialCode || '—'}
                    </td>
                    <td className="px-3.5 py-3 text-slate-600">
                      {order.materialName || '—'}
                    </td>
                    <td className="px-3.5 py-3 text-slate-600 whitespace-nowrap">
                      {order.colorName || '—'}
                    </td>
                    <td className="px-3.5 py-3 text-end font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {order.requiredQty.toLocaleString('en-US')}
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {order.orderDate}
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          order.status === 'WAREHOUSE_REJECTED'
                            ? 'text-red-700'
                            : order.status === 'WAREHOUSE_APPROVED' ||
                                order.status === 'IN_PRODUCTION'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {orderStatusLabel(order.status, true)}
                      </span>
                      {order.status === 'WAREHOUSE_REJECTED' &&
                        order.warehouseRejectReason && (
                          <p className="mt-0.5 text-[11px] text-red-600">
                            {t('السبب:', 'Reason:')} {order.warehouseRejectReason}
                          </p>
                        )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
        </>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {t(
                  `مستلزمات الإنتاج (${catalog.length} صنف)`,
                  `Production Supplies (${catalog.length} items)`
                )}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t(
                  'الأعمدة المعتمدة: أسم المنتج، الماكينة، كود المنتج الداخلي، كود اللون الداخلي، كود الخامة الداخلي، اسم الخامة، اسم اللون.',
                  'Columns: Product Name, Machine, Product Code, Color Code, Material Code, Material Name, Color Name.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => downloadCatalogExcel(catalog)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                {t('تنزيل ملف إكسيل', 'Download Excel')}
              </button>
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#9B2226] px-4 py-2 text-sm font-semibold text-white hover:bg-[#7F1B1E] whitespace-nowrap cursor-pointer"
              >
                <FileUp className="h-4 w-4" />
                {t('رفع ملف إكسيل', 'Upload Excel')}
              </button>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelUpload}
                className="hidden"
              />
            </div>
          </div>

          <form
            onSubmit={handleAddSingleCatalog}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                {t('إضافة صنف جديد', 'Add New Item')}
              </h3>
              {getGroupMeta(newItemGroup).codeField && (
                <span className="text-[11px] font-medium text-slate-500">
                  {t(
                    'يُحفظ الاسم مع الكود معاً — وعند اختيار الاسم لاحقاً يُكتب الكود تلقائياً.',
                    'Saved together — selecting the name auto-fills its linked code.'
                  )}
                </span>
              )}
            </div>
            <div
              className={`grid grid-cols-1 gap-3 sm:items-end ${
                getGroupMeta(newItemGroup).codeField
                  ? 'sm:grid-cols-2 lg:grid-cols-[1.2fr_0.9fr_220px_auto]'
                  : 'sm:grid-cols-[1fr_240px_auto]'
              }`}
            >
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {isAr
                    ? getGroupMeta(newItemGroup).nameAr
                    : getGroupMeta(newItemGroup).nameEn}
                </label>
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder={t(
                    `اكتب ${getGroupMeta(newItemGroup).nameAr}...`,
                    `Enter ${getGroupMeta(newItemGroup).nameEn}...`
                  )}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#9B2226]"
                />
              </div>

              {getGroupMeta(newItemGroup).codeField && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {isAr
                      ? getGroupMeta(newItemGroup).codeAr
                      : getGroupMeta(newItemGroup).codeEn}
                  </label>
                  <input
                    type="text"
                    value={newItemCode}
                    onChange={(e) => setNewItemCode(e.target.value)}
                    placeholder={t(
                      `اكتب ${getGroupMeta(newItemGroup).codeAr}...`,
                      `Enter ${getGroupMeta(newItemGroup).codeEn}...`
                    )}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#9B2226]"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t('القسم', 'Category')}
                </label>
                <select
                  value={newItemGroup}
                  onChange={(e) => {
                    const next = e.target.value as CatalogGroupKey;
                    setNewItemGroup(next);
                    if (!getGroupMeta(next).codeField) setNewItemCode('');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
                >
                  {CATALOG_GROUPS.map((grp) => (
                    <option key={grp.key} value={grp.key}>
                      {isAr ? grp.ar : grp.en}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="inline-flex h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#9B2226] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {t('إضافة', 'Add')}
              </button>
            </div>
          </form>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
              <h3 className="font-display text-sm font-bold text-slate-900">
                {catalogFilter === 'ALL'
                  ? t(
                      `جميع مستلزمات الإنتاج (${filteredCatalogRows.length})`,
                      `All Production Supplies (${filteredCatalogRows.length})`
                    )
                  : t(
                      `${getGroupLabel(catalogFilter)} (${filteredGroupEntries.length})`,
                      `${getGroupLabel(catalogFilter)} (${filteredGroupEntries.length})`
                    )}
              </h3>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 sm:w-60">
                  <Search
                    className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                      isAr ? 'right-3' : 'left-3'
                    }`}
                  />
                  <input
                    type="search"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder={t('بحث بالاسم أو الكود...', 'Search name or code...')}
                    className={`w-full rounded-lg border border-slate-300 bg-white py-1.5 text-sm outline-none focus:border-[#9B2226] ${
                      isAr ? 'pl-3 pr-9' : 'pl-9 pr-3'
                    }`}
                  />
                </div>
                <select
                  value={catalogFilter}
                  onChange={(e) =>
                    setCatalogFilter(e.target.value as 'ALL' | CatalogGroupKey)
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 outline-none focus:border-[#9B2226]"
                  aria-label={t('فلتر الفئة', 'Filter by category')}
                >
                  <option value="ALL">
                    {t(
                      `كل الفئات (${catalog.length})`,
                      `All Categories (${catalog.length})`
                    )}
                  </option>
                  {CATALOG_GROUPS.map((grp) => (
                    <option key={grp.key} value={grp.key}>
                      {isAr ? grp.ar : grp.en} ({groupCounts[grp.key]})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {catalogFilter === 'ALL' ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-start text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t('أسم المنتج', 'Product Name')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('الماكينة', 'Machine')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('كود المنتج الداخلي', 'Product Code')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('كود اللون الداخلي', 'Color Code')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('كود الخامة الداخلي', 'Material Code')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('اسم الخامة', 'Material')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('اسم اللون', 'Color')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('حذف', 'Delete')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCatalogRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                          {t(
                            'لا توجد أصناف مطابقة للبحث الحالي.',
                            'No items match the current search.'
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredCatalogRows.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {item.productName || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {item.machine || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                            {item.productCode || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {item.colorCode || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {item.materialCode || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {item.materialName || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {item.colorName || '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() => onDeleteCatalogItem(item.id)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              aria-label={t('حذف السجل', 'Delete row')}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="w-16 px-4 py-3 text-start font-semibold">#</th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {isAr
                          ? getGroupMeta(catalogFilter).nameAr
                          : getGroupMeta(catalogFilter).nameEn}
                      </th>
                      {getGroupMeta(catalogFilter).codeField && (
                        <th className="px-4 py-3 text-start font-semibold">
                          {isAr
                            ? getGroupMeta(catalogFilter).codeAr
                            : getGroupMeta(catalogFilter).codeEn}
                        </th>
                      )}
                      <th className="w-28 px-4 py-3 text-start font-semibold">
                        {t('حذف', 'Delete')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredGroupEntries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={getGroupMeta(catalogFilter).codeField ? 4 : 3}
                          className="px-4 py-10 text-center text-sm text-slate-500"
                        >
                          {t(
                            `لا توجد أصناف مسجلة في فئة ${getGroupLabel(catalogFilter)}.`,
                            `No items registered in ${getGroupLabel(catalogFilter)}.`
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredGroupEntries.map((entry, idx) => (
                        <tr
                          key={`${entry.name}-${entry.code}-${idx}`}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2.5 text-sm font-medium text-slate-900">
                            {entry.name || '—'}
                          </td>
                          {getGroupMeta(catalogFilter).codeField && (
                            <td className="px-4 py-2.5 font-mono text-sm font-semibold text-[#9B2226]">
                              {entry.code || '—'}
                            </td>
                          )}
                          <td className="px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteGroupEntry(catalogFilter, entry)
                              }
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              aria-label={t(
                                `حذف ${entry.name || entry.code}`,
                                `Delete ${entry.name || entry.code}`
                              )}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{t('حذف', 'Delete')}</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingExcelItems)}
        title={t('تأكيد استيراد ملف مستلزمات الإنتاج', 'Confirm Excel Catalog Import')}
        description={t(
          `تم العثور على ${pendingExcelItems?.length || 0} صنف داخل ملف الإكسيل. هل تريد تحديث قائمة مستلزمات الإنتاج بالكامل بهذه البيانات؟`,
          `Found ${pendingExcelItems?.length || 0} items in the Excel file. Replace the current Production Supplies catalog?`
        )}
        confirmLabel={t('تحديث القائمة', 'Update Catalog')}
        onConfirm={confirmReplaceCatalog}
        onCancel={() => setPendingExcelItems(null)}
      />
    </div>
  );
}

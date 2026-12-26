import { FormEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Hammer,
  Printer,
  Search,
  TriangleAlert,
} from 'lucide-react';
import {
  getEffectiveQcStatus,
  isQuarantineQcStatus,
  OperatorItem,
  ProductCard,
  ProductionOrder,
  QC_STATUS_META,
  ShiftCode,
} from '../../types/system';
import { buildProductBarcode } from '../../lib/barcode';
import { generateId, todayIsoDate } from '../../lib/crypto';
import { usePreferences } from '../../lib/i18n';

interface ProductionViewProps {
  orders: ProductionOrder[];
  cards: ProductCard[];
  operators: OperatorItem[];
  actorLabel: string;
  onIssueCard: (card: ProductCard, order: ProductionOrder) => Promise<void>;
  onMoveQuarantine: (card: ProductCard) => Promise<void>;
  onReceiveScrap: (card: ProductCard) => Promise<void>;
  onPreviewCard: (card: ProductCard) => void;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

export function ProductionView({
  orders,
  cards,
  actorLabel,
  onIssueCard,
  onMoveQuarantine,
  onReceiveScrap,
  onPreviewCard,
  onNotify,
}: ProductionViewProps) {
  const { t, isAr, shiftLabel, qcStatusLabel, formatDateTime } =
    usePreferences();
  const [activeTab, setActiveTab] = useState<'issue' | 'quarantine'>('issue');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [productionDate, setProductionDate] = useState(todayIsoDate());
  const [shift, setShift] = useState<ShiftCode>('A');
  const [batchNo, setBatchNo] = useState('');
  const [palletNumber, setPalletNumber] = useState('1');
  const [palletQty, setPalletQty] = useState('');
  const [operator, setOperator] = useState('');
  const [orderFilterQuery, setOrderFilterQuery] = useState('');
  const [orderDateFilter, setOrderDateFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [cardStatusFilter, setCardStatusFilter] = useState<
    'ALL' | ProductCard['qcStatus']
  >('ALL');
  const [cardShiftFilter, setCardShiftFilter] = useState<'ALL' | ShiftCode>(
    'ALL'
  );
  const [cardDateFilter, setCardDateFilter] = useState('');
  const [cardProductFilter, setCardProductFilter] = useState('ALL');
  const [submitting, setSubmitting] = useState(false);

  const approvedOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status === 'WAREHOUSE_APPROVED' || o.status === 'IN_PRODUCTION'
      ),
    [orders]
  );

  const uniqueCardProducts = useMemo(
    () =>
      Array.from(
        new Set(cards.map((c) => c.productName.trim()).filter(Boolean))
      ),
    [cards]
  );

  const filteredApprovedOrders = useMemo(() => {
    const q = orderFilterQuery.trim().toLowerCase();
    return approvedOrders.filter((o) => {
      if (orderDateFilter && o.orderDate !== orderDateFilter) {
        return false;
      }
      if (!q) return true;
      return [
        o.productionOrder,
        o.productName,
        o.productCode,
        o.machine,
        o.materialName || '',
        o.colorName || '',
        o.orderDate,
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [approvedOrders, orderFilterQuery, orderDateFilter]);

  const selectedOrder =
    filteredApprovedOrders.find((o) => o.id === selectedOrderId) ||
    filteredApprovedOrders[0] ||
    null;

  const quarantinePending = useMemo(
    () =>
      cards.filter(
        (c) => isQuarantineQcStatus(c.qcStatus) && !c.quarantineMoved
      ),
    [cards]
  );

  const quarantineMovedList = useMemo(
    () =>
      cards.filter(
        (c) => isQuarantineQcStatus(c.qcStatus) && c.quarantineMoved
      ),
    [cards]
  );

  const scrapPickupPending = useMemo(
    () =>
      cards.filter(
        (c) =>
          c.quarantineDisposition === 'SCRAP_SENT' &&
          !c.scrapReceivedByProduction
      ),
    [cards]
  );

  const productionAlertTotal =
    quarantinePending.length + scrapPickupPending.length;

  const liveBarcode = selectedOrder
    ? buildProductBarcode({
        palletNumber,
        productCode: selectedOrder.productCode,
        shift,
        productionDate,
      })
    : '';

  const isBarcodeDuplicate =
    Boolean(liveBarcode) && cards.some((c) => c.barcode === liveBarcode);

  const handleSelectOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    const order = approvedOrders.find((o) => o.id === orderId);
    if (order) {
      const existingCount = cards.filter((c) => c.orderId === order.id).length;
      setPalletNumber(String(existingCount + 1));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) {
      onNotify(
        'error',
        t('لا يوجد أمر شغل محدد', 'No order selected'),
        t(
          'اختر أمر تشغيل معتمد من المخازن أولاً.',
          'Select a warehouse-approved order first.'
        )
      );
      return;
    }

    if (!batchNo.trim() || !palletNumber.trim() || !operator.trim()) {
      onNotify(
        'error',
        t('بيانات غير مكتملة', 'Incomplete fields'),
        t(
          'يرجى إدخال رقم التشغيلة ورقم البالتة واسم المشغل.',
          'Please enter batch number, pallet ID, and operator name.'
        )
      );
      return;
    }

    const qtyNum = Number(palletQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onNotify(
        'error',
        t('كمية البالتة غير صالحة', 'Invalid pallet quantity'),
        t(
          'أدخل عدداً صحيحاً أكبر من صفر داخل البالتة.',
          'Enter a valid quantity greater than zero.'
        )
      );
      return;
    }

    if (isBarcodeDuplicate) {
      onNotify(
        'error',
        t('باركود مكرر — لا يمكن إصدار الكارت', 'Duplicate barcode'),
        t(
          `الباركود (${liveBarcode}) تم استخدامه مسبقاً. يرجى تغيير رقم البالتة لمنع التكرار.`,
          `Barcode (${liveBarcode}) already exists. Change the pallet ID.`
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const card: ProductCard = {
        id: generateId('card'),
        orderId: selectedOrder.id,
        productionOrder: selectedOrder.productionOrder,
        productName: selectedOrder.productName,
        machine: selectedOrder.machine,
        productCode: selectedOrder.productCode,
        colorCode: selectedOrder.colorCode,
        materialCode: selectedOrder.materialCode,
        materialName: selectedOrder.materialName,
        colorName: selectedOrder.colorName,
        requiredQty: selectedOrder.requiredQty,
        orderDate: selectedOrder.orderDate,
        productionDate,
        shift,
        batchNo: batchNo.trim(),
        palletNumber: palletNumber.trim(),
        palletQty: qtyNum,
        operator: operator.trim(),
        barcode: liveBarcode,
        qcStatus: 'PENDING',
        warehouseReceived: false,
        quarantineMoved: false,
        createdBy: actorLabel,
        createdAt: now,
        updatedAt: now,
      };

      await onIssueCard(card, selectedOrder);
      const nextPallet = Number(palletNumber);
      if (Number.isFinite(nextPallet)) {
        setPalletNumber(String(nextPallet + 1));
      }
      onNotify(
        'success',
        t('تم إصدار طلب طباعة كارت المنتج', 'Product card print request sent'),
        t(
          `تم إرسال البالتة رقم ${card.palletNumber} بالباركود (${card.barcode}) إلى قسم الجودة للفحص.`,
          `Pallet ${card.palletNumber} (${card.barcode}) sent to Quality for inspection.`
        )
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_BARCODE') {
        onNotify(
          'error',
          t('باركود مكرر', 'Duplicate barcode'),
          t(
            'الباركود مسجل مسبقاً في قاعدة البيانات. غيّر رقم البالتة.',
            'This barcode is already registered. Change the pallet ID.'
          )
        );
      } else {
        onNotify(
          'error',
          t('خطأ أثناء الإصدار', 'Issue error'),
          t('تعذر حفظ كارت المنتج.', 'Could not save the product card.')
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmQuarantine = async (card: ProductCard) => {
    const reason = (card.qcRejectReason || card.qcNotes || '').trim();
    await onMoveQuarantine(card);
    onNotify(
      'success',
      t(
        'تم إرسال طلب استلام البالتة إلى الجودة',
        'Quarantine receipt request sent to Quality'
      ),
      t(
        `البالتة ${card.palletNumber} (${QC_STATUS_META[card.qcStatus].ar})${reason ? ` — سبب الرفض: ${reason}` : ''} — سيظهر الآن إشعار لقسم الجودة لتأكيد الاستلام وإضافتها في منطقة المحجوزات.`,
        `Pallet ${card.palletNumber} (${QC_STATUS_META[card.qcStatus].en})${reason ? ` — Reason: ${reason}` : ''} — Quality has been notified to confirm receipt.`
      )
    );
  };

  const handleConfirmReceiveScrap = async (card: ProductCard) => {
    const reason = (card.qcRejectReason || card.qcNotes || '').trim();
    await onReceiveScrap(card);
    onNotify(
      'success',
      t(
        'تم تأكيد استلام البالتة للتكسير',
        'Pallet received for crushing'
      ),
      t(
        `تم توثيق استلام البالتة رقم ${card.palletNumber} (${card.barcode})${reason ? ` — سبب الرفض: ${reason}` : ''} للتكسير.`,
        `Pallet ${card.palletNumber} (${card.barcode})${reason ? ` — Reason: ${reason}` : ''} picked up for crushing.`
      )
    );
  };

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (
        cardStatusFilter !== 'ALL' &&
        getEffectiveQcStatus(c) !== cardStatusFilter
      ) {
        return false;
      }
      if (cardShiftFilter !== 'ALL' && c.shift !== cardShiftFilter) {
        return false;
      }
      if (cardDateFilter && c.productionDate !== cardDateFilter) {
        return false;
      }
      if (
        cardProductFilter !== 'ALL' &&
        c.productName.trim() !== cardProductFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [
        c.barcode,
        c.productionOrder,
        c.productName,
        c.batchNo,
        c.palletNumber,
        c.operator,
        c.productionDate,
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [
    cards,
    searchQuery,
    cardStatusFilter,
    cardShiftFilter,
    cardDateFilter,
    cardProductFilter,
  ]);

  return (
    <div className="space-y-6 animate-surface-enter">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t('قسم الإنتاج', 'Production Department')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              'إصدار كروت تعريف المنتج للأوامر المعتمدة من المخازن، ومتابعة نقل البالتات المحجوزة (Sort / Scrap).',
              'Issue product cards for approved orders and move Sort/Scrap pallets to quarantine.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('issue')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'issue'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('إصدار كارت منتج', 'Issue Product Card')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('quarantine')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'quarantine'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(
              `انتاج مرفوض (${productionAlertTotal})`,
              `Rejected Production (${productionAlertTotal})`
            )}
          </button>
        </div>
      </div>

      {productionAlertTotal > 0 && activeTab !== 'quarantine' && (
        <button
          type="button"
          onClick={() => setActiveTab('quarantine')}
          className="flex w-full flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-5 py-4 text-start transition-colors hover:bg-amber-50 sm:flex-row sm:items-center cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <TriangleAlert className="h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-display text-sm font-bold text-amber-950">
                {t(
                  `إشعار هام: يوجد ${productionAlertTotal} إجراء معلق (${quarantinePending.length} لطلب المحجوزات · ${scrapPickupPending.length} لاستلام التكسير)`,
                  `Alert: ${productionAlertTotal} pending item(s) (${quarantinePending.length} to request · ${scrapPickupPending.length} scrap pickup)`
                )}
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                {t(
                  'انقر هنا لفتح قائمة «انتاج مرفوض» وتنفيذ الإجراءات المطلوبة.',
                  'Click here to open Rejected Production and handle pending pallets.'
                )}
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center justify-center rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap">
            {t('عرض البالتات المطلوبة', 'View Pallets')}
          </span>
        </button>
      )}

      {activeTab === 'issue' ? (
        <div className="space-y-6">
          {approvedOrders.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <h2 className="font-display text-base font-bold text-slate-800">
                {t(
                  'لا توجد أوامر تشغيل معتمدة من المخازن بعد',
                  'No warehouse-approved orders available yet'
                )}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {t(
                  'يجب أن يوافق قسم المخازن على أمر التشغيل أولاً حتى يظهر هنا لبدء إصدار كروت البالتات.',
                  'Warehouse must approve a production order before cards can be issued.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="mb-4 space-y-3 border-b border-slate-100 pb-4">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        {t(
                          'طلب تصنيع منتج (للقراءة فقط)',
                          'Manufacturing Order (Read-only)'
                        )}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {t(
                          'ابحث أو فلتر أوامر الشغل المعتمدة من المخازن ثم اختر الأمر المطلوب',
                          'Search or filter approved orders, then select one to inspect its locked specs'
                        )}
                      </p>
                    </div>
                    {(orderFilterQuery || orderDateFilter) && (
                      <button
                        type="button"
                        onClick={() => {
                          setOrderFilterQuery('');
                          setOrderDateFilter('');
                        }}
                        className="self-start text-xs font-semibold text-[#9B2226] hover:underline sm:self-auto cursor-pointer"
                      >
                        {t('مسح فلتر الأوامر', 'Clear order filter')}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
                    <div className="relative md:col-span-4">
                      <Search
                        className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                          isAr ? 'right-3' : 'left-3'
                        }`}
                      />
                      <input
                        type="search"
                        value={orderFilterQuery}
                        onChange={(e) => setOrderFilterQuery(e.target.value)}
                        placeholder={t(
                          'بحث برقم الأمر أو المنتج أو الماكينة...',
                          'Filter by order no., product or machine...'
                        )}
                        className={`w-full rounded-lg border border-slate-300 bg-white py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226] ${
                          isAr ? 'pl-3 pr-9' : 'pl-9 pr-3'
                        }`}
                      />
                    </div>
                    <div className="md:col-span-3">
                      <input
                        type="date"
                        value={orderDateFilter}
                        onChange={(e) => setOrderDateFilter(e.target.value)}
                        aria-label={t('فلتر بتاريخ الطلب', 'Filter by order date')}
                        title={t('فلتر بتاريخ الطلب', 'Filter by order date')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-800 outline-none focus:border-[#9B2226]"
                      />
                    </div>
                    <div className="md:col-span-5">
                      <select
                        value={selectedOrder?.id || ''}
                        onChange={(e) => handleSelectOrder(e.target.value)}
                        disabled={filteredApprovedOrders.length === 0}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 outline-none focus:border-[#9B2226] disabled:opacity-60"
                      >
                        {filteredApprovedOrders.length === 0 ? (
                          <option value="">
                            {t(
                              'لا توجد أوامر مطابقة للفلتر',
                              'No orders match filter'
                            )}
                          </option>
                        ) : (
                          filteredApprovedOrders.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.productionOrder} — {o.productName}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                </div>

                {selectedOrder && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    <LockedBox label={t('أمر الإنتاج', 'Order No.')} value={selectedOrder.productionOrder} mono />
                    <LockedBox label={t('أسم المنتج', 'Product Name')} value={selectedOrder.productName} />
                    <LockedBox label={t('الماكينة', 'Machine')} value={selectedOrder.machine} />
                    <LockedBox label={t('كود المنتج الداخلي', 'Product Code')} value={selectedOrder.productCode} mono />
                    <LockedBox label={t('كود اللون الداخلي', 'Color Code')} value={selectedOrder.colorCode || '—'} mono />
                    <LockedBox label={t('كود الخامة الداخلي', 'Material Code')} value={selectedOrder.materialCode || '—'} mono />
                    <LockedBox label={t('اسم الخامة', 'Material')} value={selectedOrder.materialName || '—'} />
                    <LockedBox label={t('اسم اللون', 'Color')} value={selectedOrder.colorName || '—'} />
                    <LockedBox
                      label={t('كمية الإنتاج المطلوبة', 'Required Qty')}
                      value={selectedOrder.requiredQty.toLocaleString('en-US')}
                      mono
                    />
                    <LockedBox label={t('تاريخ الطلب', 'Order Date')} value={selectedOrder.orderDate} mono />
                  </div>
                )}
              </section>

              <form
                onSubmit={handleSubmit}
                className="rounded-xl border border-slate-200 bg-white p-6"
              >
                <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {t('إصدار كارت منتج جديد', 'New Product Card')}
                  </h2>
                  <span className="text-xs text-slate-500">
                    {t(
                      'يتم توليد الباركود تلقائياً ولا يتكرر أبداً',
                      'Unique barcode is generated automatically'
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label htmlFor="prod-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t('تاريخ الإنتاج *', 'Production Date *')}
                    </label>
                    <input
                      id="prod-date"
                      type="date"
                      value={productionDate}
                      onChange={(e) => setProductionDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#9B2226]"
                    />
                  </div>

                  <div>
                    <label htmlFor="prod-shift" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t('الوردية *', 'Shift *')}
                    </label>
                    <select
                      id="prod-shift"
                      value={shift}
                      onChange={(e) => setShift(e.target.value as ShiftCode)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226]"
                    >
                      {(['A', 'B', 'C'] as ShiftCode[]).map((key) => (
                        <option key={key} value={key}>
                          {shiftLabel(key)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prod-batch" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t('رقم التشغيلة *', 'Batch No. *')}
                    </label>
                    <input
                      id="prod-batch"
                      type="text"
                      value={batchNo}
                      onChange={(e) => setBatchNo(e.target.value)}
                      placeholder={t('مثال: B-2412', 'e.g. B-2412')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#9B2226]"
                    />
                  </div>

                  <div>
                    <label htmlFor="prod-pallet" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t('رقم البالتة المراد طباعتها *', 'Pallet ID *')}
                    </label>
                    <input
                      id="prod-pallet"
                      type="text"
                      list="pallet-numbers"
                      value={palletNumber}
                      onChange={(e) => setPalletNumber(e.target.value)}
                      placeholder={t('مثال: 5', 'e.g. 5')}
                      className={`w-full rounded-lg border px-3 py-2 font-mono text-sm outline-none ${
                        isBarcodeDuplicate
                          ? 'border-red-600 bg-red-50 text-red-950 ring-2 ring-red-200'
                          : 'border-slate-300 bg-white text-slate-900 focus:border-[#9B2226]'
                      }`}
                    />
                    <datalist id="pallet-numbers">
                      {Array.from({ length: 50 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={String(n)} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label htmlFor="prod-qty" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t('العدد في كل بالتة *', 'Pallet Qty *')}
                    </label>
                    <input
                      id="prod-qty"
                      type="number"
                      min="1"
                      step="1"
                      value={palletQty}
                      onChange={(e) => setPalletQty(e.target.value)}
                      placeholder={t('مثال: 10000', 'e.g. 10000')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-[#9B2226]"
                    />
                  </div>

                  <div>
                    <label htmlFor="prod-op" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t('المشغل *', 'Operator *')}
                    </label>
                    <input
                      id="prod-op"
                      type="text"
                      value={operator}
                      onChange={(e) => setOperator(e.target.value)}
                      placeholder={t('أدخل اسم المشغل...', 'Enter operator name...')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t(
                        'الباركود (يتولد تلقائياً ولا يتكرر)',
                        'Auto-generated Unique Barcode'
                      )}
                    </label>
                    <div
                      dir="ltr"
                      className={`flex items-center justify-between rounded-lg border px-3.5 py-2 font-mono text-sm font-bold tracking-wide ${
                        isBarcodeDuplicate
                          ? 'border-red-600 bg-red-50 text-red-800'
                          : 'border-slate-200 bg-slate-50 text-slate-900'
                      }`}
                    >
                      <span>{liveBarcode || '—'}</span>
                      {isBarcodeDuplicate && (
                        <span
                          dir={isAr ? 'rtl' : 'ltr'}
                          className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-red-700"
                        >
                          <AlertCircle className="h-3.5 w-3.5" />
                          {t('مكرر', 'Duplicate')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-xs text-slate-500">
                    {t(
                      'الصيغة المعتمدة: رقم البالتة - كود المنتج الداخلي - الوردية - تاريخ الإنتاج',
                      'Format: PalletID - ProductCode - Shift - DDMMYY'
                    )}
                  </span>
                  <button
                    type="submit"
                    disabled={submitting || isBarcodeDuplicate}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#9B2226] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] disabled:opacity-50 cursor-pointer"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    {submitting
                      ? t('جارٍ الإرسال...', 'Submitting...')
                      : t('طلب طباعة كارت وإرسال للجودة', 'Submit Card to QC')}
                  </button>
                </div>
              </form>
            </div>
          )}

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="space-y-3 border-b border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">
                  {t(
                    `كروت المنتج الصادرة (${filteredCards.length})`,
                    `Issued Product Cards (${filteredCards.length})`
                  )}
                </h2>
                {(searchQuery ||
                  cardStatusFilter !== 'ALL' ||
                  cardShiftFilter !== 'ALL' ||
                  cardDateFilter ||
                  cardProductFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCardStatusFilter('ALL');
                      setCardShiftFilter('ALL');
                      setCardDateFilter('');
                      setCardProductFilter('ALL');
                    }}
                    className="text-xs font-semibold text-[#9B2226] hover:underline cursor-pointer"
                  >
                    {t('مسح الفلاتر', 'Clear filters')}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative">
                  <Search
                    className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                      isAr ? 'right-3' : 'left-3'
                    }`}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('بحث بأي بند...', 'Search any field...')}
                    className={`w-full rounded-lg border border-slate-300 bg-white py-1.5 text-sm outline-none focus:border-[#9B2226] ${
                      isAr ? 'pl-3 pr-9' : 'pl-9 pr-3'
                    }`}
                  />
                </div>
                <input
                  type="date"
                  value={cardDateFilter}
                  onChange={(e) => setCardDateFilter(e.target.value)}
                  aria-label={t('فلتر بتاريخ الإنتاج', 'Filter by production date')}
                  title={t('فلتر بتاريخ الإنتاج', 'Filter by production date')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-800 outline-none focus:border-[#9B2226]"
                />
                <select
                  value={cardProductFilter}
                  onChange={(e) => setCardProductFilter(e.target.value)}
                  aria-label={t('فلتر باسم المنتج', 'Filter by product name')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
                >
                  <option value="ALL">
                    {t('كل المنتجات', 'All Products')}
                  </option>
                  {uniqueCardProducts.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  value={cardStatusFilter}
                  onChange={(e) =>
                    setCardStatusFilter(
                      e.target.value as 'ALL' | ProductCard['qcStatus']
                    )
                  }
                  aria-label={t('فلتر قرار الجودة', 'Filter by QC status')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
                >
                  <option value="ALL">
                    {t('كل الحالات', 'All Statuses')}
                  </option>
                  <option value="PENDING">
                    {t('بانتظار الجودة', 'Pending QC')}
                  </option>
                  <option value="APPROVED">
                    {t('Approved — موافقة', 'Approved')}
                  </option>
                  <option value="SORT">{t('Sort — فرز', 'Sort')}</option>
                  <option value="SCRAP">{t('Scrap — تكسير', 'Scrap')}</option>
                  <option value="REJECTED">
                    {t('Rejected — مرفوض', 'Rejected')}
                  </option>
                </select>
                <select
                  value={cardShiftFilter}
                  onChange={(e) =>
                    setCardShiftFilter(e.target.value as 'ALL' | ShiftCode)
                  }
                  aria-label={t('فلتر الوردية', 'Filter by shift')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
                >
                  <option value="ALL">
                    {t('كل الورديات', 'All Shifts')}
                  </option>
                  <option value="A">{t('الوردية A', 'Shift A')}</option>
                  <option value="B">{t('الوردية B', 'Shift B')}</option>
                  <option value="C">{t('الوردية C', 'Shift C')}</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-start text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('تاريخ الإنتاج', 'Date')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('الوردية', 'Shift')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('أمر الإنتاج', 'Order No.')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('رقم التشغيلة', 'Batch')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('رقم البالتة', 'Pallet')}</th>
                    <th className="px-3.5 py-3 text-end font-semibold">{t('العدد بالبالتة', 'Qty')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('المشغل', 'Operator')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('قرار الجودة', 'QC Status')}</th>
                    <th className="px-3.5 py-3 text-start font-semibold">{t('طباعة', 'Print')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCards.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-500">
                        {t(
                          'لا توجد كروت منتج صادرة مطابقة للبحث.',
                          'No matching product cards found.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredCards.map((card) => (
                      <tr key={card.id} className="hover:bg-slate-50/80">
                        <td className="px-3.5 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {card.productionDate}
                        </td>
                        <td className="px-3.5 py-3 font-semibold text-slate-800 whitespace-nowrap">
                          {card.shift}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {card.productionOrder}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {card.batchNo}
                        </td>
                        <td className="px-3.5 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {card.palletNumber}
                        </td>
                        <td className="px-3.5 py-3 text-end font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {card.palletQty.toLocaleString('en-US')}
                        </td>
                        <td className="px-3.5 py-3 text-slate-700 whitespace-nowrap">
                          {card.operator}
                        </td>
                        <td className="px-3.5 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {card.barcode}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          {(() => {
                            const effectiveStatus = getEffectiveQcStatus(card);
                            return (
                              <span
                                className={`font-semibold ${
                                  effectiveStatus === 'APPROVED'
                                    ? 'text-emerald-700'
                                    : effectiveStatus === 'SORT'
                                      ? 'text-amber-700'
                                      : effectiveStatus === 'SCRAP' ||
                                          effectiveStatus === 'REJECTED'
                                        ? 'text-red-700'
                                        : 'text-slate-500'
                                }`}
                              >
                                {qcStatusLabel(effectiveStatus)}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onPreviewCard(card)}
                            className="inline-flex items-center gap-1 font-semibold text-[#9B2226] hover:underline cursor-pointer"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            {t('معاينة', 'Preview')}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {scrapPickupPending.length > 0 && (
            <section className="rounded-xl border border-red-200 bg-white">
              <div className="border-b border-red-200 bg-red-50/70 px-5 py-4">
                <div className="flex items-center gap-2">
                  <Hammer className="h-5 w-5 text-red-700" />
                  <h2 className="font-display text-base font-bold text-red-950">
                    {t(
                      `بالتات مرسلة للتكسير من منطقة المحجوزات (${scrapPickupPending.length})`,
                      `Pallets Sent from Quarantine for Crushing (${scrapPickupPending.length})`
                    )}
                  </h2>
                </div>
                <p className="mt-1 text-xs text-red-800">
                  {t(
                    'قرر قسم الجودة تكسير البالتات التالية — يرجى استلامها وتأكيد الاستلام لإغلاق الإشعار.',
                    'Quality sent these pallets for crushing — confirm receipt to close the alert.'
                  )}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-start text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('أمر الإنتاج', 'Order No.')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('اسم المنتج', 'Product Name')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('البالتة', 'Pallet')}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t('الكمية', 'Qty')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('سبب الرفض', 'Rejection Reason')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('إجراء', 'Action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scrapPickupPending.map((card) => (
                      <tr key={card.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {card.barcode}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {card.productionOrder}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {card.productName}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {card.palletNumber}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold text-slate-900">
                          {card.palletQty.toLocaleString('en-US')}
                        </td>
                        <td className="px-4 py-3 text-red-700 font-medium max-w-[240px] whitespace-normal break-words">
                          {card.qcRejectReason || card.qcNotes || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmReceiveScrap(card)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t(
                                'تأكيد استلام البالتة للتكسير',
                                'Confirm Pickup for Crushing'
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onPreviewCard(card)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {t('الكارت', 'Card')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <TriangleAlert className="h-5 w-5 text-amber-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  {t(
                    `كروت Sort و Scrap المطلوب نقلها لمنطقة المحجوزات (${quarantinePending.length})`,
                    `Sort & Scrap Pallets to Move to Quarantine (${quarantinePending.length})`
                  )}
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {t(
                  'اطبع الكارت وأرفقه بالبالتة ثم اضغط «طلب استلام بالتة في منطقة المحجوزات» ليظهر إشعار للجودة بتأكيد استلامها.',
                  'Attach the printed card and click "Request Quarantine Receipt" to notify Quality to confirm receipt.'
                )}
              </p>
            </div>
            {quarantinePending.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-slate-500">
                {t(
                  'لا توجد بالتات Sort أو Scrap معلقة حالياً.',
                  'No Sort or Scrap pallets awaiting transfer.'
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] text-start text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t('الحالة', 'Status')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('أمر الإنتاج', 'Order No.')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('اسم المنتج', 'Product Name')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('البالتة', 'Pallet')}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t('الكمية', 'Qty')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('سبب الرفض / ملاحظات الجودة', 'Rejection Reason / QC Notes')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('إجراء', 'Action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {quarantinePending.map((card) => (
                      <tr key={card.id} className="hover:bg-slate-50/70">
                        <td
                          className={`px-4 py-3 font-bold whitespace-nowrap ${
                            card.qcStatus === 'SORT'
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {qcStatusLabel(card.qcStatus)}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {card.barcode}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {card.productionOrder}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {card.productName}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {card.palletNumber}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold text-slate-900">
                          {card.palletQty.toLocaleString('en-US')}
                        </td>
                        <td className="px-4 py-3 max-w-[260px] whitespace-normal break-words">
                          <p
                            className={
                              card.qcRejectReason || card.qcNotes
                                ? 'font-medium text-red-700'
                                : 'text-slate-500'
                            }
                          >
                            {card.qcRejectReason || card.qcNotes || '—'}
                          </p>
                          {card.quarantineRejectReason && (
                            <p className="mt-1 text-[11px] font-semibold text-red-800">
                              {t('سبب رفض الاستلام بالمحجوزات:', 'Receipt rejected:')}{' '}
                              {card.quarantineRejectReason}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmQuarantine(card)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t(
                                'طلب استلام بالتة في منطقة المحجوزات',
                                'Request Quarantine Receipt'
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onPreviewCard(card)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {t('الكارت', 'Card')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {quarantineMovedList.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="font-display text-sm font-bold text-slate-800">
                  {t(
                    `سجل طلبات استلام البالتات في المحجوزات (${quarantineMovedList.length})`,
                    `Quarantine Receipt Requests Log (${quarantineMovedList.length})`
                  )}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-start text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('الحالة', 'Status')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('البالتة', 'Pallet')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('سبب الرفض', 'Rejection Reason')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('مقدم الطلب', 'Requested By')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('تاريخ الطلب', 'Date')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('حالة استلام الجودة', 'QC Receipt')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {quarantineMovedList.map((card) => (
                      <tr key={card.id}>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                          {qcStatusLabel(getEffectiveQcStatus(card))}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-900">
                          {card.barcode}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">
                          {card.palletNumber}
                        </td>
                        <td className="px-4 py-2.5 text-red-700 font-medium max-w-[240px] whitespace-normal break-words">
                          {card.qcRejectReason || card.qcNotes || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {card.quarantineMovedBy || '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-500">
                          {formatDateTime(card.quarantineMovedAt)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {card.quarantineDisposition === 'SCRAP_SENT' ||
                          card.scrapReceivedByProduction ? (
                            card.scrapReceivedByProduction ? (
                              <span className="font-bold text-red-700">
                                {t(
                                  'تم التسليم للإنتاج للتكسير',
                                  'Received by Production for crushing'
                                )}
                              </span>
                            ) : (
                              <span className="font-semibold text-amber-700">
                                {t(
                                  'تم التحويل للتكسير — بانتظار استلام الإنتاج',
                                  'Sent to crushing — awaiting Production receipt'
                                )}
                              </span>
                            )
                          ) : card.quarantineReceived ? (
                            <span className="font-semibold text-emerald-700">
                              {t(
                                'تم الاستلام والإضافة بالمحجوزات',
                                'Received in Quarantine'
                              )}
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-700">
                              {t(
                                'بانتظار تأكيد استلام الجودة',
                                'Awaiting Quality Receipt'
                              )}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function LockedBox({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p
        className={`mt-0.5 text-xs font-semibold text-slate-900 truncate ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

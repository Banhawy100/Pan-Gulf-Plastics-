import { useMemo, useState } from 'react';
import {
  Check,
  PackageCheck,
  Printer,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { ProductCard, ProductionOrder } from '../../types/system';
import { usePreferences } from '../../lib/i18n';

interface WarehouseViewProps {
  orders: ProductionOrder[];
  cards: ProductCard[];
  actorLabel: string;
  onApproveOrder: (order: ProductionOrder) => Promise<void>;
  onRejectOrder: (order: ProductionOrder, reason: string) => Promise<void>;
  onConfirmReceiveCard: (card: ProductCard) => Promise<void>;
  onTransferToCustomer: (card: ProductCard) => Promise<void>;
  onPreviewCard: (card: ProductCard) => void;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

export function WarehouseView({
  orders,
  cards,
  onApproveOrder,
  onRejectOrder,
  onConfirmReceiveCard,
  onTransferToCustomer,
  onPreviewCard,
  onNotify,
}: WarehouseViewProps) {
  const { t, isAr, formatDateTime } = usePreferences();
  const [activeTab, setActiveTab] = useState<
    'orders' | 'pallets' | 'warehouse_stock' | 'customers'
  >('orders');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [warehouseSearch, setWarehouseSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const pendingOrders = orders.filter((o) => o.status === 'PENDING_WAREHOUSE');
  const approvedCardsPendingReceipt = cards.filter(
    (c) => c.qcStatus === 'APPROVED' && !c.warehouseReceived
  );
  const receivedCards = cards.filter(
    (c) =>
      c.qcStatus === 'APPROVED' &&
      c.warehouseReceived &&
      !c.deliveredToCustomer
  );
  const customerCards = cards.filter(
    (c) =>
      c.qcStatus === 'APPROVED' &&
      c.warehouseReceived &&
      Boolean(c.deliveredToCustomer)
  );

  const filteredReceivedCards = useMemo(() => {
    const q = warehouseSearch.trim().toLowerCase();
    if (!q) return receivedCards;
    return receivedCards.filter((card) =>
      [
        card.barcode,
        card.productionOrder,
        card.productName,
        card.palletNumber,
        card.batchNo,
        card.warehouseReceivedBy || '',
      ].some((field) => field.toLowerCase().includes(q))
    );
  }, [receivedCards, warehouseSearch]);

  const filteredReceivedTotalQty = useMemo(
    () => filteredReceivedCards.reduce((sum, c) => sum + c.palletQty, 0),
    [filteredReceivedCards]
  );

  const filteredCustomerCards = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customerCards;
    return customerCards.filter((card) =>
      [
        card.barcode,
        card.productionOrder,
        card.productName,
        card.palletNumber,
        card.batchNo,
        card.deliveredToCustomerBy || '',
      ].some((field) => field.toLowerCase().includes(q))
    );
  }, [customerCards, customerSearch]);

  const activeOrder =
    pendingOrders.find((o) => o.id === selectedOrderId) || pendingOrders[0] || null;

  const handleApprove = async (order: ProductionOrder) => {
    setProcessingId(order.id);
    try {
      await onApproveOrder(order);
      setRejectReason('');
      onNotify(
        'success',
        t('تمت الموافقة على أمر التشغيل', 'Production order approved'),
        t(
          `تم تأكيد توفر الخامات لأمر ${order.productionOrder} وتحويله إلى قسم الإنتاج.`,
          `Materials confirmed for order ${order.productionOrder} and sent to Production.`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (order: ProductionOrder) => {
    if (!rejectReason.trim()) {
      onNotify(
        'warning',
        t('سبب الرفض مطلوب', 'Rejection reason required'),
        t(
          'يرجى كتابة السبب فى حالة الرفض قبل تأكيد رفض الطلب.',
          'Please enter the rejection reason before rejecting.'
        )
      );
      return;
    }
    setProcessingId(order.id);
    try {
      await onRejectOrder(order, rejectReason.trim());
      setRejectReason('');
      onNotify(
        'warning',
        t('تم رفض طلب التشغيل', 'Production order rejected'),
        t(
          `تم إرجاع أمر الإنتاج ${order.productionOrder} مع تسجيل سبب الرفض.`,
          `Order ${order.productionOrder} returned with reason recorded.`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleReceivePallet = async (card: ProductCard) => {
    setProcessingId(card.id);
    try {
      await onConfirmReceiveCard(card);
      onNotify(
        'success',
        t('تم استلام وسحب البالتة للمخازن', 'Pallet received into warehouse'),
        t(
          `البالتة رقم ${card.palletNumber} (${card.barcode}) تم تأكيد سحبها إلى المخزن بنجاح.`,
          `Pallet ${card.palletNumber} (${card.barcode}) received successfully.`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleTransferToCustomer = async (card: ProductCard) => {
    setProcessingId(card.id);
    try {
      await onTransferToCustomer(card);
      onNotify(
        'success',
        t('تم تحويل البالتة للعميل', 'Pallet transferred to customer'),
        t(
          `البالتة رقم ${card.palletNumber} (${card.barcode}) أصبحت حالتها اللوجستية «لدى العميل» وظهرت في سجل البالتات لدى العملاء.`,
          `Pallet ${card.palletNumber} (${card.barcode}) status changed to "At Customer" and moved to the Customer Pallets Log.`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-surface-enter">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t('قسم المخازن', 'Warehouse Department')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              'مراجعة طلبات التشغيل الواردة من التخطيط (للقراءة فقط) واستلام البالتات المقبولة من الجودة.',
              'Review incoming Planning orders (read-only) and receive QC-approved pallets.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 shrink-0">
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
              `طلبات التشغيل (${pendingOrders.length})`,
              `Order Requests (${pendingOrders.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pallets')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'pallets'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(
              `استلام البالتات المقبولة (${approvedCardsPendingReceipt.length})`,
              `Receive Approved (${approvedCardsPendingReceipt.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('warehouse_stock')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'warehouse_stock'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(
              `سجل البالتات لدى المخازن (${receivedCards.length})`,
              `Warehouse Pallets (${receivedCards.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('customers')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'customers'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(
              `سجل البالتات لدى العملاء (${customerCards.length})`,
              `Customer Pallets (${customerCards.length})`
            )}
          </button>
        </div>
      </div>

      {activeTab === 'orders' ? (
        pendingOrders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
            <PackageCheck className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <h2 className="font-display text-base font-bold text-slate-800">
              {t(
                'لا توجد طلبات تشغيل معلقة حالياً',
                'No pending production orders'
              )}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {t(
                'عند قيام قسم التخطيط بإرسال طلب تشغيل منتج جديد سيظهر هنا فوراً بكامل بنوده.',
                'New production orders submitted by Planning will appear here automatically.'
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <aside className="xl:col-span-4">
              <div className="rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-4 py-3">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    {t(
                      `إشعارات طلبات التشغيل (${pendingOrders.length})`,
                      `Incoming Orders (${pendingOrders.length})`
                    )}
                  </h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {pendingOrders.map((order) => {
                    const isSelected = activeOrder?.id === order.id;
                    return (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => {
                          setSelectedOrderId(order.id);
                          setRejectReason('');
                        }}
                        className={`w-full px-4 py-3.5 text-start transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#FDF2F2]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                            {order.productionOrder}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            {order.orderDate}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-700 truncate">
                          {order.productName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {order.machine} · {t('الكمية:', 'Qty:')}{' '}
                          <span className="font-mono tabular-nums">
                            {order.requiredQty.toLocaleString('en-US')}
                          </span>
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            <div className="xl:col-span-8">
              {activeOrder && (
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        {t(
                          'طلب موافقة تصنيع منتج',
                          'Manufacturing Approval Request'
                        )}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {t(
                          'بيانات قسم التخطيط — معروضة للقراءة فقط ولا يمكن تعديلها',
                          'Planning data — read-only and locked from edits'
                        )}
                      </p>
                    </div>
                    <span className="font-mono text-xs text-slate-500">
                      {t('أمر رقم', 'Order')} {activeOrder.productionOrder}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <ReadOnlyField label={t('أمر الإنتاج', 'Production Order')} value={activeOrder.productionOrder} mono />
                    <ReadOnlyField label={t('أسم المنتج', 'Product Name')} value={activeOrder.productName} />
                    <ReadOnlyField label={t('الماكينة', 'Machine')} value={activeOrder.machine} />
                    <ReadOnlyField label={t('كود المنتج الداخلي', 'Product Code')} value={activeOrder.productCode} mono />
                    <ReadOnlyField label={t('كود اللون الداخلي', 'Color Code')} value={activeOrder.colorCode || '—'} mono />
                    <ReadOnlyField label={t('كود الخامة الداخلي', 'Material Code')} value={activeOrder.materialCode || '—'} mono />
                    <ReadOnlyField label={t('اسم الخامة', 'Material Name')} value={activeOrder.materialName || '—'} />
                    <ReadOnlyField label={t('اسم اللون', 'Color Name')} value={activeOrder.colorName || '—'} />
                    <ReadOnlyField
                      label={t('كمية الإنتاج المطلوبة', 'Required Qty')}
                      value={activeOrder.requiredQty.toLocaleString('en-US')}
                      mono
                    />
                    <ReadOnlyField label={t('تاريخ الطلب', 'Order Date')} value={activeOrder.orderDate} mono />
                  </div>

                  <div className="mt-6 border-t border-slate-200 pt-5">
                    <label
                      htmlFor="wh-reject-reason"
                      className="mb-1.5 block text-sm font-semibold text-slate-800"
                    >
                      {t('السبب في حالة الرفض', 'Rejection Reason (if rejected)')}
                    </label>
                    <textarea
                      id="wh-reject-reason"
                      rows={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={t(
                        'اكتب هنا ملاحظات نقص الخامة أو اللون أو سبب رفض بدء التشغيل...',
                        'Describe any missing material, color, or reason for rejecting...'
                      )}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15"
                    />

                    <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                      <button
                        type="button"
                        disabled={processingId === activeOrder.id}
                        onClick={() => handleReject(activeOrder)}
                        className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:opacity-60 cursor-pointer"
                      >
                        <XCircle className="h-4 w-4" />
                        {t('رفض الطلب', 'Reject Order')}
                      </button>
                      <button
                        type="button"
                        disabled={processingId === activeOrder.id}
                        onClick={() => handleApprove(activeOrder)}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                      >
                        <Check className="h-4 w-4" />
                        {t('موافقة وتأكيد توفر البنود', 'Approve & Confirm Stock')}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      ) : activeTab === 'pallets' ? (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                {t(
                  `البالتات المقبولة (Approved) بانتظار السحب للمخازن (${approvedCardsPendingReceipt.length})`,
                  `Approved Pallets Awaiting Pickup (${approvedCardsPendingReceipt.length})`
                )}
              </h2>
            </div>
            {approvedCardsPendingReceipt.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-slate-500">
                {t(
                  'لا توجد بالتات مقبولة بانتظار السحب حالياً.',
                  'No approved pallets awaiting warehouse pickup.'
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-start text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('أمر الإنتاج', 'Order No.')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('اسم المنتج', 'Product Name')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('رقم البالتة', 'Pallet ID')}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t('الكمية', 'Qty')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('ختم الجودة', 'QC Stamp')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t('إجراءات', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {approvedCardsPendingReceipt.map((card) => (
                      <tr key={card.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                          {card.barcode}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {card.productionOrder}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {card.productName}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {card.palletNumber}
                        </td>
                        <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {card.palletQty.toLocaleString('en-US')}
                        </td>
                        <td className="px-4 py-3 text-emerald-700 font-semibold whitespace-nowrap">
                          <div>{card.qcStamp || 'Approved'}</div>
                          {card.quarantineDisposition === 'REWORK' && (
                            <div className="mt-0.5 text-[11px] font-medium text-emerald-600">
                              {t(
                                'معاد تشغيلها من المحجوزات',
                                'Reworked from Quarantine'
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={processingId === card.id}
                              onClick={() => handleReceivePallet(card)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t('تأكيد السحب للمخزن', 'Confirm Pickup')}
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

          {receivedCards.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="font-display text-sm font-bold text-slate-800">
                  {t(
                    `سجل البالتات التي تم سحبها للمخازن (${receivedCards.length})`,
                    `Received Pallets History (${receivedCards.length})`
                  )}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-start text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('أمر الإنتاج', 'Order No.')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('اسم المنتج', 'Product Name')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('البالتة', 'Pallet')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{t('الكمية', 'Qty')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('المستلم', 'Received By')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('تاريخ الاستلام', 'Date')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t('إجراءات', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {receivedCards.map((card) => (
                      <tr key={card.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {card.barcode}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {card.productionOrder}
                        </td>
                        <td className="px-4 py-2.5 text-slate-800 max-w-[200px] truncate">
                          {card.productName}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {card.palletNumber}
                        </td>
                        <td className="px-4 py-2.5 text-end font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {card.palletQty.toLocaleString('en-US')}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                          {card.warehouseReceivedBy || '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                          {formatDateTime(card.warehouseReceivedAt)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={processingId === card.id}
                              onClick={() => handleTransferToCustomer(card)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9B2226] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7F1B1E] disabled:opacity-60 cursor-pointer"
                            >
                              <Truck className="h-3.5 w-3.5" />
                              {t('تحويل للعميل', 'Transfer to Customer')}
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
        </div>
      ) : activeTab === 'warehouse_stock' ? (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {t(
                  `سجل البالتات لدى المخازن (${filteredReceivedCards.length})`,
                  `Warehouse Pallets Log (${filteredReceivedCards.length})`
                )}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t(
                  `جميع البالتات المسحوبة والمتاحة حالياً في المخازن — إجمالي الكمية: `,
                  `All pallets currently in Warehouse stock — Total Qty: `
                )}
                <strong className="font-mono tabular-nums text-slate-800">
                  {filteredReceivedTotalQty.toLocaleString('en-US')}
                </strong>
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                  isAr ? 'right-3' : 'left-3'
                }`}
              />
              <input
                type="search"
                value={warehouseSearch}
                onChange={(e) => setWarehouseSearch(e.target.value)}
                placeholder={t(
                  'بحث بالباركود أو أمر الإنتاج أو البالتة...',
                  'Search barcode, order no. or pallet...'
                )}
                className={`w-full rounded-lg border border-slate-300 bg-white py-1.5 text-sm outline-none focus:border-[#9B2226] ${
                  isAr ? 'pl-3 pr-9' : 'pl-9 pr-3'
                }`}
              />
            </div>
          </div>
          {filteredReceivedCards.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <PackageCheck className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              <h3 className="font-display text-base font-bold text-slate-800">
                {t(
                  'لا توجد بالتات مسجلة لدى المخازن حالياً',
                  'No pallets currently in Warehouse stock'
                )}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {t(
                  'تظهر هنا جميع البالتات بعد تأكيد سحبها من تبويب «استلام البالتات المقبولة» وقبل تحويلها للعملاء.',
                  'Pallets appear here after confirming pickup from Receive Approved and before transferring to customers.'
                )}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-start text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('الباركود', 'Barcode')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('أمر الإنتاج', 'Order No.')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('اسم المنتج', 'Product Name')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('رقم البالتة', 'Pallet ID')}</th>
                    <th className="px-4 py-3 text-end font-semibold whitespace-nowrap">{t('الكمية', 'Qty')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('الحالة اللوجستية', 'Logistic Status')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('المستلم', 'Received By')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('تاريخ الاستلام', 'Date')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReceivedCards.map((card) => (
                    <tr key={card.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {card.barcode}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                        {card.productionOrder}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 max-w-[200px] truncate">
                        {card.productName}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {card.palletNumber}
                      </td>
                      <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {card.palletQty.toLocaleString('en-US')}
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700 whitespace-nowrap">
                        {t('لدى المخازن', 'In Warehouse')}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {card.warehouseReceivedBy || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                        {formatDateTime(card.warehouseReceivedAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={processingId === card.id}
                            onClick={() => handleTransferToCustomer(card)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9B2226] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7F1B1E] disabled:opacity-60 cursor-pointer"
                          >
                            <Truck className="h-3.5 w-3.5" />
                            {t('تحويل للعميل', 'Transfer to Customer')}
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
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {t(
                  `سجل البالتات لدى العملاء (${filteredCustomerCards.length})`,
                  `Customer Pallets Log (${filteredCustomerCards.length})`
                )}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t(
                  'جميع البالتات التي تم تحويلها من المخازن وتغيّرت حالتها اللوجستية إلى «لدى العميل».',
                  'All pallets dispatched from Warehouse with logistic status "At Customer".'
                )}
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                  isAr ? 'right-3' : 'left-3'
                }`}
              />
              <input
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder={t(
                  'بحث بالباركود أو أمر الإنتاج أو البالتة...',
                  'Search barcode, order no. or pallet...'
                )}
                className={`w-full rounded-lg border border-slate-300 bg-white py-1.5 text-sm outline-none focus:border-[#9B2226] ${
                  isAr ? 'pl-3 pr-9' : 'pl-9 pr-3'
                }`}
              />
            </div>
          </div>
          {filteredCustomerCards.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <Truck className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              <h3 className="font-display text-base font-bold text-slate-800">
                {t(
                  'لا توجد بالتات محوّلة للعملاء بعد',
                  'No pallets transferred to customers yet'
                )}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {t(
                  'اضغط على «تحويل للعميل» بجانب أي بالتة في سجل البالتات التي تم سحبها للمخازن لنقلها هنا.',
                  'Click "Transfer to Customer" on any pallet in Received Pallets History to list it here.'
                )}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-start text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('الباركود', 'Barcode')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('أمر الإنتاج', 'Order No.')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('اسم المنتج', 'Product Name')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('رقم البالتة', 'Pallet ID')}</th>
                    <th className="px-4 py-3 text-end font-semibold whitespace-nowrap">{t('الكمية', 'Qty')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('الحالة اللوجستية', 'Logistic Status')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('بواسطة', 'Dispatched By')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('تاريخ التحويل', 'Transfer Date')}</th>
                    <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('الكارت', 'Card')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomerCards.map((card) => (
                    <tr key={card.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {card.barcode}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                        {card.productionOrder}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 max-w-[200px] truncate">
                        {card.productName}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {card.palletNumber}
                      </td>
                      <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {card.palletQty.toLocaleString('en-US')}
                      </td>
                      <td className="px-4 py-3 font-bold text-blue-700 whitespace-nowrap">
                        {t('لدى العميل', 'At Customer')}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {card.deliveredToCustomerBy || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                        {formatDateTime(card.deliveredToCustomerAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPreviewCard(card)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {t('الكارت', 'Card')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ReadOnlyField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p
        className={`mt-0.5 text-sm font-semibold text-slate-900 ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
      >
        {value}
      </p>
    </div>
  );
}

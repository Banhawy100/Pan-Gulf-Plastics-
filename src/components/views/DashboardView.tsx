import {
  ArrowLeft,
  ClipboardList,
  Factory,
  PackageCheck,
  Search,
  Settings,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import {
  DepartmentId,
  getEffectiveQcStatus,
  isQuarantineQcStatus,
  ProductCard,
  ProductionOrder,
} from '../../types/system';
import { usePreferences } from '../../lib/i18n';

interface DashboardViewProps {
  orders: ProductionOrder[];
  cards: ProductCard[];
  onNavigate: (dept: DepartmentId) => void;
  onPreviewCard: (card: ProductCard) => void;
}

export function DashboardView({
  orders,
  cards,
  onNavigate,
  onPreviewCard,
}: DashboardViewProps) {
  const { t, isAr, orderStatusLabel, qcStatusLabel } = usePreferences();

  const pendingWarehouseOrders = orders.filter(
    (o) => o.status === 'PENDING_WAREHOUSE'
  );
  const readyForProductionOrders = orders.filter(
    (o) => o.status === 'WAREHOUSE_APPROVED' || o.status === 'IN_PRODUCTION'
  );
  const pendingQcCards = cards.filter((c) => c.qcStatus === 'PENDING');
  const approvedAwaitingWarehouse = cards.filter(
    (c) => c.qcStatus === 'APPROVED' && !c.warehouseReceived
  );
  const quarantinePending = cards.filter(
    (c) => isQuarantineQcStatus(c.qcStatus) && !c.quarantineMoved
  );
  const quarantineAwaitingReceipt = cards.filter(
    (c) =>
      isQuarantineQcStatus(c.qcStatus) &&
      c.quarantineMoved &&
      !c.quarantineReceived
  );
  const scrapPickupPending = cards.filter(
    (c) =>
      c.quarantineDisposition === 'SCRAP_SENT' &&
      !c.scrapReceivedByProduction
  );

  const stages = [
    {
      id: 'planning' as DepartmentId,
      title: t('1. التخطيط', '1. Planning'),
      description: t(
        'إصدار أوامر التشغيل ومنع تكرار رقم أمر الشغل',
        'Issue production orders and block duplicate order numbers'
      ),
      count: orders.length,
      countLabel: t('إجمالي أوامر التشغيل', 'Total production orders'),
      icon: ClipboardList,
      actionText: t('إدارة الطلبات', 'Manage orders'),
      highlight: false,
    },
    {
      id: 'warehouse' as DepartmentId,
      title: t('2. المخازن', '2. Warehouse'),
      description: t(
        'مراجعة توفر الخامات واستلام البالتات المقبولة',
        'Verify raw materials and receive approved pallets'
      ),
      count: pendingWarehouseOrders.length + approvedAwaitingWarehouse.length,
      countLabel: t(
        `${pendingWarehouseOrders.length} طلب معلق · ${approvedAwaitingWarehouse.length} بالتة للاستلام`,
        `${pendingWarehouseOrders.length} pending · ${approvedAwaitingWarehouse.length} to receive`
      ),
      icon: PackageCheck,
      actionText: t('مراجعة الإشعارات', 'Review alerts'),
      highlight:
        pendingWarehouseOrders.length > 0 || approvedAwaitingWarehouse.length > 0,
    },
    {
      id: 'production' as DepartmentId,
      title: t('3. الانتاج', '3. Production'),
      description: t(
        'إصدار كروت المنتج وتوليد الباركود ونقل المحجوزات',
        'Issue product cards, generate barcodes, move quarantine pallets'
      ),
      count: readyForProductionOrders.length,
      countLabel: t(
        `${readyForProductionOrders.length} أمر جاهز · ${quarantinePending.length + scrapPickupPending.length} إشعار مرفوض/تكسير`,
        `${readyForProductionOrders.length} ready · ${quarantinePending.length + scrapPickupPending.length} rejected/scrap`
      ),
      icon: Factory,
      actionText: t('إصدار الكروت', 'Issue cards'),
      highlight: quarantinePending.length > 0 || scrapPickupPending.length > 0,
    },
    {
      id: 'quality' as DepartmentId,
      title: t('4. الجودة', '4. Quality'),
      description: t(
        'فحص البالتات وتحديد Approved أو Sort أو Scrap',
        'Inspect pallets and decide Approved, Sort, or Scrap'
      ),
      count: pendingQcCards.length + quarantineAwaitingReceipt.length,
      countLabel: t(
        `${pendingQcCards.length} للفحص · ${quarantineAwaitingReceipt.length} لاستلام المحجوزات`,
        `${pendingQcCards.length} to inspect · ${quarantineAwaitingReceipt.length} quarantine receipts`
      ),
      icon: ShieldCheck,
      actionText: t('بدء الفحص', 'Start inspection'),
      highlight:
        pendingQcCards.length > 0 || quarantineAwaitingReceipt.length > 0,
    },
  ];

  const recentCards = cards.slice(0, 8);
  const arrowClass = isAr ? 'h-4 w-4 shrink-0' : 'h-4 w-4 shrink-0 rotate-180';

  return (
    <div className="space-y-8 animate-surface-enter">
      {/* Header banner */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold text-[#9B2226]">
            {t(
              'Pan Gulf Plastics S.A.E · عبر الخليج للبلاستيك',
              'Pan Gulf Plastics S.A.E · Industrial Operations'
            )}
          </p>
          <h1 className="font-display mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            {t(
              'نظام إصدار ومتابعة كروت تعريف المنتج',
              'Product Identification Card Workflow'
            )}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
            {t(
              'سير عمل متسلسل بين الأقسام بحيث تظل بيانات كل مرحلة سابقة للقراءة فقط، ولا ينتقل الطلب للمرحلة التالية إلا بعد المراجعة والموافقة.',
              'Sequential multi-department workflow where previous stage entries remain strictly read-only until reviewed and approved.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('planning')}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9B2226] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] whitespace-nowrap cursor-pointer"
          >
            <ClipboardList className="h-4 w-4" />
            {t('طلب تشغيل منتج جديد', 'New Production Order')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('recall')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Search className="h-4 w-4" />
            {t('استدعاء وبحث شامل', 'Recall & Search')}
          </button>
        </div>
      </div>

      {/* Attention alerts strip */}
      {(quarantineAwaitingReceipt.length > 0 ||
        quarantinePending.length > 0 ||
        scrapPickupPending.length > 0 ||
        approvedAwaitingWarehouse.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {approvedAwaitingWarehouse.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('warehouse')}
              className="flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-start transition-colors hover:bg-emerald-50 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <PackageCheck className="h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <p className="font-display text-sm font-bold text-emerald-950">
                    {t(
                      `يوجد ${approvedAwaitingWarehouse.length} كارت مقبول (Approved) جاهز للسحب للمخازن`,
                      `${approvedAwaitingWarehouse.length} approved card(s) ready for warehouse receipt`
                    )}
                  </p>
                  <p className="text-xs text-emerald-800">
                    {t(
                      'انقر لفتح قسم المخازن وتأكيد سحب البالتات المقبولة',
                      'Click to open Warehouse and confirm pallet pickup'
                    )}
                  </p>
                </div>
              </div>
              <ArrowLeft className={`${arrowClass} text-emerald-700`} />
            </button>
          )}
          {quarantinePending.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('production')}
              className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-start transition-colors hover:bg-amber-50 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <TriangleAlert className="h-5 w-5 shrink-0 text-amber-700" />
                <div>
                  <p className="font-display text-sm font-bold text-amber-950">
                    {t(
                      `يوجد ${quarantinePending.length} بالتة (Sort / Scrap) بانتظار طلب استلامها من الإنتاج للمحجوزات`,
                      `${quarantinePending.length} Sort / Scrap pallet(s) waiting for Production receipt request`
                    )}
                  </p>
                  <p className="text-xs text-amber-800">
                    {t(
                      'انقر لفتح قسم الإنتاج والضغط على «طلب استلام بالتة في منطقة المحجوزات»',
                      'Open Production to click "Request Quarantine Receipt"'
                    )}
                  </p>
                </div>
              </div>
              <ArrowLeft className={`${arrowClass} text-amber-700`} />
            </button>
          )}
          {scrapPickupPending.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('production')}
              className="flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50/70 p-4 text-start transition-colors hover:bg-red-50 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <TriangleAlert className="h-5 w-5 shrink-0 text-red-700" />
                <div>
                  <p className="font-display text-sm font-bold text-red-950">
                    {t(
                      `يوجد ${scrapPickupPending.length} بالتة من المحجوزات بانتظار استلام الإنتاج للتكسير`,
                      `${scrapPickupPending.length} pallet(s) from Quarantine awaiting Production crushing pickup`
                    )}
                  </p>
                  <p className="text-xs text-red-800">
                    {t(
                      'انقر لفتح قسم الإنتاج وتأكيد استلام البالتات للتكسير',
                      'Open Production to confirm crushing pickup'
                    )}
                  </p>
                </div>
              </div>
              <ArrowLeft className={`${arrowClass} text-red-700`} />
            </button>
          )}
          {quarantineAwaitingReceipt.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('quarantine')}
              className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-start transition-colors hover:bg-amber-50 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <TriangleAlert className="h-5 w-5 shrink-0 text-amber-700" />
                <div>
                  <p className="font-display text-sm font-bold text-amber-950">
                    {t(
                      `يوجد ${quarantineAwaitingReceipt.length} طلب استلام بالتة في منطقة المحجوزات بانتظار تأكيد الجودة`,
                      `${quarantineAwaitingReceipt.length} Quarantine receipt request(s) awaiting Quality confirmation`
                    )}
                  </p>
                  <p className="text-xs text-amber-800">
                    {t(
                      'انقر لفتح منطقة المحجوزات وتأكيد الاستلام لإضافتها رسمياً',
                      'Open Quarantine Area to confirm receipt and add pallets'
                    )}
                  </p>
                </div>
              </div>
              <ArrowLeft className={`${arrowClass} text-amber-700`} />
            </button>
          )}
        </div>
      )}

      {/* 4-Stage Sequential Pipeline Cards */}
      <div>
        <h2 className="font-display mb-4 text-base font-bold text-slate-900">
          {t('مراحل العمل والأقسام', 'Workflow Stages & Departments')}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stages.map((stage) => {
            const Icon = stage.icon;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => onNavigate(stage.id)}
                className={`group flex h-full flex-col justify-between rounded-xl border bg-white p-5 text-start transition-colors cursor-pointer ${
                  stage.highlight
                    ? 'border-[#9B2226]/40 hover:border-[#9B2226]'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Icon
                      className={`h-5 w-5 ${
                        stage.highlight ? 'text-[#9B2226]' : 'text-slate-600'
                      }`}
                    />
                    <span className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                      {stage.count}
                    </span>
                  </div>
                  <h3 className="font-display mt-4 text-base font-bold text-slate-900">
                    {stage.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {stage.description}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                  <span className="text-slate-500 tabular-nums">
                    {stage.countLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#9B2226] whitespace-nowrap">
                    {stage.actionText}
                    <ArrowLeft
                      className={`h-3.5 w-3.5 ${isAr ? '' : 'rotate-180'}`}
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent activity split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-sm font-bold text-slate-900">
              {t('أحدث أوامر التشغيل', 'Recent Production Orders')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('planning')}
              className="text-xs font-semibold text-[#9B2226] hover:underline whitespace-nowrap cursor-pointer"
            >
              {t(`عرض الكل (${orders.length})`, `View all (${orders.length})`)}
            </button>
          </div>
          {orders.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-slate-600">
                {t(
                  'لا توجد أوامر تشغيل مسجلة بعد.',
                  'No production orders recorded yet.'
                )}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('planning')}
                className="mt-3 text-xs font-semibold text-[#9B2226] hover:underline cursor-pointer"
              >
                {t(
                  'إضافة أول أمر تشغيل من قسم التخطيط',
                  'Create your first order in Planning'
                )}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-start font-semibold">
                      {t('أمر الإنتاج', 'Order No.')}
                    </th>
                    <th className="px-4 py-2.5 text-start font-semibold">
                      {t('اسم المنتج', 'Product')}
                    </th>
                    <th className="px-4 py-2.5 text-end font-semibold">
                      {t('الكمية', 'Qty')}
                    </th>
                    <th className="px-4 py-2.5 text-start font-semibold">
                      {t('الحالة', 'Status')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.slice(0, 6).map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {order.productionOrder}
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-[180px] truncate">
                        {order.productName}
                      </td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {order.requiredQty.toLocaleString('en-US')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        {orderStatusLabel(order.status, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-sm font-bold text-slate-900">
              {t('أحدث كروت تعريف المنتج', 'Recent Product Cards')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('recall')}
              className="text-xs font-semibold text-[#9B2226] hover:underline whitespace-nowrap cursor-pointer"
            >
              {t(
                `الاستدعاء الكامل (${cards.length})`,
                `Full recall (${cards.length})`
              )}
            </button>
          </div>
          {recentCards.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-slate-600">
                {t(
                  'لم يتم إصدار أي كروت منتج بعد.',
                  'No product cards issued yet.'
                )}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('production')}
                className="mt-3 text-xs font-semibold text-[#9B2226] hover:underline cursor-pointer"
              >
                {t(
                  'انتقل إلى قسم الإنتاج بعد اعتماد المخازن',
                  'Go to Production after warehouse approval'
                )}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-start font-semibold">
                      {t('الباركود', 'Barcode')}
                    </th>
                    <th className="px-4 py-2.5 text-start font-semibold">
                      {t('البالتة', 'Pallet')}
                    </th>
                    <th className="px-4 py-2.5 text-start font-semibold">
                      {t('حالة الجودة', 'QC Status')}
                    </th>
                    <th className="px-4 py-2.5 text-start font-semibold">
                      {t('طباعة', 'Print')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentCards.map((card) => (
                    <tr key={card.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {card.barcode}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {card.palletNumber}
                      </td>
                      {(() => {
                        const effectiveStatus = getEffectiveQcStatus(card);
                        return (
                          <td
                            className={`px-4 py-3 font-semibold whitespace-nowrap ${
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
                          </td>
                        );
                      })()}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPreviewCard(card)}
                          className="font-semibold text-[#9B2226] hover:underline cursor-pointer"
                        >
                          {t('معاينة', 'Preview')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Quick Settings footer note */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-500">
        <span>
          {t(
            'جميع البيانات محفوظة محلياً بأمان داخل متصفحك (IndexedDB) لضمان سرعة الاستجابة والعمل المستمر.',
            'All data is safely stored locally inside your browser (IndexedDB) for fast offline performance.'
          )}
        </span>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-[#9B2226] cursor-pointer"
        >
          <Settings className="h-3.5 w-3.5" />
          {t('إدارة الصلاحيات والنسخ الاحتياطي', 'Manage permissions & backups')}
        </button>
      </div>
    </div>
  );
}

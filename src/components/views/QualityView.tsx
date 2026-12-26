import { useMemo, useState } from 'react';
import {
  Check,
  Printer,
  Search,
  ShieldCheck,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import {
  getEffectiveQcStatus,
  isQuarantineQcStatus,
  PalletQcStatus,
  ProductCard,
  QC_STATUS_META,
} from '../../types/system';
import { usePreferences } from '../../lib/i18n';

interface QualityViewProps {
  cards: ProductCard[];
  actorLabel: string;
  onDecideQc: (
    card: ProductCard,
    decision: 'APPROVED' | 'SORT' | 'SCRAP',
    stamp: string,
    notes: string,
    controllerName: string
  ) => Promise<void>;
  onRejectQc: (
    card: ProductCard,
    reason: string,
    controllerName: string,
    status: 'SORT' | 'SCRAP' | 'REJECTED'
  ) => Promise<void>;
  onApproveQuarantineReceipt?: (
    card: ProductCard,
    notes: string
  ) => Promise<void>;
  onOpenQuarantine?: () => void;
  onPreviewCard: (card: ProductCard) => void;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

export function QualityView({
  cards,
  onDecideQc,
  onRejectQc,
  onApproveQuarantineReceipt,
  onOpenQuarantine,
  onPreviewCard,
  onNotify,
}: QualityViewProps) {
  const { t, isAr, shiftLabel, qcStatusLabel } = usePreferences();
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [decision, setDecision] = useState<'APPROVED' | 'SORT' | 'SCRAP'>('APPROVED');
  const [qcStamp, setQcStamp] = useState('');
  const [qcControllerName, setQcControllerName] = useState('');
  const [notes, setNotes] = useState('');
  const [reviewedSearch, setReviewedSearch] = useState('');
  const [reviewedStatusFilter, setReviewedStatusFilter] = useState<
    'ALL' | 'APPROVED' | 'SORT' | 'SCRAP' | 'REJECTED'
  >('ALL');
  const [processing, setProcessing] = useState(false);

  const pendingCards = cards.filter((c) => c.qcStatus === 'PENDING');
  const reviewedCards = useMemo(
    () => cards.filter((c) => c.qcStatus !== 'PENDING'),
    [cards]
  );
  const filteredReviewedCards = useMemo(() => {
    const q = reviewedSearch.trim().toLowerCase();
    return reviewedCards.filter((card) => {
      if (
        reviewedStatusFilter !== 'ALL' &&
        getEffectiveQcStatus(card) !== reviewedStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [
        card.barcode,
        card.productionOrder,
        card.productName,
        card.palletNumber,
        card.batchNo,
        card.operator,
        card.qcStamp || '',
        card.qcControllerName || '',
        card.qcRejectReason || '',
        card.qcNotes || '',
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [reviewedCards, reviewedSearch, reviewedStatusFilter]);
  const quarantineReceiptRequests = cards.filter(
    (c) =>
      isQuarantineQcStatus(c.qcStatus) &&
      c.quarantineMoved &&
      !c.quarantineReceived
  );

  const activeCard =
    pendingCards.find((c) => c.id === selectedCardId) || pendingCards[0] || null;

  const handleConfirmDecision = async () => {
    if (!activeCard) return;
    setProcessing(true);
    try {
      await onDecideQc(
        activeCard,
        decision,
        qcStamp.trim(),
        notes.trim(),
        qcControllerName.trim()
      );
      setQcStamp('');
      setQcControllerName('');
      setNotes('');
      const destination =
        decision === 'APPROVED'
          ? t('قسم المخازن لسحب البالتة المقبولة', 'Warehouse for pallet pickup')
          : t(
              'قسم الإنتاج — تم إرسال إشعار لطلب استلام البالتة في منطقة المحجوزات',
              'Production — notified to request Quarantine receipt'
            );
      onNotify(
        decision === 'APPROVED' ? 'success' : 'warning',
        t(
          `تم اعتماد قرار الجودة: ${QC_STATUS_META[decision].ar} (${QC_STATUS_META[decision].en})`,
          `QC Decision saved: ${QC_STATUS_META[decision].en}`
        ),
        t(
          `تم تحويل كارت البالتة رقم ${activeCard.palletNumber} إلى ${destination}.`,
          `Pallet ${activeCard.palletNumber} routed to ${destination}.`
        )
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleQuickConfirmReceipt = async (card: ProductCard) => {
    if (!onApproveQuarantineReceipt) return;
    const reason = (card.qcRejectReason || card.qcNotes || '').trim();
    setProcessing(true);
    try {
      await onApproveQuarantineReceipt(card, '');
      onNotify(
        'success',
        t(
          'تم تأكيد استلام البالتة وإضافتها لمنطقة المحجوزات',
          'Pallet confirmed and added to Quarantine Area'
        ),
        t(
          `البالتة رقم ${card.palletNumber} (${card.barcode})${reason ? ` — سبب الرفض: ${reason}` : ''} أصبحت الآن ضمن سجل منطقة المحجوزات.`,
          `Pallet ${card.palletNumber} (${card.barcode})${reason ? ` — Reason: ${reason}` : ''} is now in the Quarantine Area.`
        )
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!activeCard) return;
    if (!notes.trim()) {
      onNotify(
        'warning',
        t('سبب الرفض مطلوب', 'Rejection reason required'),
        t(
          'يرجى كتابة سبب رفض الكارت في حقل الملاحظات قبل الضغط على رفض.',
          'Please enter the rejection reason in the notes field first.'
        )
      );
      return;
    }
    const rejectStatus: 'SORT' | 'SCRAP' | 'REJECTED' =
      decision === 'SORT' || decision === 'SCRAP' ? decision : 'REJECTED';
    setProcessing(true);
    try {
      await onRejectQc(
        activeCard,
        notes.trim(),
        qcControllerName.trim(),
        rejectStatus
      );
      setQcStamp('');
      setQcControllerName('');
      setNotes('');
      onNotify(
        'warning',
        t(
          `تم تسجيل قرار الجودة (${QC_STATUS_META[rejectStatus].ar}) وإرسال إشعار لقسم الإنتاج`,
          `QC decision saved (${QC_STATUS_META[rejectStatus].en}) — Production notified`
        ),
        t(
          `تم رفض البالتة رقم ${activeCard.palletNumber} (${QC_STATUS_META[rejectStatus].ar}) وإرسال إشعار لقسم الإنتاج لطلب استلامها في منطقة المحجوزات.`,
          `Pallet ${activeCard.palletNumber} (${QC_STATUS_META[rejectStatus].en}) rejected and Production was notified to request Quarantine receipt.`
        )
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6 animate-surface-enter">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          {t(
            'قسم الجودة — فحص واعتماد البالتات',
            'Quality Department — Pallet Inspection'
          )}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {t(
            'راجع بيانات التخطيط والإنتاج (للقراءة فقط) ثم حدد حالة البالتة: Approved أو Sort أو Scrap.',
            'Review locked Planning & Production fields, then assign Approved, Sort, or Scrap.'
          )}
        </p>
      </div>

      {quarantineReceiptRequests.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/80 p-4">
          <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <TriangleAlert className="h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h2 className="font-display text-sm font-bold text-amber-950">
                  {t(
                    `إشعار استلام بالتات في منطقة المحجوزات (${quarantineReceiptRequests.length})`,
                    `Quarantine Receipt Requests from Production (${quarantineReceiptRequests.length})`
                  )}
                </h2>
                <p className="text-xs text-amber-800">
                  {t(
                    'طلب قسم الإنتاج استلام البالتات التالية — عند تأكيد الاستلام تُضاف مباشرة إلى سجل منطقة المحجوزات.',
                    'Production requested receipt — confirming adds them directly to the Quarantine Area.'
                  )}
                </p>
              </div>
            </div>
            {onOpenQuarantine && (
              <button
                type="button"
                onClick={onOpenQuarantine}
                className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 whitespace-nowrap cursor-pointer"
              >
                {t('فتح منطقة المحجوزات', 'Open Quarantine Area')}
              </button>
            )}
          </div>
          <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
            <table className="w-full min-w-[720px] text-start text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3.5 py-2.5 text-start font-semibold">{t('القرار', 'Decision')}</th>
                  <th className="px-3.5 py-2.5 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                  <th className="px-3.5 py-2.5 text-start font-semibold">{t('اسم المنتج', 'Product Name')}</th>
                  <th className="px-3.5 py-2.5 text-start font-semibold">{t('البالتة', 'Pallet')}</th>
                  <th className="px-3.5 py-2.5 text-end font-semibold">{t('الكمية', 'Qty')}</th>
                  <th className="px-3.5 py-2.5 text-start font-semibold">{t('سبب الرفض / الملاحظات', 'Rejection Reason / Notes')}</th>
                  <th className="px-3.5 py-2.5 text-start font-semibold">{t('إجراء', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quarantineReceiptRequests.map((card) => (
                  <tr key={card.id} className="hover:bg-slate-50/70">
                    <td
                      className={`px-3.5 py-2.5 font-bold whitespace-nowrap ${qcStatusTextColor(
                        card.qcStatus
                      )}`}
                    >
                      {qcStatusLabel(card.qcStatus)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {card.barcode}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-800">{card.productName}</td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-900">{card.palletNumber}</td>
                    <td className="px-3.5 py-2.5 text-end font-mono tabular-nums font-semibold text-slate-900">
                      {card.palletQty.toLocaleString('en-US')}
                    </td>
                    <td className="px-3.5 py-2.5 max-w-[260px] whitespace-normal break-words">
                      <span
                        className={
                          card.qcRejectReason || card.qcNotes
                            ? 'font-medium text-red-700'
                            : 'text-slate-500'
                        }
                      >
                        {card.qcRejectReason || card.qcNotes || '—'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {onApproveQuarantineReceipt && (
                          <button
                            type="button"
                            disabled={processing}
                            onClick={() => handleQuickConfirmReceipt(card)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t('تأكيد الاستلام', 'Confirm Receipt')}
                          </button>
                        )}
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

      {pendingCards.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <h2 className="font-display text-base font-bold text-slate-800">
            {t(
              'لا توجد طلبات طباعة كارت بانتظار فحص الجودة',
              'No product cards awaiting QC inspection'
            )}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              'عند قيام قسم الإنتاج بإصدار كارت منتج جديد سيظهر هنا فوراً للمراجعة والاعتماد.',
              'New cards submitted by Production will appear here for inspection.'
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
                    `طلبات الفحص المعلقة (${pendingCards.length})`,
                    `Pending Inspection (${pendingCards.length})`
                  )}
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {pendingCards.map((card) => {
                  const isSelected = activeCard?.id === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        setSelectedCardId(card.id);
                        setNotes('');
                        setDecision('APPROVED');
                      }}
                      className={`w-full px-4 py-3.5 text-start transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#FDF2F2]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                          {card.barcode}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {t('بالتة', 'Pallet')} {card.palletNumber}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-slate-700 truncate">
                        {card.productName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {t('أمر', 'Order')} {card.productionOrder} ·{' '}
                        {t('الكمية', 'Qty')}{' '}
                        <span className="font-mono tabular-nums">
                          {card.palletQty.toLocaleString('en-US')}
                        </span>
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          <div className="xl:col-span-8">
            {activeCard && (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      {t('بيانات التخطيط (للقراءة فقط)', 'Planning Data (Read-only)')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => onPreviewCard(activeCard)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9B2226] hover:underline cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      {t('معاينة الكارت', 'Preview Card')}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                    <LockedCell label={t('أمر الإنتاج', 'Order No.')} value={activeCard.productionOrder} mono />
                    <LockedCell label={t('أسم المنتج', 'Product Name')} value={activeCard.productName} />
                    <LockedCell label={t('الماكينة', 'Machine')} value={activeCard.machine} />
                    <LockedCell label={t('كود المنتج', 'Product Code')} value={activeCard.productCode} mono />
                    <LockedCell label={t('كود اللون', 'Color Code')} value={activeCard.colorCode || '—'} mono />
                    <LockedCell label={t('كود الخامة', 'Material Code')} value={activeCard.materialCode || '—'} mono />
                    <LockedCell label={t('اسم الخامة', 'Material')} value={activeCard.materialName || '—'} />
                    <LockedCell label={t('اسم اللون', 'Color')} value={activeCard.colorName || '—'} />
                    <LockedCell
                      label={t('الكمية المطلوبة', 'Required Qty')}
                      value={activeCard.requiredQty.toLocaleString('en-US')}
                      mono
                    />
                    <LockedCell label={t('تاريخ الطلب', 'Order Date')} value={activeCard.orderDate} mono />
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <h2 className="font-display mb-3 text-sm font-bold text-slate-900">
                    {t('بيانات الإنتاج (للقراءة فقط)', 'Production Data (Read-only)')}
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <LockedCell label={t('تاريخ الإنتاج', 'Production Date')} value={activeCard.productionDate} mono />
                    <LockedCell label={t('الوردية', 'Shift')} value={shiftLabel(activeCard.shift)} />
                    <LockedCell label={t('رقم التشغيلة', 'Batch No.')} value={activeCard.batchNo} mono />
                    <LockedCell label={t('رقم البالتة', 'Pallet ID')} value={activeCard.palletNumber} mono />
                    <LockedCell
                      label={t('العدد بالبالتة', 'Pallet Qty')}
                      value={activeCard.palletQty.toLocaleString('en-US')}
                      mono
                    />
                    <LockedCell label={t('المشغل', 'Operator')} value={activeCard.operator} />
                    <div className="col-span-2">
                      <LockedCell label={t('الباركود', 'Barcode')} value={activeCard.barcode} mono />
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-5">
                  <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <label
                      htmlFor="qc-select"
                      className="font-display text-sm font-bold text-slate-900"
                    >
                      {t('حالة البالتة (قرار الجودة)', 'Pallet Status (QC Decision)')}
                    </label>
                    <select
                      id="qc-select"
                      value={decision}
                      onChange={(e) =>
                        setDecision(
                          e.target.value as 'APPROVED' | 'SORT' | 'SCRAP'
                        )
                      }
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#9B2226]"
                    >
                      <option value="APPROVED">{t('Approved — موافقة', 'Approved')}</option>
                      <option value="SORT">{t('Sort — فرز', 'Sort')}</option>
                      <option value="SCRAP">{t('Scrap — تكسير', 'Scrap')}</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {(
                      [
                        {
                          value: 'APPROVED' as const,
                          label: t('موافقة — Approved', 'Approved'),
                          hint: t('تحويل للمخازن للسحب', 'Route to Warehouse'),
                          activeClass:
                            'border-emerald-700 bg-emerald-700 text-white',
                          idleClass:
                            'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100',
                        },
                        {
                          value: 'SORT' as const,
                          label: t('فرز — Sort', 'Sort'),
                          hint: t('تحويل لمنطقة المحجوزات', 'Route to Quarantine'),
                          activeClass:
                            'border-amber-600 bg-amber-600 text-white',
                          idleClass:
                            'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100',
                        },
                        {
                          value: 'SCRAP' as const,
                          label: t('تكسير — Scrap', 'Scrap'),
                          hint: t('تحويل لمنطقة المحجوزات', 'Route to Quarantine'),
                          activeClass:
                            'border-red-700 bg-red-700 text-white',
                          idleClass:
                            'border-red-200 bg-red-50 text-red-900 hover:bg-red-100',
                        },
                      ] as const
                    ).map((opt) => {
                      const active = decision === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setDecision(opt.value)}
                          className={`rounded-lg border px-4 py-3 text-center transition-colors cursor-pointer ${
                            active ? opt.activeClass : opt.idleClass
                          }`}
                        >
                          <p className="font-display text-sm font-bold">
                            {opt.label}
                          </p>
                          <p className="mt-0.5 text-[11px] opacity-90">
                            {opt.hint}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="qc-stamp"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        {t('ختم الجودة (Q.C. Stamp)', 'Q.C. Stamp')}
                      </label>
                      <input
                        id="qc-stamp"
                        type="text"
                        value={qcStamp}
                        onChange={(e) => setQcStamp(e.target.value)}
                        placeholder={t('مثال: QC-01', 'e.g. QC-01')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="qc-controller-name"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        {t('اسم مراقب الجودة', 'Quality Controller Name')}
                      </label>
                      <input
                        id="qc-controller-name"
                        type="text"
                        value={qcControllerName}
                        onChange={(e) => setQcControllerName(e.target.value)}
                        placeholder={t(
                          'اكتب اسم مراقب الجودة...',
                          'Enter controller name...'
                        )}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="qc-notes"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        {t(
                          'ملاحظات الفحص أو سبب الرفض',
                          'Inspection Notes / Rejection Reason'
                        )}
                      </label>
                      <input
                        id="qc-notes"
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={t(
                          'ملاحظات اختيارية (إلزامية عند الرفض)...',
                          'Optional notes (required if rejected)...'
                        )}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226]"
                      />
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={handleReject}
                      className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60 cursor-pointer"
                    >
                      <XCircle className="h-4 w-4" />
                      {t('رفض', 'Reject')}
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={handleConfirmDecision}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      {t('موافقة واعتماد الحالة', 'Approve & Save Decision')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {reviewedCards.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-3.5 lg:flex-row lg:items-center">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-sm font-bold text-slate-900">
                {t(
                  `سجل الكروت المفحوصة (${filteredReviewedCards.length})`,
                  `Inspected Cards Log (${filteredReviewedCards.length})`
                )}
              </h2>
              {(reviewedSearch || reviewedStatusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setReviewedSearch('');
                    setReviewedStatusFilter('ALL');
                  }}
                  className="text-xs font-semibold text-[#9B2226] hover:underline cursor-pointer"
                >
                  {t('مسح الفلاتر', 'Clear filters')}
                </button>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative sm:w-72">
                <Search
                  className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                    isAr ? 'right-3' : 'left-3'
                  }`}
                />
                <input
                  type="search"
                  value={reviewedSearch}
                  onChange={(e) => setReviewedSearch(e.target.value)}
                  placeholder={t(
                    'بحث بالباركود، الأمر، المنتج، البالتة أو مراقب الجودة...',
                    'Search barcode, order, product, pallet or controller...'
                  )}
                  className={`w-full rounded-lg border border-slate-300 bg-white py-1.5 text-sm outline-none focus:border-[#9B2226] ${
                    isAr ? 'pl-3 pr-9' : 'pl-9 pr-3'
                  }`}
                />
              </div>
              <select
                value={reviewedStatusFilter}
                onChange={(e) =>
                  setReviewedStatusFilter(
                    e.target.value as
                      | 'ALL'
                      | 'APPROVED'
                      | 'SORT'
                      | 'SCRAP'
                      | 'REJECTED'
                  )
                }
                aria-label={t('فلتر حالة الكارت', 'Filter by card status')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
              >
                <option value="ALL">
                  {t('كل الحالات', 'All Statuses')}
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
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-start text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('الباركود', 'Barcode')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('أمر الإنتاج', 'Order No.')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('اسم المنتج', 'Product Name')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('البالتة', 'Pallet')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('حالة البالتة', 'QC Status')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('ختم الجودة', 'QC Stamp')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('مراقب الجودة', 'Quality Controller')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('طباعة', 'Print')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReviewedCards.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-sm text-slate-500"
                    >
                      {t(
                        'لا توجد كروت مفحوصة مطابقة للبحث أو الفلتر الحالي.',
                        'No inspected cards match the current search or filter.'
                      )}
                    </td>
                  </tr>
                ) : (
                filteredReviewedCards.map((card) => {
                  const rawStamp = (card.qcStamp || '').trim();
                  const cleanStamp =
                    rawStamp === 'مستخدم 1 (أساسي)' ||
                    rawStamp === 'مستخدم 1 (اساسي)' ||
                    rawStamp === 'Primary User 1' ||
                    rawStamp === 'User 1'
                      ? ''
                      : rawStamp;
                  return (
                  <tr key={card.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {card.barcode}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                      {card.productionOrder}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800">{card.productName}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-900">
                      {card.palletNumber}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-bold whitespace-nowrap ${qcStatusTextColor(
                        getEffectiveQcStatus(card)
                      )}`}
                    >
                      {qcStatusLabel(getEffectiveQcStatus(card))}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                      {cleanStamp || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                      {card.qcControllerName || '—'}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onPreviewCard(card)}
                        className="inline-flex items-center gap-1 font-semibold text-[#9B2226] hover:underline cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        {t('طباعة', 'Print')}
                      </button>
                    </td>
                  </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function qcStatusTextColor(status: PalletQcStatus): string {
  if (status === 'APPROVED') return 'text-emerald-700';
  if (status === 'SORT') return 'text-amber-700';
  if (status === 'SCRAP' || status === 'REJECTED') return 'text-red-700';
  return 'text-slate-600';
}

function LockedCell({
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

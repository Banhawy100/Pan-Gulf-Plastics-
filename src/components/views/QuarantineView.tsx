import { useMemo, useState } from 'react';
import {
  Check,
  Hammer,
  Lock,
  LogOut,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import {
  ActiveSession,
  DepartmentAuth,
  isQuarantineQcStatus,
  ProductCard,
  QC_STATUS_META,
} from '../../types/system';
import { usePreferences } from '../../lib/i18n';
import { DepartmentGate } from '../DepartmentGate';

interface QuarantineViewProps {
  cards: ProductCard[];
  canEdit: boolean;
  qualityAuthConfig?: DepartmentAuth;
  onUnlockQuality: (session: ActiveSession) => void;
  onApproveQuarantineReceipt: (
    card: ProductCard,
    notes: string
  ) => Promise<void>;
  onRejectQuarantineReceipt: (
    card: ProductCard,
    reason: string
  ) => Promise<void>;
  onPreviewCard: (card: ProductCard) => void;
  onRework: (card: ProductCard) => Promise<void>;
  onSendToScrap: (card: ProductCard) => Promise<void>;
  onLogoutQuality?: () => void;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

export function QuarantineView({
  cards,
  canEdit,
  qualityAuthConfig,
  onUnlockQuality,
  onApproveQuarantineReceipt,
  onRejectQuarantineReceipt,
  onPreviewCard,
  onRework,
  onSendToScrap,
  onLogoutQuality,
  onNotify,
}: QuarantineViewProps) {
  const { t, isAr, qcStatusLabel, formatDateTime } = usePreferences();
  const [activeTab, setActiveTab] = useState<'pending' | 'received'>('pending');
  const [decisionFilter, setDecisionFilter] = useState<
    'ALL' | 'SORT' | 'SCRAP' | 'REJECTED'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [rowNotes, setRowNotes] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [showQualityUnlock, setShowQualityUnlock] = useState(false);

  const allQuarantineCards = useMemo(
    () => cards.filter((c) => isQuarantineQcStatus(c.qcStatus)),
    [cards]
  );

  // Only pallets for which Production clicked "Request Quarantine Receipt" appear here
  const pendingReceiptCards = useMemo(
    () =>
      allQuarantineCards.filter(
        (c) => Boolean(c.quarantineMoved) && !c.quarantineReceived
      ),
    [allQuarantineCards]
  );

  // Only pallets confirmed by Quality remain in the Quarantine Area log;
  // remove pallets once Quality chooses Rework or sends to Scrap and Production confirms pickup
  const receivedCards = useMemo(
    () =>
      allQuarantineCards.filter((c) => {
        if (!c.quarantineReceived) return false;
        if (c.quarantineDisposition === 'REWORK') return false;
        if (
          c.quarantineDisposition === 'SCRAP_SENT' &&
          Boolean(c.scrapReceivedByProduction)
        ) {
          return false;
        }
        return true;
      }),
    [allQuarantineCards]
  );

  const sortCount = receivedCards.filter((c) => c.qcStatus === 'SORT').length;
  const scrapCount = receivedCards.filter((c) => c.qcStatus === 'SCRAP').length;
  const rejectedCount = receivedCards.filter(
    (c) => c.qcStatus === 'REJECTED'
  ).length;

  const currentList = useMemo(() => {
    const base =
      activeTab === 'pending' ? pendingReceiptCards : receivedCards;
    const q = searchQuery.trim().toLowerCase();
    return base.filter((card) => {
      if (decisionFilter !== 'ALL' && card.qcStatus !== decisionFilter) {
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
        card.qcNotes || '',
        card.quarantineNotes || '',
      ].some((field) => field.toLowerCase().includes(q));
    });
  }, [
    activeTab,
    pendingReceiptCards,
    receivedCards,
    decisionFilter,
    searchQuery,
  ]);

  const handleApprove = async (card: ProductCard) => {
    if (!canEdit) {
      setShowQualityUnlock(true);
      return;
    }
    setProcessingId(card.id);
    try {
      const notes = (rowNotes[card.id] || '').trim();
      const reason = (card.qcRejectReason || card.qcNotes || '').trim();
      await onApproveQuarantineReceipt(card, notes);
      setRowNotes((prev) => {
        const next = { ...prev };
        delete next[card.id];
        return next;
      });
      onNotify(
        'success',
        t(
          'تمت الموافقة واستلام البالتة في منطقة المحجوزات',
          'Pallet approved and received in Quarantine Area'
        ),
        t(
          `البالتة رقم ${card.palletNumber} (${card.barcode}) — ${QC_STATUS_META[card.qcStatus].ar}${reason ? ` · سبب الرفض: ${reason}` : ''}.`,
          `Pallet ${card.palletNumber} (${card.barcode}) — ${QC_STATUS_META[card.qcStatus].en}${reason ? ` · Reason: ${reason}` : ''}.`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (card: ProductCard) => {
    if (!canEdit) {
      setShowQualityUnlock(true);
      return;
    }
    const reason = (rowNotes[card.id] || '').trim();
    if (!reason) {
      onNotify(
        'warning',
        t('سبب الرفض مطلوب', 'Rejection reason required'),
        t(
          'يرجى كتابة سبب رفض استلام البالتة في خانة الملاحظات قبل الضغط على رفض.',
          'Please enter the rejection reason in the notes field first.'
        )
      );
      return;
    }
    setProcessingId(card.id);
    try {
      await onRejectQuarantineReceipt(card, reason);
      setRowNotes((prev) => {
        const next = { ...prev };
        delete next[card.id];
        return next;
      });
      onNotify(
        'warning',
        t(
          'تم رفض استلام البالتة في المحجوزات',
          'Quarantine receipt rejected'
        ),
        t(
          `تم تسجيل سبب الرفض على الباركود (${card.barcode}).`,
          `Recorded rejection reason on barcode (${card.barcode}).`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleReworkClick = async (card: ProductCard) => {
    if (!canEdit) {
      setShowQualityUnlock(true);
      return;
    }
    setProcessingId(card.id);
    try {
      const reason = (card.qcRejectReason || card.qcNotes || '').trim();
      await onRework(card);
      onNotify(
        'success',
        t(
          'تم إرسال إشعار للمخازن بوجود بالتة جيدة للاستلام',
          'Warehouse notified: good pallet ready for pickup'
        ),
        t(
          `البالتة رقم ${card.palletNumber} (${card.barcode})${reason ? ` — سبب الرفض السابق: ${reason}` : ''} — تمت إعادة تشغيلها وتحويلها للمخازن.`,
          `Pallet ${card.palletNumber} (${card.barcode})${reason ? ` — Previous reason: ${reason}` : ''} — reworked and sent to Warehouse.`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleScrapClick = async (card: ProductCard) => {
    if (!canEdit) {
      setShowQualityUnlock(true);
      return;
    }
    setProcessingId(card.id);
    try {
      const reason = (card.qcRejectReason || card.qcNotes || '').trim();
      await onSendToScrap(card);
      onNotify(
        'warning',
        t(
          'تم إرسال إشعار للإنتاج باستلام البالتة للتكسير',
          'Production notified: pallet ready for crushing pickup'
        ),
        t(
          `البالتة رقم ${card.palletNumber} (${card.barcode})${reason ? ` — سبب الرفض: ${reason}` : ''} — تم تحويلها لقسم الإنتاج للتكسير.`,
          `Pallet ${card.palletNumber} (${card.barcode})${reason ? ` — Reason: ${reason}` : ''} — sent to Production for crushing.`
        )
      );
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-surface-enter">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t(
              'منطقة المحجوزات (Sort & Scrap)',
              'Quarantine Area (Sort & Scrap)'
            )}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              'تابعة لإدارة الجودة — الاطلاع متاح لجميع الأقسام، والموافقة والاستلام والتعديل لإدارة الجودة فقط.',
              'Owned by Quality — visible to all departments, editable & approvable by Quality only.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'pending'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(
                `بانتظار الاستلام والموافقة (${pendingReceiptCards.length})`,
                `Pending Receipt (${pendingReceiptCards.length})`
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('received')}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'received'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(
                `سجل المستلم (${receivedCards.length})`,
                `Received Log (${receivedCards.length})`
              )}
            </button>
          </div>
        </div>
      </div>

      {!canEdit ? (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3 text-sm text-slate-700">
            <Lock className="h-4 w-4 shrink-0 text-slate-500" />
            <span>
              {t('وضع', 'Mode:')}{' '}
              <strong className="text-slate-900">
                {t('القراءة فقط', 'Read-only')}
              </strong>{' '}
              —{' '}
              {t(
                'يمكنك متابعة جميع البالتات المحجوزة، أما الموافقة والاستلام والتعديل فهي بصلاحية',
                'you can view all quarantine pallets, while approval & edits require'
              )}{' '}
              <strong className="text-[#9B2226]">
                {t('إدارة الجودة فقط', 'Quality Department access')}
              </strong>
              .
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowQualityUnlock(true)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#9B2226] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7F1B1E] whitespace-nowrap cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5" />
            {t('دخول الجودة للتعديل', 'Quality Sign In to Edit')}
          </button>
        </div>
      ) : (
        <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-3 text-xs font-semibold text-emerald-900 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <Check className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              {t(
                'صلاحية التعديل مفعّلة (حساب الجودة مفتوح) — يمكنك الموافقة واستلام البالتات أو رفضها وتسجيل الملاحظات.',
                'Edit mode enabled (Quality unlocked) — you can approve, receive, or reject pallets.'
              )}
            </span>
          </div>
          {onLogoutQuality && (
            <button
              type="button"
              onClick={onLogoutQuality}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#9B2226] transition-colors hover:bg-red-50 whitespace-nowrap cursor-pointer"
            >
              <LogOut className={`h-3.5 w-3.5 ${isAr ? 'scale-x-[-1]' : ''}`} />
              {t('تسجيل خروج الجودة', 'Log Out Quality')}
            </button>
          )}
        </div>
      )}

      <div
        className={`grid grid-cols-2 gap-4 ${
          rejectedCount > 0 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
        }`}
      >
        <MetricTile
          label={t('إجمالي المضاف بالمحجوزات', 'Confirmed in Quarantine')}
          value={receivedCards.length}
        />
        <MetricTile
          label={t('طلبات استلام من الإنتاج', 'Receipt Requests')}
          value={pendingReceiptCards.length}
          tone={pendingReceiptCards.length > 0 ? 'amber' : 'neutral'}
        />
        <MetricTile
          label={t('فرز مستلم (Sort)', 'Sort Received')}
          value={sortCount}
          tone="amber"
        />
        <MetricTile
          label={t('تكسير مستلم (Scrap)', 'Scrap Received')}
          value={scrapCount}
          tone="red"
        />
        {rejectedCount > 0 && (
          <MetricTile
            label={t('مرفوض مستلم (Rejected)', 'Rejected Received')}
            value={rejectedCount}
            tone="red"
          />
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-8">
            <Search
              className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                isAr ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'بحث بالباركود، أمر الإنتاج، اسم المنتج، رقم البالتة أو المشغل...',
                'Search barcode, order no., product, pallet ID or operator...'
              )}
              className={`w-full rounded-lg border border-slate-300 bg-white py-2 text-sm outline-none focus:border-[#9B2226] ${
                isAr ? 'pl-3 pr-10' : 'pl-10 pr-3'
              }`}
            />
          </div>
          <div className="md:col-span-4">
            <select
              value={decisionFilter}
              onChange={(e) =>
                setDecisionFilter(
                  e.target.value as 'ALL' | 'SORT' | 'SCRAP' | 'REJECTED'
                )
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
              aria-label={t('فلتر قرار الجودة', 'Filter by QC decision')}
            >
              <option value="ALL">
                {t('الكل (فرز وتكسير ومرفوض)', 'All (Sort, Scrap & Rejected)')}
              </option>
              <option value="SORT">
                {t('Sort — فرز فقط', 'Sort only')}
              </option>
              <option value="SCRAP">
                {t('Scrap — تكسير فقط', 'Scrap only')}
              </option>
              <option value="REJECTED">
                {t('Rejected — مرفوض فقط', 'Rejected only')}
              </option>
            </select>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        {currentList.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <h2 className="font-display text-base font-bold text-slate-800">
              {activeTab === 'pending'
                ? t(
                    'لا توجد بالتات بانتظار الاستلام والموافقة حالياً',
                    'No pallets awaiting quarantine receipt right now'
                  )
                : t(
                    'لا توجد بالتات مستلمة في سجل المحجوزات بعد',
                    'No received pallets recorded yet'
                  )}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {activeTab === 'pending'
                ? t(
                    'تظهر هنا طلبات الاستلام فور قيام قسم الإنتاج بالضغط على «طلب استلام بالتة في منطقة المحجوزات».',
                    'Requests appear here after Production clicks "Request Quarantine Receipt".'
                  )
                : t(
                    'تُضاف البالتة إلى منطقة المحجوزات فور تأكيد قسم الجودة لاستلامها.',
                    'Pallets are added here once Quality confirms receipt.'
                  )}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-start text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('قرار الجودة', 'QC Decision')}</th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('الباركود', 'Barcode')}</th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('أمر الإنتاج', 'Order No.')}</th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('اسم المنتج', 'Product Name')}</th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('البالتة', 'Pallet')}</th>
                  <th className="px-4 py-3 text-end font-semibold whitespace-nowrap">{t('الكمية', 'Qty')}</th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('سبب الرفض', 'Rejection Reason')}</th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">{t('تحويل الإنتاج', 'Production Move')}</th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">
                    {activeTab === 'pending'
                      ? t('ملاحظات / سبب رفض الاستلام (للجودة)', 'Notes / Receipt Rejection (QC)')
                      : t('بيانات الاستلام والملاحظات', 'Receipt Details & Notes')}
                  </th>
                  <th className="px-4 py-3 text-start font-semibold whitespace-nowrap">
                    {activeTab === 'pending'
                      ? t('الإجراءات', 'Actions')
                      : t('الإجراءات', 'Actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentList.map((card) => (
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
                    <td className="px-4 py-3 font-medium text-slate-800 max-w-[200px] truncate">
                      {card.productName}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {card.palletNumber}
                    </td>
                    <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {card.palletQty.toLocaleString('en-US')}
                    </td>
                    <td className="px-4 py-3 max-w-[240px] whitespace-normal break-words">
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
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={
                          card.quarantineMoved
                            ? 'font-semibold text-emerald-700'
                            : 'font-medium text-slate-500'
                        }
                      >
                        {card.quarantineMoved
                          ? t('تم التحويل من الإنتاج', 'Moved by Production')
                          : t('بانتظار تحويل الإنتاج', 'Awaiting move')}
                      </span>
                    </td>

                    {activeTab === 'pending' ? (
                      <>
                        <td className="px-4 py-3 min-w-[230px]">
                          {canEdit ? (
                            <div className="space-y-1">
                              <input
                                type="text"
                                value={rowNotes[card.id] ?? ''}
                                onChange={(e) =>
                                  setRowNotes((prev) => ({
                                    ...prev,
                                    [card.id]: e.target.value,
                                  }))
                                }
                                placeholder={t(
                                  'موقع الحجز / ملاحظة / سبب الرفض...',
                                  'Bay location / note / reject reason...'
                                )}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#9B2226]"
                              />
                              {card.quarantineRejectReason && (
                                <p className="text-[11px] font-medium text-red-700">
                                  {t('رفض سابق:', 'Previous rejection:')}{' '}
                                  {card.quarantineRejectReason}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-600">
                              {card.quarantineRejectReason
                                ? `${t('رفض:', 'Rejected:')} ${card.quarantineRejectReason}`
                                : card.qcNotes || '—'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  disabled={processingId === card.id}
                                  onClick={() => handleApprove(card)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  {t('استلام وموافقة', 'Receive & Approve')}
                                </button>
                                <button
                                  type="button"
                                  disabled={processingId === card.id}
                                  onClick={() => handleReject(card)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60 cursor-pointer"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  {t('رفض', 'Reject')}
                                </button>
                              </>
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
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3 text-slate-700">
                          <p className="font-semibold text-emerald-800">
                            {t('المستلم:', 'Received by:')}{' '}
                            {card.quarantineReceivedBy || '—'} ·{' '}
                            <span className="font-mono font-normal text-slate-500">
                              {formatDateTime(card.quarantineReceivedAt)}
                            </span>
                          </p>
                          {card.quarantineNotes && (
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {card.quarantineNotes}
                            </p>
                          )}
                          {card.quarantineDisposition === 'SCRAP_SENT' && (
                            <p
                              className={`mt-1 text-[11px] font-semibold ${
                                card.scrapReceivedByProduction
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {card.scrapReceivedByProduction
                                ? t(
                                    `تم استلامها للتكسير بواسطة الإنتاج (${card.scrapReceivedByProductionBy || '—'})`,
                                    `Picked up for crushing by Production (${card.scrapReceivedByProductionBy || '—'})`
                                  )
                                : t(
                                    'تم إرسال إشعار للإنتاج — بانتظار الاستلام للتكسير',
                                    'Production notified — awaiting pickup for crushing'
                                  )}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {card.quarantineDisposition !== 'SCRAP_SENT' && (
                              <>
                                <button
                                  type="button"
                                  disabled={processingId === card.id}
                                  onClick={() => handleReworkClick(card)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  {t('إعادة تشغيل', 'Rework')}
                                </button>
                                <button
                                  type="button"
                                  disabled={processingId === card.id}
                                  onClick={() => handleScrapClick(card)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                                >
                                  <Hammer className="h-3.5 w-3.5" />
                                  {t('تكسير', 'Scrap')}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => onPreviewCard(card)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {t('طباعة', 'Print')}
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showQualityUnlock && !canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative w-full max-w-md rounded-xl bg-transparent">
            <button
              type="button"
              onClick={() => setShowQualityUnlock(false)}
              className={`absolute top-14 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer ${
                isAr ? 'left-3' : 'right-3'
              }`}
              aria-label={t('إغلاق', 'Close')}
            >
              <X className="h-4 w-4" />
            </button>
            <DepartmentGate
              department="quality"
              authConfig={qualityAuthConfig}
              onUnlock={(session) => {
                onUnlockQuality(session);
                setShowQualityUnlock(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function MetricTile({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'amber' | 'red';
}) {
  const numColor =
    tone === 'amber'
      ? 'text-amber-700'
      : tone === 'red'
        ? 'text-red-700'
        : 'text-slate-900';

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`font-mono mt-1 text-2xl font-bold tabular-nums ${numColor}`}>
        {value.toLocaleString('en-US')}
      </p>
    </div>
  );
}

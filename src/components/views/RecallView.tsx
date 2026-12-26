import { useMemo, useState } from 'react';
import { FileDown, Printer, Search } from 'lucide-react';
import {
  getEffectiveQcStatus,
  PalletQcStatus,
  ProductCard,
  QC_STATUS_META,
  ShiftCode,
} from '../../types/system';
import { exportRecallCardsExcel } from '../../lib/excel';
import { usePreferences } from '../../lib/i18n';

interface RecallViewProps {
  cards: ProductCard[];
  onPreviewCard: (card: ProductCard) => void;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

const PAGE_SIZE = 100;

export function RecallView({
  cards,
  onPreviewCard,
  onNotify,
}: RecallViewProps) {
  const { t, isAr, qcStatusLabel } = usePreferences();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PalletQcStatus>('ALL');
  const [shiftFilter, setShiftFilter] = useState<'ALL' | ShiftCode>('ALL');
  const [page, setPage] = useState(1);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((card) => {
      const effectiveStatus = getEffectiveQcStatus(card);
      if (statusFilter !== 'ALL' && effectiveStatus !== statusFilter) return false;
      if (shiftFilter !== 'ALL' && card.shift !== shiftFilter) return false;
      if (!q) return true;
      return [
        card.productionOrder,
        card.productName,
        card.machine,
        card.productCode,
        card.colorCode,
        card.materialCode,
        card.materialName,
        card.colorName,
        String(card.requiredQty),
        card.orderDate,
        card.productionDate,
        card.shift,
        card.batchNo,
        card.palletNumber,
        String(card.palletQty),
        card.operator,
        QC_STATUS_META[effectiveStatus].ar,
        QC_STATUS_META[effectiveStatus].en,
        card.deliveredToCustomer
          ? 'لدى العميل'
          : card.warehouseReceived
            ? 'تم السحب للمخزن'
            : card.quarantineDisposition === 'SCRAP_SENT' ||
                card.scrapReceivedByProduction
              ? card.scrapReceivedByProduction
                ? 'تم التسليم للإنتاج للتكسير'
                : 'تم التحويل للتكسير بانتظار استلام الإنتاج'
              : '',
        card.deliveredToCustomer
          ? 'At Customer'
          : card.warehouseReceived
            ? 'Received in warehouse'
            : card.quarantineDisposition === 'SCRAP_SENT' ||
                card.scrapReceivedByProduction
              ? card.scrapReceivedByProduction
                ? 'Received by Production for crushing'
                : 'Sent to crushing awaiting Production receipt'
              : '',
        card.barcode,
      ].some((val) => val.toLowerCase().includes(q));
    });
  }, [cards, searchQuery, statusFilter, shiftFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCards.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedCards = useMemo(
    () =>
      filteredCards.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredCards, safePage]
  );

  const handleExport = () => {
    if (filteredCards.length === 0) {
      onNotify(
        'warning',
        t('لا توجد بيانات للتصدير', 'No data to export'),
        t(
          'لا توجد صفوف مطابقة للبحث الحالي.',
          'No rows match the current filter.'
        )
      );
      return;
    }
    exportRecallCardsExcel(filteredCards);
    onNotify(
      'success',
      t('تم تصدير البيانات إلى إكسيل', 'Exported to Excel'),
      t(
        `تم تنزيل ${filteredCards.length} كارت منتج بنجاح.`,
        `Downloaded ${filteredCards.length} product card(s).`
      )
    );
  };

  return (
    <div className="space-y-6 animate-surface-enter">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t('استدعاء وبحث شامل', 'Recall & Global Search')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              'البحث الفوري بأي بند من بنود التخطيط أو الإنتاج أو الجودة أو رقم الباركود مع إمكانية إعادة طباعة الكارت.',
              'Search across planning, production, quality fields, or barcode and reprint any card.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileDown className="h-4 w-4" />
          {t('تصدير إلى إكسيل', 'Export Excel')}
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search
              className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                isAr ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t(
                'خانة بحث بأي بند: أمر الإنتاج، الباركود، اسم المنتج، التشغيلة، المشغل...',
                'Search any field: order no., barcode, product, batch, operator...'
              )}
              className={`w-full rounded-lg border border-slate-300 bg-white py-2 text-sm text-slate-900 outline-none focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15 ${
                isAr ? 'pl-3 pr-10' : 'pl-10 pr-3'
              }`}
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | PalletQcStatus);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
              aria-label={t('فلتر حالة البالتة', 'Filter by pallet status')}
            >
              <option value="ALL">
                {t('فلتر الحالة: الكل', 'Status: All')}
              </option>
              <option value="PENDING">
                {t('بانتظار فحص الجودة', 'Pending QC')}
              </option>
              <option value="APPROVED">
                {t('Approved — موافقة', 'Approved')}
              </option>
              <option value="SORT">{t('Sort — فرز', 'Sort')}</option>
              <option value="SCRAP">{t('Scrap — تكسير', 'Scrap')}</option>
              <option value="REJECTED">{t('مرفوض', 'Rejected')}</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={shiftFilter}
              onChange={(e) => {
                setShiftFilter(e.target.value as 'ALL' | ShiftCode);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#9B2226]"
              aria-label={t('فلتر الوردية', 'Filter by shift')}
            >
              <option value="ALL">
                {t('فلتر الوردية: الكل', 'Shift: All')}
              </option>
              <option value="A">{t('الوردية A', 'Shift A')}</option>
              <option value="B">{t('الوردية B', 'Shift B')}</option>
              <option value="C">{t('الوردية C', 'Shift C')}</option>
            </select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {t('إجمالي النتائج المطابقة:', 'Matching results:')}{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {filteredCards.length}
            </strong>{' '}
            {t('من أصل', 'of')}{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {cards.length}
            </strong>{' '}
            {t('كارت', 'cards')}
          </span>
          {(searchQuery || statusFilter !== 'ALL' || shiftFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setShiftFilter('ALL');
                setPage(1);
              }}
              className="font-semibold text-[#9B2226] hover:underline cursor-pointer"
            >
              {t('مسح الفلاتر', 'Clear filters')}
            </button>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1800px] text-start text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('أمر الإنتاج', 'Order No.')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('أسم المنتج', 'Product Name')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('الماكينة', 'Machine')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('كود المنتج الداخلي', 'Product Code')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('كود اللون الداخلي', 'Color Code')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('كود الخامة الداخلي', 'Material Code')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('اسم الخامة', 'Material')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('اسم اللون', 'Color')}</th>
                <th className="px-3 py-3 text-end font-semibold whitespace-nowrap">{t('كمية الإنتاج المطلوبة', 'Required Qty')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('تاريخ الطلب', 'Order Date')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('تاريخ الإنتاج', 'Production Date')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('الوردية', 'Shift')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('رقم التشغيلة', 'Batch No.')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('رقم البالتة', 'Pallet ID')}</th>
                <th className="px-3 py-3 text-end font-semibold whitespace-nowrap">{t('العدد بالبالتة', 'Pallet Qty')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('المشغل', 'Operator')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('حالة البالتة', 'QC Status')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('الباركود', 'Barcode')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('الحالة اللوجستية', 'Logistic Status')}</th>
                <th className="px-3 py-3 text-start font-semibold whitespace-nowrap">{t('طباعة', 'Print')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCards.length === 0 ? (
                <tr>
                  <td colSpan={20} className="px-4 py-14 text-center text-sm text-slate-500">
                    {t(
                      'لا توجد بيانات مطابقة للبحث الحالي.',
                      'No records match your search.'
                    )}
                  </td>
                </tr>
              ) : (
                paginatedCards.map((card) => {
                  const effectiveStatus = getEffectiveQcStatus(card);
                  const isScrapDispatched =
                    card.quarantineDisposition === 'SCRAP_SENT' ||
                    Boolean(card.scrapReceivedByProduction);
                  const logisticNote =
                    effectiveStatus === 'APPROVED'
                      ? card.deliveredToCustomer
                        ? t('لدى العميل', 'At Customer')
                        : card.warehouseReceived
                          ? t('تم السحب للمخزن', 'Received in warehouse')
                          : t('بانتظار السحب للمخزن', 'Awaiting warehouse pickup')
                      : isScrapDispatched
                        ? card.scrapReceivedByProduction
                          ? t(
                              'تم التسليم للإنتاج للتكسير',
                              'Received by Production for crushing'
                            )
                          : t(
                              'تم التحويل للتكسير — بانتظار استلام الإنتاج',
                              'Sent to crushing — awaiting Production receipt'
                            )
                        : effectiveStatus === 'SORT' ||
                            effectiveStatus === 'SCRAP' ||
                            effectiveStatus === 'REJECTED'
                          ? card.quarantineReceived
                            ? t('تم الاستلام بمنطقة المحجوزات', 'Received in quarantine')
                            : card.quarantineMoved
                              ? t('تم التحويل — بانتظار استلام الجودة', 'Moved — awaiting QC receipt')
                              : t('بانتظار النقل والاستلام بالمحجوزات', 'Awaiting move & quarantine receipt')
                          : '—';

                  return (
                    <tr key={card.id} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {card.productionOrder}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                        {card.productName}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                        {card.machine}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {card.productCode}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {card.colorCode || '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {card.materialCode || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                        {card.materialName || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                        {card.colorName || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {card.requiredQty.toLocaleString('en-US')}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {card.orderDate}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {card.productionDate}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                        {card.shift}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {card.batchNo}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {card.palletNumber}
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {card.palletQty.toLocaleString('en-US')}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                        {card.operator}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-bold whitespace-nowrap ${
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
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {card.barcode}
                      </td>
                      <td
                        className={`px-3 py-2.5 whitespace-nowrap ${
                          card.deliveredToCustomer
                            ? 'font-bold text-blue-700'
                            : isScrapDispatched
                              ? card.scrapReceivedByProduction
                                ? 'font-bold text-red-700'
                                : 'font-semibold text-amber-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {logisticNote}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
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
        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs">
            <span className="text-slate-500">
              {t('عرض', 'Showing')}{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {((safePage - 1) * PAGE_SIZE + 1).toLocaleString('en-US')}
              </strong>{' '}
              –{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {Math.min(safePage * PAGE_SIZE, filteredCards.length).toLocaleString('en-US')}
              </strong>{' '}
              {t('من', 'of')}{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {filteredCards.length.toLocaleString('en-US')}
              </strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                {t('السابق', 'Previous')}
              </button>
              <span className="font-mono tabular-nums text-slate-700">
                {t('صفحة', 'Page')} {safePage.toLocaleString('en-US')} /{' '}
                {totalPages.toLocaleString('en-US')}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                {t('التالي', 'Next')}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

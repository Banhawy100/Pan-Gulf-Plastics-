import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import {
  getEffectiveQcStatus,
  ProductCard,
  QC_STATUS_META,
  SHIFT_LABELS,
} from '../types/system';
import { usePreferences } from '../lib/i18n';
import { BarcodeSvg } from './BarcodeSvg';

interface ProductCardSheetProps {
  card: ProductCard;
  printableId?: string;
}

export function ProductCardSheet({
  card,
  printableId = 'printable-product-card',
}: ProductCardSheetProps) {
  const effectiveStatus = getEffectiveQcStatus(card);
  const statusMeta = QC_STATUS_META[effectiveStatus];
  const statusColorClass =
    effectiveStatus === 'APPROVED'
      ? 'text-emerald-800 bg-emerald-50'
      : effectiveStatus === 'SORT'
        ? 'text-amber-800 bg-amber-50'
        : effectiveStatus === 'SCRAP' || effectiveStatus === 'REJECTED'
          ? 'text-red-800 bg-red-50'
          : 'text-slate-700 bg-white';

  return (
    <div
      id={printableId}
      dir="ltr"
      className="mx-auto w-full max-w-[920px] border border-slate-300 bg-white p-6 text-slate-900"
    >
      {/* Header matching exact Pan Gulf Plastics Card reference */}
      <div className="mb-4 flex items-center justify-between gap-4 border-b border-slate-300 pb-4 print:mb-2.5 print:pb-2.5">
        <div className="flex shrink-0 items-center justify-center">
          <img
            src="/assets/aistudio/PG_Logo_dfda6cac.png"
            alt="Pan Gulf Plastics S.A.E"
            referrerPolicy="no-referrer"
            className="h-24 w-auto object-contain print:h-16"
          />
        </div>
        <div className="flex-1 text-center">
          <h2 className="font-display text-2xl font-extrabold tracking-wide text-slate-950 sm:text-3xl print:text-2xl">
            PRODUCT IDENTIFICATION CARD
          </h2>
          <p
            dir="rtl"
            className="font-display mt-1 text-2xl font-bold text-slate-900 sm:text-3xl print:mt-0.5 print:text-2xl"
          >
            كارت تعريف المنتج
          </p>
        </div>
        <div className="hidden w-24 shrink-0 sm:block print:block print:w-16" aria-hidden="true" />
      </div>

      {/* Bilingual bordered card grid matching Untitled_009e73a8.png */}
      <div className="space-y-2.5 text-sm print:space-y-2">
        {/* Row 1: Production Date | Shift */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
          <CardField
            labelEn="Production Date"
            labelAr="تاريخ الانتاج"
            value={card.productionDate}
            mono
          />
          <CardField
            labelEn="Shift"
            labelAr="الوردية"
            value={SHIFT_LABELS[card.shift] || card.shift}
          />
        </div>

        {/* Row 2: Product Name (full width) */}
        <CardField
          labelEn="Product Name"
          labelAr="اسم المنتج"
          value={card.productName}
          labelWidth="sm:w-44"
          bold
        />

        {/* Row 3: Material Code | Product int. code | Color */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
          <CardField
            labelEn="Material Code"
            labelAr="كود الخامة"
            value={card.materialCode || '—'}
            mono
            compact
          />
          <CardField
            labelEn="Product int. code"
            labelAr="كود المنتج"
            value={card.productCode || '—'}
            mono
            compact
          />
          <CardField
            labelEn="Color"
            labelAr="اللون"
            value={
              card.colorCode
                ? `${card.colorName} (${card.colorCode})`
                : card.colorName || '—'
            }
            compact
          />
        </div>

        {/* Row 4: Batch No. | Production Order | Pallet ID */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
          <CardField
            labelEn="Batch No."
            labelAr="رقم التشغيلة"
            value={card.batchNo}
            mono
            compact
          />
          <CardField
            labelEn="Production Order"
            labelAr="أمر الإنتاج"
            value={card.productionOrder}
            mono
            bold
            compact
          />
          <CardField
            labelEn="Pallet ID"
            labelAr="رقم البالتة"
            value={card.palletNumber}
            mono
            bold
            compact
          />
        </div>

        {/* Row 5: Pallet Qty | Pallet Status */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
          <CardField
            labelEn="Pallet Qty"
            labelAr="كمية البالتة"
            value={card.palletQty.toLocaleString('en-US')}
            mono
            bold
          />
          <div className="flex items-stretch border border-slate-700">
            <div className="flex w-36 shrink-0 flex-col justify-center border-r border-slate-700 bg-[#EFF4F8] px-3 py-2 text-left leading-tight">
              <span className="text-xs font-semibold text-slate-900">
                Pallet Status
              </span>
              <span dir="rtl" className="text-xs font-medium text-slate-700">
                حالة البالتة
              </span>
            </div>
            <div
              className={`flex flex-1 items-center justify-center px-3 py-2 text-center text-base font-bold ${statusColorClass}`}
            >
              <span>
                {statusMeta.en} — {statusMeta.ar}
              </span>
            </div>
          </div>
        </div>

        {/* Row 6: Q.C. Stamp | Operator */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
          <CardField
            labelEn="Q.C. Stamp"
            labelAr="ختم الجودة"
            value={(() => {
              const rawStamp = (card.qcStamp || '').trim();
              if (
                rawStamp === 'مستخدم 1 (أساسي)' ||
                rawStamp === 'مستخدم 1 (اساسي)' ||
                rawStamp === 'Primary User 1' ||
                rawStamp === 'User 1'
              ) {
                return '';
              }
              return rawStamp;
            })()}
          />
          <CardField
            labelEn="Operator"
            labelAr="المشغل"
            value={card.operator}
          />
        </div>

        {/* Bottom Barcode Box */}
        <div className="break-inside-avoid border border-slate-700 bg-white px-4 py-4 text-center print:py-2.5">
          <BarcodeSvg value={card.barcode} height={72} width={2.2} />
        </div>
      </div>
    </div>
  );
}

interface CardFieldProps {
  labelEn: string;
  labelAr: string;
  value: string;
  mono?: boolean;
  bold?: boolean;
  compact?: boolean;
  labelWidth?: string;
}

function CardField({
  labelEn,
  labelAr,
  value,
  mono = false,
  bold = false,
  compact = false,
  labelWidth,
}: CardFieldProps) {
  return (
    <div className="flex items-stretch border border-slate-700">
      <div
        className={`flex shrink-0 flex-col justify-center border-r border-slate-700 bg-[#EFF4F8] px-3 py-2 text-left leading-tight print:py-1.5 ${
          labelWidth ? labelWidth : compact ? 'w-32' : 'w-36'
        }`}
      >
        <span className="text-xs font-semibold text-slate-900">{labelEn}</span>
        <span dir="rtl" className="text-xs font-medium text-slate-700">
          {labelAr}
        </span>
      </div>
      <div
        className={`flex flex-1 items-center justify-center bg-white px-3 py-2 text-center text-slate-950 print:py-1.5 ${
          mono ? 'font-mono tabular-nums tracking-tight' : ''
        } ${bold ? 'text-base font-bold' : 'text-sm font-semibold'}`}
      >
        <span className="break-words">{value}</span>
      </div>
    </div>
  );
}

interface ProductCardPrintModalProps {
  card: ProductCard | null;
  onClose: () => void;
}

export function ProductCardPrintModal({
  card,
  onClose,
}: ProductCardPrintModalProps) {
  const { t } = usePreferences();

  useEffect(() => {
    if (!card) return;
    document.body.classList.add('has-print-card');
    return () => {
      document.body.classList.remove('has-print-card');
    };
  }, [card]);

  if (!card) return null;

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <div
      className="product-card-print-portal fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={t(
        'معاينة وطباعة كارت تعريف المنتج',
        'Preview & Print Product Identification Card'
      )}
    >
      <div className="product-card-print-dialog flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="product-card-print-toolbar flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              {t('معاينة كارت تعريف المنتج', 'Product Identification Card Preview')}
            </h3>
            <p className="text-xs text-slate-500">
              {t('أمر الإنتاج', 'Production Order')}{' '}
              <span className="font-mono font-semibold text-slate-800">
                {card.productionOrder}
              </span>{' '}
              · {t('الباركود', 'Barcode')}{' '}
              <span className="font-mono font-semibold text-slate-800">
                {card.barcode}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-lg bg-[#9B2226] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              {t('طباعة الكارت', 'Print Card')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label={t('إغلاق', 'Close')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="product-card-print-body overflow-y-auto bg-slate-100 p-6">
          <ProductCardSheet card={card} />
        </div>
      </div>
    </div>,
    document.body
  );
}

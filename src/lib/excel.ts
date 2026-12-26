import * as XLSX from 'xlsx';
import {
  CatalogItem,
  getEffectiveQcStatus,
  ProductCard,
  QC_STATUS_META,
  SHIFT_LABELS,
} from '../types/system';
import { generateId } from './crypto';

const CATALOG_HEADERS = [
  'أسم المنتج',
  'الماكينة',
  'كود المنتج الداخلي',
  'كود اللون الداخلي',
  'كود الخامة الداخلي',
  'اسم الخامة',
  'اسم اللون',
] as const;

export function downloadCatalogExcel(items: CatalogItem[], filename = 'مستلزمات_الانتاج_PanGulf.xlsx') {
  const rows = items.map((item) => ({
    'أسم المنتج': item.productName,
    'الماكينة': item.machine,
    'كود المنتج الداخلي': item.productCode,
    'كود اللون الداخلي': item.colorCode,
    'كود الخامة الداخلي': item.materialCode,
    'اسم الخامة': item.materialName,
    'اسم اللون': item.colorName,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [...CATALOG_HEADERS],
  });
  worksheet['!cols'] = [
    { wch: 28 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
    { wch: 28 },
    { wch: 16 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'مستلزمات الانتاج');
  XLSX.writeFile(workbook, filename);
}

export async function parseCatalogExcel(file: File): Promise<CatalogItem[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('ملف الإكسيل لا يحتوي على أي ورقة عمل.');
  }

  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });

  if (rawRows.length === 0) {
    throw new Error('ورقة العمل فارغة ولا تحتوي على صفوف بيانات.');
  }

  const normalizeHeader = (value: string): string =>
    value
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[أإآ]/g, 'ا')
      .toLowerCase();

  const readField = (
    row: Record<string, unknown>,
    candidates: string[],
    excludeTokens: string[] = []
  ): string => {
    const entries = Object.keys(row).map((key) => ({
      key,
      norm: normalizeHeader(key),
    }));
    const normalizedExcludes = excludeTokens.map(normalizeHeader);
    const isExcluded = (norm: string) =>
      normalizedExcludes.some((tok) => norm.includes(tok));

    // Pass 1: exact match respecting candidate priority
    for (const candidate of candidates) {
      const candNorm = normalizeHeader(candidate);
      const match = entries.find(
        (e) => !isExcluded(e.norm) && e.norm === candNorm
      );
      if (match) return String(row[match.key] ?? '').trim();
    }

    // Pass 2: substring match respecting candidate priority
    for (const candidate of candidates) {
      const candNorm = normalizeHeader(candidate);
      const match = entries.find(
        (e) => !isExcluded(e.norm) && e.norm.includes(candNorm)
      );
      if (match) return String(row[match.key] ?? '').trim();
    }

    return '';
  };

  const parsed: CatalogItem[] = [];

  for (const row of rawRows) {
    const productName = readField(
      row,
      ['أسم المنتج', 'اسم المنتج', 'Product Name'],
      ['كود', 'code']
    );
    const machine = readField(row, ['الماكينة', 'ماكينة', 'Machine']);
    const productCode = readField(row, [
      'كود المنتج الداخلي',
      'كود المنتج',
      'Product Code',
    ]);
    const colorCode = readField(row, [
      'كود اللون الداخلي',
      'كود اللون',
      'Color Code',
    ]);
    const materialCode = readField(row, [
      'كود الخامة الداخلي',
      'كود الخامة',
      'Material Code',
    ]);
    const materialName = readField(
      row,
      ['اسم الخامة', 'أسم الخامة', 'الخامة', 'Material Name', 'Material'],
      ['كود', 'code']
    );
    const colorName = readField(
      row,
      ['اسم اللون', 'أسم اللون', 'اللون', 'Color Name', 'Color'],
      ['كود', 'code']
    );

    if (
      !productName &&
      !machine &&
      !productCode &&
      !colorCode &&
      !materialCode &&
      !materialName &&
      !colorName
    ) {
      continue;
    }

    parsed.push({
      id: generateId('cat'),
      productName,
      machine,
      productCode,
      colorCode,
      materialCode,
      materialName,
      colorName,
    });
  }

  if (parsed.length === 0) {
    throw new Error(
      'لم يتم العثور على أعمدة مطابقة. تأكد من وجود الأعمدة: أسم المنتج، الماكينة، كود المنتج الداخلي، كود اللون الداخلي، كود الخامة الداخلي، اسم الخامة، اسم اللون.'
    );
  }

  return parsed;
}

export function exportRecallCardsExcel(cards: ProductCard[], filename = 'استدعاء_كروت_المنتج_PanGulf.xlsx') {
  const rows = cards.map((card) => {
    const effectiveQcStatus = getEffectiveQcStatus(card);
    const isScrapDispatched =
      card.quarantineDisposition === 'SCRAP_SENT' ||
      Boolean(card.scrapReceivedByProduction);
    const logisticStatus =
      effectiveQcStatus === 'APPROVED'
        ? card.deliveredToCustomer
          ? 'لدى العميل'
          : card.warehouseReceived
            ? 'تم السحب للمخزن'
            : 'بانتظار السحب للمخزن'
        : isScrapDispatched
          ? card.scrapReceivedByProduction
            ? 'تم التسليم للإنتاج للتكسير'
            : 'تم التحويل للتكسير — بانتظار استلام الإنتاج'
          : effectiveQcStatus === 'SORT' ||
              effectiveQcStatus === 'SCRAP' ||
              effectiveQcStatus === 'REJECTED'
            ? card.quarantineReceived
              ? 'تم الاستلام بمنطقة المحجوزات'
              : card.quarantineMoved
                ? 'تم التحويل — بانتظار استلام الجودة'
                : 'بانتظار النقل والاستلام بالمحجوزات'
            : '—';

    return {
      'أمر الانتاج': card.productionOrder,
      'أسم المنتج': card.productName,
      'الماكينة': card.machine,
      'كود المنتج الداخلي': card.productCode,
      'كود اللون الداخلي': card.colorCode,
      'كود الخامة الداخلي': card.materialCode,
      'اسم الخامة': card.materialName,
      'اسم اللون': card.colorName,
      'كمية الانتاج المطلوبة': card.requiredQty,
      'تاريخ الطلب': card.orderDate,
      'تاريخ الانتاج': card.productionDate,
      'الوردية': SHIFT_LABELS[card.shift] || card.shift,
      'رقم التشغيلة': card.batchNo,
      'رقم البالتة': card.palletNumber,
      'العدد بالبالتة': card.palletQty,
      'المشغل': card.operator,
      'حالة البالتة': QC_STATUS_META[effectiveQcStatus].ar,
      'ختم الجودة': card.qcStamp || '',
      'الباركود': card.barcode,
      'الحالة اللوجيستية': logisticStatus,
      'تم السحب للمخازن': card.warehouseReceived ? 'نعم' : 'لا',
      'لدى العميل': card.deliveredToCustomer ? 'نعم' : 'لا',
      'تم النقل للمحجوزات': card.quarantineMoved ? 'نعم' : 'لا',
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'كروت المنتج');
  XLSX.writeFile(workbook, filename);
}

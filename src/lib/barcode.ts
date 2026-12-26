import { ShiftCode } from '../types/system';

/**
 * Generates the exact barcode format shown on Pan Gulf Plastics Product Identification Card:
 * Example: 5-P55555-A-151226
 * Formula: [PalletNumber]-[ProductInternalCode]-[Shift]-[DDMMYY]
 */
export function buildProductBarcode(params: {
  palletNumber: string;
  productCode: string;
  shift: ShiftCode;
  productionDate: string; // YYYY-MM-DD
}): string {
  const pallet = String(params.palletNumber || '').trim().replace(/\s+/g, '');
  const code = String(params.productCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  const shift = params.shift || 'A';

  let ddmmyy = '010126';
  const parts = (params.productionDate || '').split('-');
  if (parts.length === 3) {
    const yy = parts[0].slice(-2);
    const mm = parts[1].padStart(2, '0');
    const dd = parts[2].padStart(2, '0');
    ddmmyy = `${dd}${mm}${yy}`;
  }

  return `${pallet}-${code}-${shift}-${ddmmyy}`;
}

export function normalizeOrderKey(value: string): string {
  return value.trim().toUpperCase();
}

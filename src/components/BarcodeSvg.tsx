import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 68,
  width = 2.1,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        displayValue: true,
        font: 'IBM Plex Mono, monospace',
        fontSize: 16,
        textMargin: 6,
        height,
        width,
        margin: 8,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      // If value contains unsupported glyphs, fallback to sanitized ASCII representation
      const fallback = value.replace(/[^\x20-\x7E]/g, '') || '000000';
      JsBarcode(svgRef.current, fallback, {
        format: 'CODE128',
        displayValue: true,
        font: 'IBM Plex Mono, monospace',
        fontSize: 16,
        height,
        width,
        margin: 8,
        background: '#ffffff',
        lineColor: '#000000',
      });
    }
  }, [value, height, width]);

  return (
    <svg
      ref={svgRef}
      className={`mx-auto block max-w-full ${className}`}
      aria-label={`Barcode ${value}`}
    />
  );
}

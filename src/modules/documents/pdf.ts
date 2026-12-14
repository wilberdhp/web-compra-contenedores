import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

/**
 * Generación de PDF (RN-Q03) — propuesta de cotización.
 * Solo caracteres ASCII/latín: sin emojis ni símbolos fuera de WinAnsi.
 */

export interface QuotationPdfData {
  code: string;
  companyName: string;
  companyTaxId?: string;
  status: string;
  currencyCode: string;
  issueDate: string;
  validUntil: string | null;
  conditions: string | null;
  subtotal: number;
  discountTotal: number;
  extraCharges: number;
  taxTotal: number;
  total: number;
  volumeM3: number;
  weightKg: number;
  items: Array<{
    sku: string; name: string; unit: string; quantity: number;
    unitPrice: number; discountPct: number; taxRatePct: number; lineTotal: number;
  }>;
}

const money = (n: number, currency: string) =>
  new Intl.NumberFormat("es", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);

export async function buildQuotationPdf(d: QuotationPdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.12, 0.13);
  const muted = rgb(0.45, 0.45, 0.5);
  const primary = rgb(0.15, 0.35, 0.6);

  const page = doc.addPage([595, 842]); // A4
  const W = 595;
  const M = 46;

  page.drawRectangle({ x: 0, y: 762, width: W, height: 80, color: rgb(0.96, 0.97, 0.99) });
  page.drawText("ANDINEX — Propuesta comercial", { x: M, y: 806, size: 16, font: bold, color: primary });
  page.drawText(`Cotización ${d.code}  ·  ${d.status}`, { x: M, y: 786, size: 10, font, color: muted });

  let y = 726;
  page.drawText(`Cliente: ${d.companyName}${d.companyTaxId ? `  (${d.companyTaxId})` : ""}`, { x: M, y, size: 11, font: bold, color: ink }); y -= 16;
  page.drawText(`Emisión: ${d.issueDate}${d.validUntil ? `   Válida hasta: ${d.validUntil}` : ""}`, { x: M, y, size: 10, font, color: muted }); y -= 26;

  // Encabezado de tabla
  const cols = [M, M + 78, M + 258, M + 318, M + 388, M + 448];
  page.drawText("SKU", { x: cols[0]!, y, size: 9, font: bold, color: muted });
  page.drawText("Producto", { x: cols[1]!, y, size: 9, font: bold, color: muted });
  page.drawText("Cant.", { x: cols[2]!, y, size: 9, font: bold, color: muted });
  page.drawText("P. unit.", { x: cols[3]!, y, size: 9, font: bold, color: muted });
  page.drawText("IVA", { x: cols[4]!, y, size: 9, font: bold, color: muted });
  page.drawText("Total", { x: cols[5]!, y, size: 9, font: bold, color: muted });
  y -= 6;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: rgb(0.8, 0.82, 0.86) });
  y -= 14;

  const clean = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E]/g, "");
  for (const it of d.items.slice(0, 24)) {
    if (y < 150) break;
    page.drawText(clean(it.sku).slice(0, 14), { x: cols[0]!, y, size: 8.5, font, color: ink });
    page.drawText(clean(it.name).slice(0, 34), { x: cols[1]!, y, size: 8.5, font, color: ink });
    page.drawText(`${it.quantity} × ${clean(it.unit)}`, { x: cols[2]!, y, size: 8.5, font, color: ink });
    page.drawText(money(it.unitPrice, d.currencyCode), { x: cols[3]!, y, size: 8.5, font, color: ink });
    page.drawText(`${it.taxRatePct} %`, { x: cols[4]!, y, size: 8.5, font, color: ink });
    page.drawText(money(it.lineTotal, d.currencyCode), { x: cols[5]!, y, size: 8.5, font: bold, color: ink });
    y -= 14;
  }
  if (d.items.length > 24) {
    page.drawText(`(+ ${d.items.length - 24} líneas más en el sistema)`, { x: M, y, size: 8.5, font, color: muted });
    y -= 14;
  }

  y -= 10;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: rgb(0.8, 0.82, 0.86) });
  y -= 18;
  const totals: Array<[string, string]> = [
    ["Subtotal", money(d.subtotal, d.currencyCode)],
    ...(d.discountTotal > 0 ? ([["Descuentos", `- ${money(d.discountTotal, d.currencyCode)}`]] as Array<[string, string]>) : []),
    ...(d.extraCharges > 0 ? ([["Gastos adicionales", money(d.extraCharges, d.currencyCode)]] as Array<[string, string]>) : []),
    ["IVA", money(d.taxTotal, d.currencyCode)],
  ];
  for (const [label, value] of totals) {
    page.drawText(label, { x: M + 340, y, size: 10, font, color: muted });
    page.drawText(value, { x: cols[5]!, y, size: 10, font, color: ink });
    y -= 14;
  }
  page.drawText("TOTAL", { x: M + 340, y: y - 6, size: 12, font: bold, color: ink });
  page.drawText(money(d.total, d.currencyCode), { x: cols[5]!, y: y - 6, size: 12, font: bold, color: primary });

  y -= 34;
  if (d.conditions) {
    const lines = clean(d.conditions).match(/.{1,92}(\s|$)/g) ?? [];
    for (const line of lines.slice(0, 5)) {
      page.drawText(line.trim(), { x: M, y, size: 8.5, font, color: muted });
      y -= 11;
    }
  }
  y -= 6;
  page.drawText(`Volumen: ${d.volumeM3.toFixed(3)} m³   ·   Peso: ${d.weightKg.toFixed(0)} kg`, { x: M, y, size: 9, font, color: muted });

  page.drawText("Documento generado automaticamente por el sistema Andinex.", { x: M, y: 40, size: 8, font, color: muted });
  return doc.save();
}

import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { gstinChecksumChar } from '@reimbursify/shared';

/**
 * Generates realistic-looking SAMPLE receipts for demos and testing the OCR pipeline.
 * They are clearly fictitious merchants; the GSTINs are checksum-valid but not registered.
 */

export interface SampleReceipt {
  merchant: string;
  address: string[];
  gstinBody: string; // first 13 chars after state code, e.g. "AABCT1234F1"
  stateCode: string;
  invoiceNo: string;
  date: string; // YYYY-MM-DD
  time: string;
  items: { name: string; qty: number; amount: number }[];
  taxRate: number; // total GST %, split CGST/SGST
  payment: string;
  title?: string;
}

export function sampleGstin(r: SampleReceipt): string {
  const first14 = `${r.stateCode}${r.gstinBody}Z`;
  return first14 + gstinChecksumChar(first14);
}

export function receiptText(r: SampleReceipt): string[] {
  const subtotal = r.items.reduce((s, i) => s + i.amount, 0);
  const half = Math.round(subtotal * (r.taxRate / 2)) / 100;
  const total = subtotal + half * 2;
  const [y, m, d] = r.date.split('-');
  const pad = (l: string, rr: string, w = 38) => l + ' '.repeat(Math.max(1, w - l.length - rr.length)) + rr;
  return [
    r.merchant.toUpperCase(),
    ...r.address,
    `GSTIN: ${sampleGstin(r)}`,
    r.title ?? 'TAX INVOICE',
    `Bill No: ${r.invoiceNo}`,
    `Date: ${d}/${m}/${y}   Time: ${r.time}`,
    '-'.repeat(38),
    ...r.items.map((i) => pad(`${i.name} ${i.qty > 1 ? `x${i.qty}` : ''}`.trim(), i.amount.toFixed(2))),
    '-'.repeat(38),
    pad('Sub Total', subtotal.toFixed(2)),
    pad(`CGST @${(r.taxRate / 2).toFixed(1)}%`, half.toFixed(2)),
    pad(`SGST @${(r.taxRate / 2).toFixed(1)}%`, half.toFixed(2)),
    pad('Grand Total', `Rs. ${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`),
    `Paid via ${r.payment}`,
    'Thank you! Visit again.',
  ];
}

export function receiptPdf(r: SampleReceipt): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const lines = receiptText(r);
    const doc = new PDFDocument({ size: [260, 40 + lines.length * 15], margin: 16, info: { Title: `${r.merchant} ${r.invoiceNo}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.font('Courier').fontSize(8.6);
    lines.forEach((l, i) => doc.font(i === 0 ? 'Courier-Bold' : 'Courier').text(l, 16, 20 + i * 15, { lineBreak: false }));
    doc.end();
  });
}

/** PNG "photo" of the receipt (rendered from SVG). Requires fonts available to librsvg. */
export async function receiptPng(r: SampleReceipt): Promise<Buffer> {
  const lines = receiptText(r);
  const lh = 30;
  const w = 720;
  const h = 80 + lines.length * lh;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="100%" height="100%" fill="#fbfaf6"/>
    ${lines.map((l, i) => `<text x="36" y="${60 + i * lh}" font-family="Courier New, Consolas, monospace" font-size="22" ${i === 0 ? 'font-weight="bold"' : ''} fill="#1d1d1b" xml:space="preserve">${esc(l)}</text>`).join('\n')}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export const SAMPLE_RECEIPTS: SampleReceipt[] = [
  {
    merchant: 'Truffles Cafe',
    address: ['22 St Marks Road', 'Bengaluru 560001'],
    stateCode: '29',
    gstinBody: 'AACFT4521K1',
    invoiceNo: 'TC/2026/0881',
    date: '2026-12-05',
    time: '13:42',
    items: [
      { name: 'Classic Burger', qty: 2, amount: 640 },
      { name: 'Cold Coffee', qty: 2, amount: 360 },
    ],
    taxRate: 5,
    payment: 'UPI',
  },
  {
    merchant: 'Hotel Sagar Residency',
    address: ['14 MG Road, Fort', 'Mumbai 400001'],
    stateCode: '27',
    gstinBody: 'AAKCS9081M1',
    invoiceNo: 'HSR-55120',
    date: '2026-12-02',
    time: '11:05',
    items: [
      { name: 'Deluxe Room 2 nights', qty: 1, amount: 9200 },
      { name: 'Breakfast', qty: 2, amount: 900 },
    ],
    taxRate: 12,
    payment: 'Card XXXX 4421',
  },
  {
    merchant: 'Bharat Fuel Station',
    address: ['NH 48, Sector 32', 'Gurugram 122001'],
    stateCode: '06',
    gstinBody: 'AADFB3312Q1',
    invoiceNo: 'BF0099812',
    date: '2026-12-06',
    time: '18:20',
    items: [{ name: 'Petrol 28.5 L', qty: 1, amount: 2950 }],
    taxRate: 0,
    payment: 'UPI',
    title: 'BILL OF SUPPLY',
  },
  {
    merchant: 'Airfiber Broadband Services',
    address: ['3rd Floor, Cyber Towers', 'Hyderabad 500081'],
    stateCode: '36',
    gstinBody: 'AAGCA7712L1',
    invoiceNo: 'INV-BB-778201',
    date: '2026-12-01',
    time: '09:00',
    items: [{ name: 'Broadband 150 Mbps Monthly', qty: 1, amount: 999 }],
    taxRate: 18,
    payment: 'Net Banking',
  },
];

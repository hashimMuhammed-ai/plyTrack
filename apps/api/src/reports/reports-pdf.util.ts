import {
  CategoryWiseReportResponse,
  DailyReportResponse,
  MonthlyReportResponse,
} from '@plywood/shared-types';
import PDFDocument from 'pdfkit';

const KOLKATA_TIME_ZONE = 'Asia/Kolkata';

function formatInr(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return amount < 0 ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

function formatGeneratedTimestamp(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KOLKATA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')} IST`;
}

function renderPdfBuffer(
  draw: (doc: PDFKit.PDFDocument) => void
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    draw(doc);
    doc.end();
  });
}

function ensureSpace(doc: PDFKit.PDFDocument, neededHeight = 24): void {
  if (doc.y + neededHeight > doc.page.height - doc.page.margins.bottom) {
    doc.addPage();
  }
}

function drawHeader(
  doc: PDFKit.PDFDocument,
  companyName: string,
  title: string,
  periodLabel: string
): void {
  doc.font('Helvetica-Bold').fontSize(18).text(companyName, { align: 'left' });
  doc.font('Helvetica-Bold').fontSize(13).text(title);
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#444444')
    .text(`${periodLabel}   |   Generated: ${formatGeneratedTimestamp()}`)
    .fillColor('#000000');
  doc.moveDown(0.5);
  doc
    .moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .strokeColor('#cccccc')
    .stroke()
    .strokeColor('#000000');
  doc.moveDown(0.8);
}

function drawSummarySection(
  doc: PDFKit.PDFDocument,
  summary: {
    totalSales: number;
    totalExpenses: number;
    profit: number;
    pendingToReceive: number;
    pendingToPay: number;
  }
): void {
  doc.font('Helvetica-Bold').fontSize(12).text('P&L Summary');
  doc.moveDown(0.3);

  const rows: Array<[string, string]> = [
    ['Total Sales', formatInr(summary.totalSales)],
    ['Total Expenses', formatInr(summary.totalExpenses)],
    ['Net Profit', formatInr(summary.profit)],
    ['Pending to Receive', formatInr(summary.pendingToReceive)],
    ['Pending to Pay', formatInr(summary.pendingToPay)],
  ];

  for (const [label, value] of rows) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).text(label, 40, y, { width: 250 });
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(value, 300, y, { width: 255, align: 'right' });
    doc.moveDown(0.2);
  }

  doc.moveDown(0.8);
}

function drawCategoryBreakdown(
  doc: PDFKit.PDFDocument,
  categoryWise: CategoryWiseReportResponse
): void {
  ensureSpace(doc, 60);
  doc.font('Helvetica-Bold').fontSize(12).text('Category-wise Expenses');
  doc.moveDown(0.3);

  if (categoryWise.categories.length === 0) {
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#666666')
      .text('No expenses recorded for this period.')
      .fillColor('#000000');
    doc.moveDown(0.8);
    return;
  }

  const headerY = doc.y;
  doc.font('Helvetica-Bold').fontSize(9);
  doc.text('Category', 40, headerY, { width: 260 });
  doc.text('Amount', 310, headerY, { width: 145, align: 'right' });
  doc.text('Share', 465, headerY, { width: 90, align: 'right' });
  doc.moveDown(0.3);

  for (const item of categoryWise.categories) {
    ensureSpace(doc, 18);
    const y = doc.y;
    doc.font('Helvetica').fontSize(9);
    doc.text(item.categoryName, 40, y, { width: 260 });
    doc.text(formatInr(item.total), 310, y, { width: 145, align: 'right' });
    doc.text(`${item.percentage.toFixed(2)}%`, 465, y, {
      width: 90,
      align: 'right',
    });
    doc.moveDown(0.2);
  }

  ensureSpace(doc, 22);
  const totalY = doc.y + 2;
  doc.font('Helvetica-Bold').fontSize(9);
  doc.text('Total Expenses', 40, totalY, { width: 260 });
  doc.text(formatInr(categoryWise.totalExpenses), 310, totalY, {
    width: 145,
    align: 'right',
  });
  doc.text('100.00%', 465, totalY, { width: 90, align: 'right' });
  doc.moveDown(1);
}

/** Generates a PDF buffer for a daily P&L report with category-wise expense breakdown. */
export function buildDailyPnlPdf(
  daily: DailyReportResponse,
  categoryWise: CategoryWiseReportResponse,
  companyName = 'PlyTrack'
): Promise<Buffer> {
  return renderPdfBuffer((doc) => {
    drawHeader(
      doc,
      companyName,
      'Daily Profit & Loss Report',
      `Date: ${daily.date}`
    );
    drawSummarySection(doc, daily);
    drawCategoryBreakdown(doc, categoryWise);

    ensureSpace(doc, 50);
    doc.font('Helvetica-Bold').fontSize(12).text('Transactions');
    doc.moveDown(0.3);

    if (daily.transactions.length === 0) {
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#666666')
        .text('No transactions recorded for this date.')
        .fillColor('#000000');
      return;
    }

    const headerY = doc.y;
    doc.font('Helvetica-Bold').fontSize(9);
    doc.text('Type', 40, headerY, { width: 100 });
    doc.text('Description', 145, headerY, { width: 220 });
    doc.text('Amount', 370, headerY, { width: 90, align: 'right' });
    doc.text('Paid', 465, headerY, { width: 90, align: 'right' });
    doc.moveDown(0.3);

    for (const tx of daily.transactions) {
      ensureSpace(doc, 20);
      const y = doc.y;
      const desc = tx.itemName || tx.rawText || '-';
      doc.font('Helvetica').fontSize(9);
      doc.text(tx.type, 40, y, { width: 100 });
      doc.text(desc.slice(0, 50), 145, y, { width: 220 });
      doc.text(formatInr(tx.amount), 370, y, { width: 90, align: 'right' });
      doc.text(formatInr(tx.amountPaid), 465, y, { width: 90, align: 'right' });
      doc.moveDown(0.25);
    }
  });
}

/** Generates a PDF buffer for a monthly P&L report with category-wise expense breakdown. */
export function buildMonthlyPnlPdf(
  monthly: MonthlyReportResponse,
  categoryWise: CategoryWiseReportResponse,
  companyName = 'PlyTrack'
): Promise<Buffer> {
  return renderPdfBuffer((doc) => {
    drawHeader(
      doc,
      companyName,
      'Monthly Profit & Loss Report',
      `Month: ${monthly.month}`
    );
    drawSummarySection(doc, monthly);
    drawCategoryBreakdown(doc, categoryWise);

    ensureSpace(doc, 50);
    doc.font('Helvetica-Bold').fontSize(12).text('Day-by-Day Breakdown');
    doc.moveDown(0.3);

    const headerY = doc.y;
    doc.font('Helvetica-Bold').fontSize(9);
    doc.text('Date', 40, headerY, { width: 120 });
    doc.text('Sales', 170, headerY, { width: 125, align: 'right' });
    doc.text('Expenses', 300, headerY, { width: 125, align: 'right' });
    doc.text('Profit', 430, headerY, { width: 125, align: 'right' });
    doc.moveDown(0.3);

    for (const day of monthly.dailyBreakdown) {
      ensureSpace(doc, 18);
      const y = doc.y;
      doc.font('Helvetica').fontSize(9);
      doc.text(day.date, 40, y, { width: 120 });
      doc.text(formatInr(day.totalSales), 170, y, {
        width: 125,
        align: 'right',
      });
      doc.text(formatInr(day.totalExpenses), 300, y, {
        width: 125,
        align: 'right',
      });
      doc.text(formatInr(day.profit), 430, y, {
        width: 125,
        align: 'right',
      });
      doc.moveDown(0.2);
    }
  });
}

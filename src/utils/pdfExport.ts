import React from 'react';
import { createRoot } from 'react-dom/client';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import type { DocumentType, DocumentPayload } from '../types/documents';
import type { CompanyProfile } from '../types/company';
import type { QuotationData } from '../types/quotation';
import type { TaxInvoiceData } from '../types/invoice';
import type { AmcData } from '../types/amc';
import { QuotationDocument } from '../components/documents/QuotationDocument';
import { TaxInvoiceDocument } from '../components/documents/TaxInvoiceDocument';
import { AmcDocument } from '../components/documents/AmcDocument';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
// 210mm at 96 DPI ≈ 793.7px; using 794px matches .a4-page-screen closely
const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1122;
const SAFE_PAGE_CONTENT_PX = 1086; // Leaves ~36px bottom buffer for page number footer

export function buildExportFilename(
  docType: DocumentType,
  documentNumber: string,
  extension: 'pdf' | 'xlsx' | 'docx' | 'pptx'
): string {
  const typeTag =
    docType === 'quotation' ? 'QUOTATION' : docType === 'invoice' ? 'INVOICE' : 'AMC';

  const raw = (documentNumber || '001').trim();
  // Remove redundant CC / type tokens and normalize separators to hyphens
  const cleaned = raw
    .replace(/^CC[-\s/]*/i, '')
    .replace(/^(QUOTATION|INVOICE|AMC)[-\s/]*/i, '')
    .replace(/\/CC\//gi, '-')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const suffix = cleaned || '001';
  return `CC-${typeTag}-${suffix}.${extension}`;
}

async function waitForAssets(container: HTMLElement): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map(
      img =>
        new Promise<void>(resolve => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 3000);
        })
    )
  );
}

/**
 * Push blocks (.avoid-break, tr) down if they cross an A4 vertical page slice boundary
 * so neither table rows nor signature blocks are clipped mid-line.
 */
function insertSmartPageBreaks(pageEl: HTMLElement): number[] {
  const pageRect = pageEl.getBoundingClientRect();
  const totalHeight = pageEl.scrollHeight;
  if (totalHeight <= A4_HEIGHT_PX) {
    return [0];
  }

  const candidates = Array.from(
    pageEl.querySelectorAll<HTMLElement>('tr, .avoid-break')
  );

  let currentLimit = SAFE_PAGE_CONTENT_PX;
  const breakOffsets: number[] = [0];

  for (const el of candidates) {
    // Skip nested tr inside an avoid-break container that is already shifted
    const rect = el.getBoundingClientRect();
    const relTop = rect.top - pageRect.top;
    const relBottom = rect.bottom - pageRect.top;

    if (relTop < currentLimit && relBottom > currentLimit) {
      const elHeight = rect.height;
      // Only push if element itself can fit within a single page
      if (elHeight < SAFE_PAGE_CONTENT_PX - 40) {
        const pushPx = currentLimit - relTop + 16;
        if (el.tagName === 'TR') {
          // For table rows, wrap cells' padding or adjust margin via inline style on parent block if possible,
          // or record exact slice boundary right BEFORE this row!
          breakOffsets.push(Math.floor(relTop));
          currentLimit = Math.floor(relTop) + SAFE_PAGE_CONTENT_PX;
        } else {
          const prevMarginTop = parseFloat(window.getComputedStyle(el).marginTop) || 0;
          el.style.marginTop = `${prevMarginTop + pushPx}px`;
          breakOffsets.push(currentLimit);
          currentLimit += SAFE_PAGE_CONTENT_PX;
        }
      }
    } else if (relTop >= currentLimit) {
      breakOffsets.push(currentLimit);
      currentLimit += SAFE_PAGE_CONTENT_PX;
    }
  }

  // Ensure remaining tail pages are included
  const finalHeight = pageEl.scrollHeight;
  while (breakOffsets[breakOffsets.length - 1] + SAFE_PAGE_CONTENT_PX < finalHeight) {
    breakOffsets.push(breakOffsets[breakOffsets.length - 1] + SAFE_PAGE_CONTENT_PX);
  }

  return breakOffsets;
}

export interface ExportPdfOptions {
  documentType: DocumentType;
  data: DocumentPayload;
  company: CompanyProfile;
  documentNumber?: string;
}

export async function exportReactElementToPdf(
  element: React.ReactElement,
  filename: string,
  footerRefLabel?: string
): Promise<string> {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = `${A4_WIDTH_PX}px`;
  host.style.backgroundColor = '#ffffff';
  host.style.zIndex = '-1';
  document.body.appendChild(host);

  const root = createRoot(host);

  try {
    await new Promise<void>(resolve => {
      root.render(element);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });

    await waitForAssets(host);

    const pageNodes = Array.from(host.querySelectorAll<HTMLElement>('.a4-page'));
    if (pageNodes.length === 0) {
      throw new Error('No printable .a4-page elements found to export.');
    }

    pageNodes.forEach(node => {
      node.style.width = `${A4_WIDTH_PX}px`;
      node.style.minHeight = 'auto';
      node.style.boxShadow = 'none';
      node.style.margin = '0';
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const scale = 2.2;
    const capturedSlices: Array<{ imgData: string; widthMm: number; heightMm: number }> = [];

    for (const pageNode of pageNodes) {
      const sliceStarts = insertSmartPageBreaks(pageNode);
      const canvas = await html2canvas(pageNode, {
        scale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        width: A4_WIDTH_PX,
        windowWidth: A4_WIDTH_PX,
      });

      const pxPerMm = canvas.width / A4_WIDTH_MM;

      for (let i = 0; i < sliceStarts.length; i++) {
        const startCssPx = sliceStarts[i];
        const endCssPx =
          i + 1 < sliceStarts.length
            ? sliceStarts[i + 1]
            : Math.min(startCssPx + A4_HEIGHT_PX, pageNode.scrollHeight);

        const srcY = Math.round(startCssPx * scale);
        const srcHeight = Math.min(
          Math.round((endCssPx - startCssPx) * scale),
          canvas.height - srcY
        );

        if (srcHeight <= 10) continue;

        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = srcHeight;
        const ctx = sliceCanvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          srcY,
          canvas.width,
          srcHeight,
          0,
          0,
          canvas.width,
          srcHeight
        );

        const sliceImg = sliceCanvas.toDataURL('image/png');
        const sliceHeightMm = srcHeight / pxPerMm;

        capturedSlices.push({
          imgData: sliceImg,
          widthMm: A4_WIDTH_MM,
          heightMm: Math.min(sliceHeightMm, A4_HEIGHT_MM - 8),
        });
      }
    }

    const totalPages = capturedSlices.length;

    capturedSlices.forEach((slice, index) => {
      if (index > 0) {
        pdf.addPage();
      }
      pdf.addImage(slice.imgData, 'PNG', 0, 0, slice.widthMm, slice.heightMm, undefined, 'FAST');

      if (totalPages > 1) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(100, 116, 139);
        if (footerRefLabel) {
          pdf.text(footerRefLabel, 10, 292);
        }
        pdf.text(`Page ${index + 1} of ${totalPages}`, A4_WIDTH_MM - 10, 292, { align: 'right' });
      }
    });

    pdf.save(filename);
    return filename;
  } finally {
    root.unmount();
    document.body.removeChild(host);
  }
}

export async function exportDocumentToPdf({
  documentType,
  data,
  company,
  documentNumber,
}: ExportPdfOptions): Promise<string> {
  const resolvedDocNum =
    documentNumber ||
    (documentType === 'quotation'
      ? (data as QuotationData).quotationNumber
      : documentType === 'invoice'
      ? (data as TaxInvoiceData).invoiceNumber
      : (data as AmcData).amcNumber);

  let element: React.ReactElement;
  if (documentType === 'quotation') {
    element = React.createElement(QuotationDocument, {
      data: data as QuotationData,
      company,
    });
  } else if (documentType === 'invoice') {
    element = React.createElement(TaxInvoiceDocument, {
      data: data as TaxInvoiceData,
      company,
    });
  } else {
    element = React.createElement(AmcDocument, {
      data: data as AmcData,
      company,
    });
  }

  const filename = buildExportFilename(documentType, resolvedDocNum || '001', 'pdf');
  const footerLabel = resolvedDocNum ? `${company.name || 'CRAFT COMFORT'} | Ref: ${resolvedDocNum}` : undefined;
  return exportReactElementToPdf(element, filename, footerLabel);
}

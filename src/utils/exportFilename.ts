import type { DocumentType } from '../types/documents';

/**
 * Generates clean, standardized download filenames (e.g. CC-QUOTATION-26-27-001.pdf).
 */
export function buildExportFilename(
  docType: DocumentType,
  documentNumber: string,
  extension: 'pdf' | 'xlsx'
): string {
  const typeTag =
    docType === 'quotation' ? 'QUOTATION' : docType === 'invoice' ? 'INVOICE' : 'AMC';

  const raw = (documentNumber || '001').trim();
  const cleaned = raw
    .replace(/^CC[-\s/]*/i, '')
    .replace(/^(QUOTATION|INVOICE|AMC)[-\s/]*/i, '')
    .replace(/\/CC\//gi, '-')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const suffix = cleaned || '001';
  return `CC-${typeTag}-${suffix}.${extension}`;
}

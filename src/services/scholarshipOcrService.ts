import { getDocument, GlobalWorkerOptions, type PDFDocumentLoadingTask, type PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_PDF_PAGES = 20;
const MIN_EMBEDDED_TEXT_LENGTH = 80;

export interface ScholarshipPdfText {
  text: string;
  method: 'embedded-text' | 'ocr';
  pageCount: number;
}

export const scholarshipOcrService = {
  async extractText(
    file: File,
    onProgress?: (progress: number) => void
  ): Promise<ScholarshipPdfText> {
    let loadingTask: PDFDocumentLoadingTask | undefined;
    let pdf: PDFDocumentProxy | undefined;
    let worker: Awaited<ReturnType<typeof createWorker>> | undefined;

    try {
      const pdfData = await file.arrayBuffer();
      loadingTask = getDocument({ data: pdfData });
      pdf = await loadingTask.promise;

      if (pdf.numPages > MAX_PDF_PAGES) {
        throw new Error(`รองรับ PDF ไม่เกิน ${MAX_PDF_PAGES} หน้า`);
      }

      const embeddedPages: string[] = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const pageText = content.items
          .map(item => 'str' in item && typeof item.str === 'string' ? item.str : '')
          .filter(Boolean)
          .join(' ');
        embeddedPages.push(pageText);
      }

      const pagesToOcr = embeddedPages
        .map((text, index) => ({ text, pageNumber: index + 1 }))
        .filter(page => page.text.replace(/\s/g, '').length < MIN_EMBEDDED_TEXT_LENGTH);

      if (pagesToOcr.length === 0) {
        return {
          text: embeddedPages.join('\n\n').trim(),
          method: 'embedded-text',
          pageCount: pdf.numPages
        };
      }

      let currentOcrPage = 0;
      worker = await createWorker('tha+eng', undefined, {
        logger: message => {
          if (Number.isFinite(message.progress)) {
            onProgress?.((currentOcrPage + message.progress) / pagesToOcr.length);
          }
        }
      });

      for (const [ocrIndex, pageToOcr] of pagesToOcr.entries()) {
        currentOcrPage = ocrIndex;
        const page = await pdf.getPage(pageToOcr.pageNumber);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        try {
          const context = canvas.getContext('2d');
          if (!context) throw new Error('ไม่สามารถเตรียมพื้นที่ OCR ได้');

          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas);
          embeddedPages[pageToOcr.pageNumber - 1] = result.data.text.trim();
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }

      return {
        text: embeddedPages.filter(Boolean).join('\n\n').trim(),
        method: 'ocr',
        pageCount: pdf.numPages
      };
    } finally {
      await worker?.terminate();
      await loadingTask?.destroy();
    }
  }
};

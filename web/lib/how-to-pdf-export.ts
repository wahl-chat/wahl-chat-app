import type { Locale } from '@/i18n/locales';
import type { HowToContent } from '@/lib/how-to-content';

/**
 * The languages the PDF can print. jsPDF's built-in Helvetica covers Latin-1
 * only: Polish and Turkish letters, Cyrillic and Arabic would come out as
 * garbage, and Arabic would need its letters joined besides.
 */
const PDF_LOCALES: ReadonlySet<Locale> = new Set(['de', 'de-simple', 'en']);

export function canExportHowToPdf(locale: Locale): boolean {
  return PDF_LOCALES.has(locale);
}

// Type declaration for jsPDF
type JsPDFConstructor = new (options?: {
  orientation?: 'portrait' | 'landscape';
  unit?: string;
  format?: string;
}) => {
  internal: {
    pageSize: {
      getWidth: () => number;
      getHeight: () => number;
    };
  };
  setFontSize: (size: number) => void;
  setFont: (font: string, style: string) => void;
  splitTextToSize: (text: string, maxWidth: number) => string[];
  text: (text: string, x: number, y: number) => void;
  getTextWidth: (text: string) => number;
  line: (x1: number, y1: number, x2: number, y2: number) => void;
  addPage: () => void;
  save: (filename: string) => void;
};

/**
 * Exports the how-to content to a PDF file, in the language of the content
 * passed in.
 */
export async function exportHowToPDF(data: HowToContent): Promise<void> {
  // Dynamic import to avoid SSR issues
  const jsPDFModule = (await import('jspdf')) as {
    default: JsPDFConstructor;
  };
  const jsPDF = jsPDFModule.default;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const maxWidth = pageWidth - 2 * margin;
  let yPosition = margin;

  // Helper function to add text with word wrapping
  const addText = (
    text: string,
    fontSize: number,
    isBold = false,
    isUnderline = false,
  ) => {
    if (yPosition > pageHeight - margin) {
      doc.addPage();
      yPosition = margin;
    }

    doc.setFontSize(fontSize);
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');

    const lines = doc.splitTextToSize(text, maxWidth);
    for (const line of lines) {
      if (yPosition > pageHeight - margin) {
        doc.addPage();
        yPosition = margin;
      }
      doc.text(line, margin, yPosition);
      if (isUnderline) {
        const textWidth = doc.getTextWidth(line);
        doc.line(margin, yPosition + 0.5, margin + textWidth, yPosition + 0.5);
      }
      yPosition += fontSize * 0.5;
    }
    yPosition += 3;
  };

  // Title
  addText(data.labels.pdfTitle, 18, true, true);
  yPosition += 5;

  // Parliament feed, then the general chat
  for (const section of [data.feedIntro, data.chatIntro]) {
    addText(section.title, 14, true);
    section.paragraphs.forEach((paragraph) => addText(paragraph, 11));
    section.list.forEach((item) => addText(`• ${item}`, 11));
    yPosition += 5;
  }

  addText(data.introText.title, 14, true);

  // Introduction
  addText(data.introText.main, 11);
  addText(data.introText.sources, 11);
  yPosition += 3;

  // Process steps
  addText(data.labels.processHeading, 12, true);
  data.processSteps.forEach((step, index) => {
    addText(`${index + 1}. ${step}`, 11);
  });
  yPosition += 5;

  // Accordion content
  data.accordionContent.forEach((section) => {
    addText(section.title, 14, true);

    const { content } = section;

    if (content.intro) {
      addText(content.intro, 11);
      if (content.list || content.orderedList || content.sections) {
        yPosition += 2;
      }
    }

    if (content.paragraphs) {
      content.paragraphs.forEach((para) => {
        addText(para, 11);
        yPosition += 2;
      });
    }

    if (content.list) {
      content.list.forEach((item) => {
        addText(`• ${item}`, 11);
      });
      yPosition += 2;
    }

    if (content.orderedList) {
      content.orderedList.forEach((item, index) => {
        addText(`${index + 1}. ${item}`, 11);
        yPosition += 2;
      });
    }

    if (content.sections) {
      content.sections.forEach((subsection) => {
        if (subsection.subtitle) {
          addText(subsection.subtitle, 11, true);
        }
        if (subsection.list) {
          subsection.list.forEach((item) => {
            addText(`• ${item}`, 10);
          });
          yPosition += 2;
        }
      });
    }

    if (content.origin) {
      addText(data.labels.originHeading, 11, true);
      addText(content.origin, 11);
      yPosition += 2;
    }

    if (content.outro) {
      addText(content.outro, 11);
    }

    yPosition += 5;
  });

  // Save the PDF
  doc.save(data.labels.pdfFileName);
}

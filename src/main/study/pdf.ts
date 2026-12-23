import { extractText, getDocumentProxy } from 'unpdf';

const MAX_PAGES = 600;

/** The text of each page. Scripts and forms inside the PDF are never run. */
export async function extractPages(data: Uint8Array): Promise<string[]> {
  const pdf = await getDocumentProxy(data);
  try {
    if (pdf.numPages > MAX_PAGES) throw new Error(`Link reads PDFs of up to ${MAX_PAGES} pages.`);
    const { text } = await extractText(pdf, { mergePages: false });
    return text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

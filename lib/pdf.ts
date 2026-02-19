import pdfParse from 'pdf-parse';

export async function tryExtractPdfText(buffer: Buffer): Promise<string> {
  try {
    const parsed = await pdfParse(buffer);
    return parsed.text?.trim() || '';
  } catch {
    return '';
  }
}

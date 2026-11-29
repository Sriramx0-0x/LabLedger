import "server-only";
/**
 * Google Document AI reader (Form Parser processor).
 *
 * Setup (once):
 *  1. Google Cloud project → enable "Cloud Document AI API"
 *  2. Document AI → Create processor → "Form Parser" (location: us or eu)
 *  3. Service account with role "Document AI API User" → JSON key
 *  4. .env:  DOCAI_PROJECT_ID, DOCAI_LOCATION (us|eu), DOCAI_PROCESSOR_ID,
 *            GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/key.json
 */
import { DocumentProcessorServiceClient } from "@google-cloud/documentai";
import { type DocAIDocument, parseRecordIndex, parseTestSheet } from "./layout";
import type { Reading, SheetKind } from "./types";

export const documentAiConfigured = Boolean(process.env.DOCAI_PROJECT_ID && process.env.DOCAI_PROCESSOR_ID);

let client: DocumentProcessorServiceClient | null = null;

export async function readWithDocumentAi(image: Buffer, mimeType: string, kind: SheetKind, maxMark: number): Promise<Reading> {
  const location = process.env.DOCAI_LOCATION ?? "us";
  client ??= new DocumentProcessorServiceClient({ apiEndpoint: `${location}-documentai.googleapis.com` });
  const name = client.processorPath(process.env.DOCAI_PROJECT_ID as string, location, process.env.DOCAI_PROCESSOR_ID as string);
  const [result] = await client.processDocument({ name, rawDocument: { content: image, mimeType } });
  const doc = (result.document ?? {}) as DocAIDocument;
  const parsed = kind === "RECORD" ? parseRecordIndex(doc, maxMark) : parseTestSheet(doc, maxMark);
  return { ...parsed, reader: "documentai" };
}

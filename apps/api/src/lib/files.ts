import multer from 'multer';
import { env } from '../config/env.js';
import { badRequest } from './http.js';

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 10 },
});

export interface SniffedType {
  mime: string;
  ext: string;
  kind: 'image' | 'pdf';
}

/**
 * Detect the real file type from magic bytes. The client-supplied MIME type and extension are
 * never trusted: a renamed executable must not become a "receipt".
 */
export function sniffFileType(buf: Buffer): SniffedType | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: '.jpg', kind: 'image' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: '.png', kind: 'image' };
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: '.webp', kind: 'image' };
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: '.pdf', kind: 'pdf' };
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('latin1');
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return { mime: 'image/heic', ext: '.heic', kind: 'image' };
    if (brand === 'avif') return null;
  }
  return null;
}

export function assertAllowedFile(file: Express.Multer.File): SniffedType {
  const t = sniffFileType(file.buffer);
  if (!t) throw badRequest(`“${file.originalname}” is not a supported file. Use JPG, PNG, WEBP, HEIC or PDF.`);
  return t;
}

/**
 * Malware scanning hook. No scanner is bundled; deployments can plug ClamAV or a cloud scanner here.
 * We report NOT_SCANNED honestly instead of claiming files are clean.
 */
export async function scanForMalware(_buf: Buffer): Promise<'CLEAN' | 'INFECTED' | 'NOT_SCANNED'> {
  return 'NOT_SCANNED';
}

export function safeFilename(name: string): string {
  return name.replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'file';
}

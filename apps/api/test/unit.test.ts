import { describe, expect, it } from 'vitest';
import { sniffFileType } from '../src/lib/files.js';
import { decrypt, encrypt, sha256 } from '../src/lib/crypto.js';
import { toCsv } from '../src/services/documents.js';

describe('file type sniffing', () => {
  const pad = (b: number[]) => Buffer.concat([Buffer.from(b), Buffer.alloc(16)]);

  it('recognises real receipt formats by magic bytes', () => {
    expect(sniffFileType(pad([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe('image/jpeg');
    expect(sniffFileType(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime).toBe('image/png');
    expect(sniffFileType(Buffer.concat([Buffer.from('%PDF-1.7'), Buffer.alloc(8)]))?.mime).toBe('application/pdf');
    expect(sniffFileType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(4)]))?.mime).toBe('image/webp');
    expect(sniffFileType(Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic'), Buffer.alloc(4)]))?.mime).toBe('image/heic');
  });

  it('rejects files whose content does not match an allowed type', () => {
    expect(sniffFileType(pad([0x4d, 0x5a, 0x90, 0x00]))).toBeNull(); // Windows executable
    expect(sniffFileType(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffFileType(Buffer.from('tiny'))).toBeNull();
  });
});

describe('bank account encryption', () => {
  it('round-trips and never stores plaintext', () => {
    const cipher = encrypt('50100123456789');
    expect(cipher).not.toContain('50100123456789');
    expect(decrypt(cipher)).toBe('50100123456789');
  });

  it('uses a fresh IV each time', () => {
    expect(encrypt('123456789')).not.toBe(encrypt('123456789'));
  });

  it('detects tampering', () => {
    const [iv, tag, enc] = encrypt('123456789').split('.');
    const flipped = Buffer.from(enc, 'base64url');
    flipped[0] ^= 0xff;
    expect(() => decrypt([iv, tag, flipped.toString('base64url')].join('.'))).toThrow();
  });

  it('hashes tokens deterministically', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('CSV export', () => {
  const table = (v: unknown) => ({ sheet: 's', columns: [{ header: 'Value', key: 'v' }, { header: 'Amount', key: 'a', money: true }], rows: [{ v, a: 125050 }] });

  it('neutralises spreadsheet formula injection', () => {
    const csv = toCsv(table('=HYPERLINK("http://evil","x")'));
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(toCsv(table('+91 98200 34567'))).toContain("'+91 98200 34567");
  });

  it('formats minor units as rupees and quotes commas', () => {
    const csv = toCsv(table('Lunch, team'));
    expect(csv).toContain('"Lunch, team",1250.50');
    expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM so Excel reads UTF-8 (₹)
  });
});

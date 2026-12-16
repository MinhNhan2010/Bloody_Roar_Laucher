import { parseDiscImage } from '../../shared/discParserCore.js';

export interface VerifiedDiscInfo {
  verified: boolean;
  kind: string;
  fileName: string;
  fileSize: number;
  gameId?: string;
  gameTitle?: string;
  platform?: string;
  region?: string;
  serial?: string;
  bootFile?: string;
  volumeId?: string;
  internalTitle?: string;
  sectorFormat?: string;
  fingerprint?: string;
  sha1?: string;
  browserPlayable?: boolean;
  trackCount?: number;
  referencedBin?: string | null;
  message?: string;
}

async function browserSha1Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-1', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function scanBrowserDiscFile(file: File): Promise<VerifiedDiscInfo> {
  const readSlice = async (offset: number, length: number): Promise<Uint8Array> => {
    if (offset >= file.size || length <= 0) return new Uint8Array(0);
    const end = Math.min(file.size, offset + length);
    const buffer = await file.slice(offset, end).arrayBuffer();
    return new Uint8Array(buffer);
  };

  return parseDiscImage({
    fileName: file.name,
    fileSize: file.size,
    readSlice,
    sha1Hex: browserSha1Hex,
  }) as Promise<VerifiedDiscInfo>;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

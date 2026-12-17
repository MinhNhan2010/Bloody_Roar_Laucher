import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseDiscImage } from '../shared/discParserCore.js';

const SUPPORTED_EXTS = new Set(['.bin', '.cue', '.iso', '.gcm', '.xiso', '.xbe', '.zip']);

async function nodeSha1Hex(bytes) {
  return crypto.createHash('sha1').update(bytes).digest('hex');
}

export async function scanSingleDiscFile(filePath) {
  const stat = await fsp.stat(filePath);
  const handle = await fsp.open(filePath, 'r');
  try {
    const readSlice = async (offset, length) => {
      if (offset >= stat.size || length <= 0) return new Uint8Array(0);
      const size = Math.min(length, stat.size - offset);
      const buf = Buffer.allocUnsafe(size);
      const { bytesRead } = await handle.read(buf, 0, size, offset);
      return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead);
    };

    const parsed = await parseDiscImage({
      fileName: path.basename(filePath),
      fileSize: stat.size,
      readSlice,
      sha1Hex: nodeSha1Hex,
    });
    return {
      ...parsed,
      fullPath: path.resolve(filePath),
    };
  } finally {
    await handle.close();
  }
}

export async function scanDiscDirectory(rootDir, maxDepth = 4) {
  const absDir = path.resolve(rootDir);
  if (!fs.existsSync(absDir)) {
    return { directory: absDir, discs: [], errors: ['Thư mục không tồn tại'] };
  }

  const discs = [];
  const errors = [];

  async function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (err) {
      errors.push(`${dir}: ${err.message}`);
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!SUPPORTED_EXTS.has(ext)) continue;
        try {
          const info = await scanSingleDiscFile(fullPath);
          if (info.verified) {
            discs.push(info);
          }
        } catch (err) {
          errors.push(`${fullPath}: ${err.message}`);
        }
      }
    }
  }

  await walk(absDir, 0);
  return { directory: absDir, discs, errors };
}

if (
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('discScanner') &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  (async () => {
    const targetDir = process.argv[2] || './games';
    const result = await scanDiscDirectory(targetDir);
    console.log(JSON.stringify(result, null, 2));
  })();
}

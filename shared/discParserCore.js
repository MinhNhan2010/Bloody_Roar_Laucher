import {
  getGameById,
  lookupDiscBySerial,
  lookupXboxBySha1,
} from './bloodyRoarCatalog.js';

const textDecoder = new TextDecoder('utf-8');

function readAscii(bytes, offset, length) {
  const slice = bytes.subarray(offset, offset + length);
  return textDecoder.decode(slice).replace(/\0.*$/s, '');
}

function readU32LE(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readU32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readU16LE(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

async function readIsoSectors(readSlice, startLba, byteLength, layout) {
  const { stride, dataOffset } = layout;
  const sectorPayload = 2048;
  const totalSectors = Math.ceil(byteLength / sectorPayload);
  const out = new Uint8Array(byteLength);
  let written = 0;

  for (let i = 0; i < totalSectors; i += 1) {
    const sectorOffset = (startLba + i) * stride + dataOffset;
    const chunk = await readSlice(sectorOffset, sectorPayload);
    if (!chunk || chunk.length === 0) break;
    const toCopy = Math.min(chunk.length, byteLength - written);
    out.set(chunk.subarray(0, toCopy), written);
    written += toCopy;
    if (written >= byteLength) break;
  }
  return out.subarray(0, written);
}

function parseIsoDirectoryEntries(dirBytes) {
  const entries = [];
  let offset = 0;
  while (offset < dirBytes.length) {
    const recLen = dirBytes[offset];
    if (recLen === 0) {
      // ISO9660 skips padding to next 2048-byte sector boundary
      const nextSector = (Math.floor(offset / 2048) + 1) * 2048;
      if (nextSector >= dirBytes.length || nextSector <= offset) break;
      offset = nextSector;
      continue;
    }
    if (offset + recLen > dirBytes.length) break;
    const lba = readU32LE(dirBytes, offset + 2);
    const size = readU32LE(dirBytes, offset + 10);
    const flags = dirBytes[offset + 25];
    const nameLen = dirBytes[offset + 32];
    if (offset + 33 + nameLen <= dirBytes.length && nameLen > 0) {
      const rawName = textDecoder.decode(dirBytes.subarray(offset + 33, offset + 33 + nameLen));
      const cleanName = rawName.split(';')[0].trim().toUpperCase();
      if (cleanName && cleanName !== '\u0000' && cleanName !== '\u0001') {
        entries.push({
          name: cleanName,
          lba,
          size,
          isDir: (flags & 0x02) !== 0,
        });
      }
    }
    offset += recLen;
  }
  return entries;
}

function parseSystemCnf(cnfText) {
  const bootMatch = cnfText.match(/BOOT2?\s*=\s*cdrom0?:\\*([A-Z0-9_.-]+?)(?:;\d+)?(?:\s|$)/i);
  const isPs2 = /BOOT2\s*=/i.test(cnfText);
  const bootExe = bootMatch ? bootMatch[1].toUpperCase() : null;
  const serial = bootExe
    ? bootExe.replace(/^([A-Z]{4})_(\d{3})\.(\d{2})$/, '$1-$2$3')
    : null;
  return { bootExe, serial, isPs2 };
}

function findXdvdfsFile(treeBytes, targetLowerName) {
  // Walk Xbox XDVDFS binary tree nodes inside root directory buffer
  const stack = [0];
  const visited = new Set();
  while (stack.length > 0) {
    const nodeOffset = stack.pop();
    if (visited.has(nodeOffset) || nodeOffset + 14 > treeBytes.length) continue;
    visited.add(nodeOffset);

    const leftChild = readU16LE(treeBytes, nodeOffset);
    const rightChild = readU16LE(treeBytes, nodeOffset + 2);
    const startSector = readU32LE(treeBytes, nodeOffset + 4);
    const fileSize = readU32LE(treeBytes, nodeOffset + 8);
    const nameLen = treeBytes[nodeOffset + 13];
    if (nodeOffset + 14 + nameLen <= treeBytes.length) {
      const name = textDecoder
        .decode(treeBytes.subarray(nodeOffset + 14, nodeOffset + 14 + nameLen))
        .toLowerCase();
      if (name === targetLowerName) {
        return { startSector, fileSize };
      }
    }
    if (leftChild !== 0 && leftChild !== 0xffff) stack.push(leftChild * 4);
    if (rightChild !== 0 && rightChild !== 0xffff) stack.push(rightChild * 4);
  }
  return null;
}

/**
 * Inspects a user-supplied disc image / XBE / CUE file via slice reads.
 * @param {object} params
 * @param {string} params.fileName
 * @param {number} params.fileSize
 * @param {(offset: number, length: number) => Promise<Uint8Array>} params.readSlice
 * @param {(bytes: Uint8Array) => Promise<string>} params.sha1Hex
 */
export async function parseDiscImage({ fileName, fileSize, readSlice, sha1Hex }) {
  const lowerName = fileName.toLowerCase();

  // 0. Sony ZN-1 Arcade ROM ZIP (Bloody Roar 2 native-play / BloodyRoar2-gym)
  if (lowerName.endsWith('.zip') && (lowerName.includes('bldyror2') || lowerName.includes('bloodyroar2') || lowerName.includes('zn1'))) {
    const header = await readSlice(0, 4);
    const isZipHeader =
      header &&
      header.length >= 4 &&
      header[0] === 0x50 &&
      header[1] === 0x4b &&
      header[2] === 0x03 &&
      header[3] === 0x04;
    if (isZipHeader) {
      return {
        verified: true,
        kind: 'zn1_arcade_zip',
        fileName,
        fileSize,
        gameId: 'br2',
        gameTitle: 'Bloody Roar II (Arcade / PS1)',
        platform: 'Sony ZN-1 (PS1 Hardware)',
        region: 'ARCADE',
        serial: 'ZN1-BLDYROR2',
        bootFile: fileName,
        sha1: sha1Hex ? await sha1Hex(header) : null,
        browserPlayable: true,
        message: 'Đã nhận diện gói ROM Sony ZN-1 Arcade (bldyror2.zip) tương thích BloodyRoar2-gym.',
      };
    }
  }

  // 1. CUE sheet
  if (lowerName.endsWith('.cue') && fileSize <= 128 * 1024) {
    const raw = await readSlice(0, fileSize);
    const text = textDecoder.decode(raw);
    const binMatch = text.match(/FILE\s+"([^"]+)"/i);
    const tracks = (text.match(/^\s*TRACK\s+\d+/gim) || []).length;
    return {
      verified: false,
      kind: 'cue_sheet',
      fileName,
      fileSize,
      trackCount: tracks || 1,
      referencedBin: binMatch ? binMatch[1] : null,
      message: binMatch
        ? `File CUE hợp lệ (${tracks || 1} track), trỏ tới "${binMatch[1]}". Hãy chọn file .bin tương ứng để xác thực mã đĩa.`
        : 'File CUE hợp lệ. Vui lòng chọn thêm file .bin đi kèm để xác thực mã serial.',
    };
  }

  // 2. GameCube .iso / .gcm check (0xC2339F3D at offset 0x1C)
  if (fileSize >= 0x60) {
    const head = await readSlice(0, Math.min(4096, fileSize));
    if (head.length >= 0x60 && readU32BE(head, 0x1c) === 0xc2339f3d) {
      const gameCode = readAscii(head, 0, 6).trim().toUpperCase();
      const internalTitle = readAscii(head, 0x20, 64).trim();
      const matched = lookupDiscBySerial(gameCode);
      const fingerprint = (await sha1Hex(head)).slice(0, 16);
      if (matched) {
        return {
          verified: true,
          kind: 'gamecube_iso',
          fileName,
          fileSize,
          gameId: matched.game.id,
          gameTitle: matched.game.title,
          platform: matched.disc.platform,
          region: matched.disc.region,
          serial: matched.disc.serial,
          bootFile: matched.disc.bootFile,
          internalTitle,
          fingerprint,
          sha1: fingerprint,
          browserPlayable: matched.game.browserPlayable,
        };
      }
      return {
        verified: false,
        kind: 'gamecube_other',
        fileName,
        fileSize,
        serial: gameCode,
        internalTitle,
        message: `Đĩa GameCube (${gameCode} — ${internalTitle || 'Unknown'}) không thuộc 5 phần Bloody Roar.`,
      };
    }

    // 3. Standalone Xbox default.xbe ("XBEH" magic)
    if (head.length >= 0x180 && readAscii(head, 0, 4) === 'XBEH') {
      const fullBytes =
        fileSize <= 32 * 1024 * 1024 ? await readSlice(0, fileSize) : head;
      const fullSha1 = await sha1Hex(fullBytes);
      const exactMatch = lookupXboxBySha1(fullSha1);
      if (exactMatch) {
        return {
          verified: true,
          kind: 'xbox_xbe',
          fileName,
          fileSize,
          gameId: exactMatch.game.id,
          gameTitle: exactMatch.game.title,
          platform: 'Xbox',
          region: exactMatch.disc.region,
          serial: exactMatch.disc.serial,
          bootFile: 'default.xbe',
          internalTitle: exactMatch.disc.label,
          fingerprint: fullSha1.slice(0, 16),
          sha1: fullSha1,
          browserPlayable: false,
        };
      }

      // Inspect XBE certificate TitleID fallback
      const baseAddr = readU32LE(head, 0x104);
      const certAddr = readU32LE(head, 0x118);
      const certOffset = certAddr >= baseAddr ? certAddr - baseAddr : 0;
      if (certOffset > 0 && certOffset + 0xb0 < fileSize) {
        const cert = await readSlice(certOffset, 0xb0);
        const titleId = readU32LE(cert, 8);
        // Hudson Title ID for Bloody Roar Extreme is 0x48530001 / 0x4156000A (Activision)
        const extreme = getGameById('brextreme');
        const regionBits = readU32LE(cert, 0xa0);
        const region = regionBits & 0x4 ? 'EUR' : regionBits & 0x2 ? 'JPN' : 'USA';
        const disc = extreme.discs.find((d) => d.platform === 'Xbox' && d.region === region) || extreme.discs[0];
        if (titleId === 0x48530001 || titleId === 0x4156000a || lowerName.includes('bloody')) {
          return {
            verified: true,
            kind: 'xbox_xbe_custom',
            fileName,
            fileSize,
            gameId: extreme.id,
            gameTitle: extreme.title,
            platform: 'Xbox',
            region: disc.region,
            serial: disc.serial,
            bootFile: 'default.xbe',
            internalTitle: `Xbox XBE TitleID 0x${titleId.toString(16).toUpperCase()}`,
            fingerprint: fullSha1.slice(0, 16),
            sha1: fullSha1,
            browserPlayable: false,
          };
        }
      }

      return {
        verified: false,
        kind: 'xbox_xbe_unknown',
        fileName,
        fileSize,
        sha1: fullSha1,
        message: `File default.xbe có SHA-1 ${fullSha1.slice(0, 12)}... không khớp 3 bản Bloody Roar Extreme (USA/EUR/JPN).`,
      };
    }
  }

  // 4. Xbox XISO ("MICROSOFT*XBOX*MEDIA" at partition offset + 0x10000)
  for (const partBase of [0, 0x18300000]) {
    if (fileSize < partBase + 0x10800) continue;
    const xisoHead = await readSlice(partBase + 0x10000, 2048);
    if (xisoHead.length >= 32 && readAscii(xisoHead, 0, 20) === 'MICROSOFT*XBOX*MEDIA') {
      const rootSector = readU32LE(xisoHead, 20);
      const rootSize = Math.min(readU32LE(xisoHead, 24), 65536);
      const rootBytes =
        rootSector > 0 && rootSize > 0
          ? await readSlice(partBase + rootSector * 2048, rootSize)
          : new Uint8Array(0);
      const xbeEntry = findXdvdfsFile(rootBytes, 'default.xbe');
      let sha1 = (await sha1Hex(xisoHead)).slice(0, 16);
      let matched = null;
      if (xbeEntry && xbeEntry.fileSize <= 24 * 1024 * 1024) {
        const xbeBytes = await readSlice(
          partBase + xbeEntry.startSector * 2048,
          xbeEntry.fileSize
        );
        const fullSha1 = await sha1Hex(xbeBytes);
        sha1 = fullSha1;
        matched = lookupXboxBySha1(fullSha1);
      }
      if (matched) {
        return {
          verified: true,
          kind: 'xbox_xiso',
          fileName,
          fileSize,
          gameId: matched.game.id,
          gameTitle: matched.game.title,
          platform: 'Xbox',
          region: matched.disc.region,
          serial: matched.disc.serial,
          bootFile: 'default.xbe',
          internalTitle: matched.disc.label,
          fingerprint: sha1.slice(0, 16),
          sha1,
          browserPlayable: false,
        };
      }
      const extreme = getGameById('brextreme');
      if (lowerName.includes('bloody') || lowerName.includes('extreme')) {
        const guessedRegion = lowerName.includes('eur') || lowerName.includes('pal')
          ? 'EUR'
          : lowerName.includes('jp')
          ? 'JPN'
          : 'USA';
        const disc = extreme.discs.find((d) => d.platform === 'Xbox' && d.region === guessedRegion) || extreme.discs[0];
        return {
          verified: true,
          kind: 'xbox_xiso_unverified_xbe',
          fileName,
          fileSize,
          gameId: extreme.id,
          gameTitle: extreme.title,
          platform: 'Xbox',
          region: disc.region,
          serial: disc.serial,
          bootFile: 'default.xbe',
          internalTitle: 'Xbox XISO Disc Image',
          fingerprint: sha1.slice(0, 16),
          sha1,
          browserPlayable: false,
        };
      }
    }
  }

  // 5. PS1 / PS2 ISO9660 (.iso 2048-byte or .bin 2352-byte Mode1/Mode2)
  const layouts = [
    { stride: 2048, dataOffset: 0, label: 'ISO-2048' },
    { stride: 2352, dataOffset: 16, label: 'BIN-2352-MODE1' },
    { stride: 2352, dataOffset: 24, label: 'BIN-2352-MODE2' },
  ];

  for (const layout of layouts) {
    const pvdOffset = 16 * layout.stride + layout.dataOffset;
    if (fileSize < pvdOffset + 2048) continue;
    const pvd = await readSlice(pvdOffset, 2048);
    if (pvd.length < 190) continue;
    if (pvd[0] !== 0x01 || readAscii(pvd, 1, 5) !== 'CD001') continue;

    const volumeId = readAscii(pvd, 40, 32).trim();
    const rootLba = readU32LE(pvd, 158);
    const rootSize = Math.min(readU32LE(pvd, 166) || 2048, 65536);
    const rootBytes = await readIsoSectors(readSlice, rootLba, rootSize, layout);
    const entries = parseIsoDirectoryEntries(rootBytes);
    const sysCnfEntry = entries.find((e) => e.name === 'SYSTEM.CNF');

    if (!sysCnfEntry) {
      return {
        verified: false,
        kind: 'iso9660_no_system_cnf',
        fileName,
        fileSize,
        volumeId,
        sectorFormat: layout.label,
        message: `Đĩa ISO9660 (${volumeId || layout.label}) không chứa SYSTEM.CNF của PS1/PS2.`,
      };
    }

    const cnfBytes = await readIsoSectors(
      readSlice,
      sysCnfEntry.lba,
      Math.min(sysCnfEntry.size || 1024, 4096),
      layout
    );
    const cnfText = textDecoder.decode(cnfBytes);
    const { bootExe, serial, isPs2 } = parseSystemCnf(cnfText);
    const matched = lookupDiscBySerial(serial);

    const exeEntry = bootExe ? entries.find((e) => e.name === bootExe) : null;
    const exeHeader = exeEntry
      ? await readIsoSectors(readSlice, exeEntry.lba, Math.min(exeEntry.size, 4096), layout)
      : new Uint8Array(0);

    const fpPayload = new Uint8Array(pvd.length + cnfBytes.length + exeHeader.length);
    fpPayload.set(pvd, 0);
    fpPayload.set(cnfBytes, pvd.length);
    fpPayload.set(exeHeader, pvd.length + cnfBytes.length);
    const fingerprint = (await sha1Hex(fpPayload)).slice(0, 16);

    if (matched) {
      return {
        verified: true,
        kind: isPs2 ? 'ps2_iso' : 'ps1_image',
        fileName,
        fileSize,
        gameId: matched.game.id,
        gameTitle: matched.game.title,
        platform: matched.disc.platform,
        region: matched.disc.region,
        serial: matched.disc.serial,
        bootFile: bootExe || matched.disc.bootFile,
        volumeId,
        sectorFormat: layout.label,
        fingerprint,
        sha1: fingerprint,
        browserPlayable: matched.game.browserPlayable,
      };
    }

    return {
      verified: false,
      kind: 'psx_other_game',
      fileName,
      fileSize,
      serial: serial || bootExe || 'UNKNOWN',
      volumeId,
      sectorFormat: layout.label,
      message: `Nhận diện đĩa ${isPs2 ? 'PS2' : 'PS1'} mã "${serial || bootExe || volumeId}", nhưng mã này không thuộc 5 phần Bloody Roar.`,
    };
  }

  return {
    verified: false,
    kind: 'unrecognized',
    fileName,
    fileSize,
    message:
      'Không nhận diện được cấu trúc đĩa PS1/PS2/GameCube/Xbox hợp lệ. Hãy chọn file .bin, .iso, .gcm, .xiso hoặc default.xbe gốc (không nén .zip/.rar).',
  };
}

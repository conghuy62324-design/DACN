/**
 * Nền bản đồ Việt Nam tự host: đọc tile từ file .pmtiles trong máy và phục vụ font, sprite.
 * Xem bản đồ không gọi ra internet.
 */
import express, { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dir = () => process.env.HUGO_MAP_DIR || 'C:\\HUGO-AI\\map';

interface Entry { id: number; offset: number; length: number; run: number }
interface Archive {
  file: fs.promises.FileHandle;
  root: Entry[];
  leafOffset: number;
  dataOffset: number;
  gzipTiles: boolean;
  minZoom: number;
  maxZoom: number;
  leaves: Map<number, Entry[]>;
}

function parseDirectory(raw: Buffer): Entry[] {
  const data = zlib.gunzipSync(raw);
  let at = 0;
  const varint = () => {
    let value = 0, scale = 1, byte: number;
    do { byte = data[at++]; value += (byte & 0x7f) * scale; scale *= 128; } while (byte & 0x80);
    return value;
  };
  const entries: Entry[] = Array.from({ length: varint() }, () => ({ id: 0, offset: 0, length: 0, run: 0 }));
  let id = 0;
  for (const e of entries) { id += varint(); e.id = id; }
  for (const e of entries) e.run = varint();
  for (const e of entries) e.length = varint();
  entries.forEach((e, i) => {
    const v = varint();
    e.offset = v === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : v - 1;
  });
  return entries;
}

async function read(file: fs.promises.FileHandle, offset: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, offset);
  if (bytesRead !== length) throw new Error('pmtiles: đọc thiếu dữ liệu');
  return buffer;
}

async function open(): Promise<Archive> {
  const file = await fs.promises.open(path.join(dir(), 'vietnam.pmtiles'), 'r');
  try {
    const h = await read(file, 0, 127);
    const u64 = (at: number) => Number(h.readBigUInt64LE(at));
    // Chỉ hỗ trợ đúng dạng bản build Protomaps: v3, thư mục nén gzip.
    if (h.toString('ascii', 0, 7) !== 'PMTiles' || h[7] !== 3 || h[97] !== 2) throw new Error('pmtiles: định dạng không hỗ trợ');
    return {
      file, root: parseDirectory(await read(file, u64(8), u64(16))),
      leafOffset: u64(40), dataOffset: u64(56), gzipTiles: h[98] === 2, minZoom: h[100], maxZoom: h[101], leaves: new Map(),
    };
  } catch (error) { await file.close(); throw error; }
}

let archive: Promise<Archive> | null = null;
function getArchive(): Promise<Archive> {
  // Chưa tải file thì lần sau thử mở lại, không nhớ lỗi.
  archive ??= open().catch(error => { archive = null; throw error; });
  return archive;
}

/** Số thứ tự tile theo đường cong Hilbert, như đặc tả PMTiles v3. */
export function tileId(z: number, x: number, y: number): number {
  let id = (4 ** z - 1) / 3;
  for (let a = z - 1; a >= 0; a--) {
    const s = 1 << a, rx = x & s, ry = y & s;
    id += ((3 * rx) ^ ry) * s;
    if (ry === 0) {
      if (rx !== 0) { x = s - 1 - x; y = s - 1 - y; }
      [x, y] = [y, x];
    }
  }
  return id;
}

async function findTile(a: Archive, id: number): Promise<Buffer | null> {
  let entries = a.root;
  for (let depth = 0; depth < 4; depth++) {
    let lo = 0, hi = entries.length - 1, found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (entries[mid].id <= id) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (found < 0) return null;
    const e = entries[found];
    if (e.run > 0) return id - e.id < e.run ? read(a.file, a.dataOffset + e.offset, e.length) : null;
    let leaf = a.leaves.get(e.offset);
    if (!leaf) {
      leaf = parseDirectory(await read(a.file, a.leafOffset + e.offset, e.length));
      if (a.leaves.size > 512) a.leaves.clear();
      a.leaves.set(e.offset, leaf);
    }
    entries = leaf;
  }
  return null;
}

const router = Router();
const MAX_AGE = 'public, max-age=604800';

router.get('/tiles/:z/:x/:y.mvt', (req, res, next) => {
  const [z, x, y] = [req.params.z, req.params.x, req.params.y].map(v => (/^\d{1,7}$/.test(v) ? Number(v) : -1));
  if (z < 0 || z > 22 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) { res.status(400).end(); return; }
  getArchive().then(async a => {
    const tile = z < a.minZoom || z > a.maxZoom ? null : await findTile(a, tileId(z, x, y));
    res.setHeader('Cache-Control', MAX_AGE);
    if (!tile) { res.status(204).end(); return; }
    res.setHeader('Content-Type', 'application/x-protobuf');
    if (a.gzipTiles) res.setHeader('Content-Encoding', 'gzip');
    res.end(tile);
  }).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') { res.status(404).end(); return; }
    next(error);
  });
});

// express.static trả lời được HTTP Range, nên file .pmtiles cũng dùng thẳng được.
router.get('/vietnam.pmtiles', (_req, res) => { res.sendFile(path.join(dir(), 'vietnam.pmtiles'), { maxAge: '7d' }); });
router.use('/assets', express.static(path.join(dir(), 'assets'), { maxAge: '7d', index: false }));

export default router;

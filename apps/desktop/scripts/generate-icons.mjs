import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '..', 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  if (a <= 0) return;
  const dstA = buf[idx + 3] / 255;
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * a + buf[idx] * dstA * (1 - a)) / outA);
  buf[idx + 1] = Math.round((g * a + buf[idx + 1] * dstA * (1 - a)) / outA);
  buf[idx + 2] = Math.round((b * a + buf[idx + 2] * dstA * (1 - a)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

/**
 * Renders the 10K SOAT emblem: rounded dark circle (#161B22) with white clock ring
 * and emerald green (#4F9A66) precision arc + hands.
 */
function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4, 0);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.455;
  const ringR = size * 0.275;
  const ringThickness = Math.max(1.4, size * 0.056);
  const handWidth = Math.max(1.3, size * 0.052);
  const aa = Math.max(0.8, size * 0.006);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const d = Math.hypot(px - cx, py - cy);
      const idx = (y * size + x) * 4;

      // Dark circle background (#161B22)
      const bgAlpha = Math.max(0, Math.min(1, (outerR - d) / aa + 0.5));
      if (bgAlpha > 0) {
        // Subtle radial lift at top for depth
        const glow = Math.max(0, 1 - Math.hypot(px - cx, py - (cy - size * 0.18)) / (size * 0.55));
        blendPixel(
          buf,
          idx,
          22 + Math.round(glow * 14),
          27 + Math.round(glow * 18),
          34 + Math.round(glow * 18),
          bgAlpha,
        );
      }

      // Subtle inner green border glow
      const borderDist = Math.abs(d - (outerR - ringThickness * 0.5));
      if (borderDist < ringThickness * 0.45) {
        const bAlpha = Math.max(0, Math.min(1, (ringThickness * 0.45 - borderDist) / aa)) * 0.28;
        blendPixel(buf, idx, 79, 154, 102, bAlpha);
      }

      // Clock ring: white base + green progress arc (~115 deg from 12 o'clock)
      const ringDist = Math.abs(d - ringR) - ringThickness / 2;
      const ringAlpha = Math.max(0, Math.min(1, 0.5 - ringDist / aa));
      if (ringAlpha > 0) {
        let angle = Math.atan2(py - cy, px - cx) + Math.PI / 2;
        if (angle < 0) angle += Math.PI * 2;
        const isGreenArc = angle <= Math.PI * 1.15;
        if (isGreenArc) {
          blendPixel(buf, idx, 107, 194, 134, ringAlpha);
        } else {
          blendPixel(buf, idx, 240, 244, 248, ringAlpha * 0.9);
        }
      }

      // Hour hand pointing up (12 o'clock) — white
      const dHour = distToSegment(px, py, cx, cy, cx, cy - size * 0.165);
      const hourAlpha = Math.max(0, Math.min(1, 0.5 - (dHour - handWidth / 2) / aa));
      if (hourAlpha > 0) {
        blendPixel(buf, idx, 255, 255, 255, hourAlpha);
      }

      // Minute hand pointing down-right — bright green (#7BC38F)
      const dMin = distToSegment(px, py, cx, cy, cx + size * 0.135, cy + size * 0.085);
      const minAlpha = Math.max(0, Math.min(1, 0.5 - (dMin - handWidth / 2) / aa));
      if (minAlpha > 0) {
        blendPixel(buf, idx, 123, 195, 143, minAlpha);
      }

      // Center pin
      const centerAlpha = Math.max(0, Math.min(1, 0.5 - (d - handWidth * 0.72) / aa));
      if (centerAlpha > 0) {
        blendPixel(buf, idx, 255, 255, 255, centerAlpha);
      }
    }
  }

  return buf;
}

function buildIco(pngEntries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(pngEntries.length, 4);

  let offset = 6 + pngEntries.length * 16;
  const dirEntries = [];
  const dataChunks = [];

  for (const { size, png } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    dataChunks.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...dataChunks]);
}

const hicolorDir = path.join(assetsDir, 'icons');
fs.mkdirSync(hicolorDir, { recursive: true });

const png512 = encodePng(512, 512, renderIconRgba(512));
const png256 = encodePng(256, 256, renderIconRgba(256));
const png128 = encodePng(128, 128, renderIconRgba(128));
const png64 = encodePng(64, 64, renderIconRgba(64));
const png48 = encodePng(48, 48, renderIconRgba(48));
const png32 = encodePng(32, 32, renderIconRgba(32));
const png16 = encodePng(16, 16, renderIconRgba(16));

fs.writeFileSync(path.join(assetsDir, 'icon.png'), png512);
fs.writeFileSync(path.join(assetsDir, 'tray-icon.png'), png32);

for (const [sz, buf] of [
  [512, png512],
  [256, png256],
  [128, png128],
  [64, png64],
  [48, png48],
  [32, png32],
  [16, png16],
]) {
  fs.writeFileSync(path.join(hicolorDir, `${sz}x${sz}.png`), buf);
}

fs.writeFileSync(
  path.join(assetsDir, 'icon.ico'),
  buildIco([
    { size: 256, png: png256 },
    { size: 48, png: png48 },
    { size: 32, png: png32 },
    { size: 16, png: png16 },
  ]),
);

console.log(`Generated icons in ${assetsDir} (icon.png, tray-icon.png, icon.ico, icons/*.png)`);

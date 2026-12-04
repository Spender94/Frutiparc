import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { convertBuild, hasCwebp } from './webp.mjs';

/** PNG 2×2 transparent, écrit à la main. */
function png() {
  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(t));
    return Buffer.concat([len, t, c]);
  };
  const ihdr = Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
  const raw = Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 128, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

describe.skipIf(!hasCwebp())('images du build en WebP', () => {
  it('convertit les pages des atlas HD et l’image de l’Arène, manifestes compris', () => {
    const dist = mkdtempSync(join(tmpdir(), 'webp-'));
    mkdirSync(join(dist, 'assets', 'hd'), { recursive: true });
    mkdirSync(join(dist, 'assets', 'arena'), { recursive: true });
    writeFileSync(join(dist, 'assets', 'hd', 'menu_0.png'), png());
    writeFileSync(join(dist, 'assets', 'hd', 'menu.json'), JSON.stringify({ w: 2, h: 2, res: 1, pages: ['menu_0.png'], frames: [] }));
    writeFileSync(join(dist, 'assets', 'hd', 'index.json'), '["menu"]');
    writeFileSync(join(dist, 'assets', 'arena', 'menu.png'), png());
    writeFileSync(join(dist, 'assets', 'arena', 'arena.json'), JSON.stringify({ color: '#fff', menu: 'menu.png' }));
    expect(convertBuild(dist)).toBe(2);
    expect(JSON.parse(readFileSync(join(dist, 'assets', 'hd', 'menu.json'), 'utf8')).pages).toEqual(['menu_0.webp']);
    expect(JSON.parse(readFileSync(join(dist, 'assets', 'arena', 'arena.json'), 'utf8')).menu).toBe('menu.webp');
    expect(existsSync(join(dist, 'assets', 'hd', 'menu_0.png'))).toBe(false);
    expect(readFileSync(join(dist, 'assets', 'hd', 'menu_0.webp')).subarray(8, 12).toString()).toBe('WEBP');
  });
});

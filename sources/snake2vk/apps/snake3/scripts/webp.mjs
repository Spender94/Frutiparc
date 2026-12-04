// Images du build en WebP (qualité 90) : les atlas HD et les images de l'Arène pèsent 12 Mo en PNG,
// 5 Mo en WebP, sans différence visible. Les sources restent en PNG (sans perte, retouchables) ;
// seul le dossier construit est converti, manifestes compris. Sans `cwebp` (brew install webp),
// le build garde ses PNG : le jeu les lit de la même façon.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Réglages de cwebp, repris dans la version des ressources (voir vite.config.ts). */
export const WEBP_ARGS = ['-q', '90', '-alpha_q', '100', '-m', '6', '-sharp_yuv', '-mt', '-quiet'];

export function hasCwebp() {
  return spawnSync('cwebp', ['-version'], { stdio: 'ignore' }).status === 0;
}

export function toWebp(png, webp) {
  const r = spawnSync('cwebp', [...WEBP_ARGS, png, '-o', webp], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`cwebp a échoué sur ${png}`);
}

/** `menu_0.png` → `menu_0.webp`, converti à côté ; l'original est retiré du build. */
function convertName(dir, name) {
  if (!name.endsWith('.png')) return name;
  const webp = name.replace(/\.png$/, '.webp');
  const src = join(dir, name);
  if (existsSync(src)) {
    toWebp(src, join(dir, webp));
    rmSync(src);
  }
  return webp;
}

/** Atlas HD : chaque manifeste `<nom>.json` liste ses pages. */
function convertHd(dir) {
  let n = 0;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    const path = join(dir, f);
    const m = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(m.pages)) continue;
    m.pages = m.pages.map((p) => convertName(dir, p));
    writeFileSync(path, JSON.stringify(m));
    n += m.pages.length;
  }
  return n;
}

/** Habillages de l'Arène (`arena.json` : sol, décors, image du menu), du jeu normal et des événements. */
function convertArena(dir) {
  const path = join(dir, 'arena.json');
  if (!existsSync(path)) return 0;
  const m = JSON.parse(readFileSync(path, 'utf8'));
  let n = 0;
  for (const key of ['ground', 'menu']) {
    if (typeof m[key] === 'string' && m[key].endsWith('.png')) {
      m[key] = convertName(dir, m[key]);
      n++;
    }
  }
  if (Array.isArray(m.decor)) {
    m.decor = m.decor.map((d) => convertName(dir, d));
    n += m.decor.length;
  }
  writeFileSync(path, `${JSON.stringify(m, null, 2)}\n`);
  return n;
}

/** Convertit le build `dist` (dossier contenant `assets/`). Renvoie le nombre d'images, ou -1 sans cwebp. */
export function convertBuild(dist) {
  if (!hasCwebp()) return -1;
  const assets = join(dist, 'assets');
  let n = 0;
  if (existsSync(join(assets, 'hd'))) n += convertHd(join(assets, 'hd'));
  n += convertArena(join(assets, 'arena'));
  const events = join(assets, 'events');
  if (existsSync(events)) {
    for (const e of readdirSync(events)) {
      n += convertArena(join(events, e, 'arena'));
      if (existsSync(join(events, e, 'hd'))) n += convertHd(join(events, e, 'hd'));
    }
  }
  return n;
}

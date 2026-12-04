import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { resolveBase } from './vite.base';
import { convertBuild, WEBP_ARGS } from './scripts/webp.mjs';

const ROOT = import.meta.dirname;
const OUT_DIR = 'dist/frutisnake3';

/** Empreinte de tout le contenu de `dir` (chemins et octets), dans l'ordre alphabétique. */
function hashDir(h: ReturnType<typeof createHash>, dir: string): void {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) hashDir(h, p);
    else h.update(p.slice(ROOT.length)).update(readFileSync(p));
  }
}

/**
 * Version des ressources de public/ (images, sons, manifestes), ajoutée à leurs adresses (`?v=`,
 * voir src/game/assetUrl.ts) : le serveur peut les garder en cache longtemps, et un build qui en
 * change une change l'adresse de toutes. Calculée sur leur contenu : un build sans changement de
 * ressources garde la même version, donc le cache des joueurs.
 */
function assetVersion(): string {
  const h = createHash('sha256');
  hashDir(h, resolve(ROOT, 'public'));
  hashDir(h, resolve(ROOT, 'frutiparc'));
  h.update(WEBP_ARGS.join(' '));
  return h.digest('hex').slice(0, 10);
}

/** Après le build : images HD et de l'Arène en WebP (scripts/webp.mjs). */
function webp(): Plugin {
  return {
    name: 'snake3-webp',
    apply: 'build',
    closeBundle() {
      const n = convertBuild(resolve(ROOT, OUT_DIR));
      if (n < 0) this.warn('cwebp introuvable : les images restent en PNG (brew install webp).');
      else console.log(`${n} images converties en WebP`);
    },
  };
}

export default defineConfig(({ command }) => ({
  base: resolveBase(process.env),
  build: { outDir: OUT_DIR },
  server: { port: 5180, strictPort: true },
  define: { 'import.meta.env.VITE_ASSET_VERSION': JSON.stringify(command === 'build' ? assetVersion() : 'dev') },
  plugins: [webp()],
}));

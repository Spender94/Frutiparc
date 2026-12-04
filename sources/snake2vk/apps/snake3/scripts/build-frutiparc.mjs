// Construit le jeu pour Frutiparc (chemin /snake2vk/, sans thème sauf EVENT=...) et le copie dans
// public/snake2vk du dépôt qui contient ces sources (sources/snake2vk/). Usage, depuis
// sources/snake2vk : pnpm build. FRUTIPARC_DIR=/autre/dépôt vise un autre dossier.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toWebp } from './webp.mjs';

/** Racine du dépôt Frutiparc : scripts → snake3 → apps → snake2vk → sources → dépôt. */
export const FRUTIPARC_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..', '..', '..');

export function planBuild(env) {
  const frutiparc = env.FRUTIPARC_DIR || FRUTIPARC_ROOT;
  return {
    base: '/snake2vk/',
    event: env.EVENT ?? '',
    target: join(frutiparc, 'public', 'snake2vk'),
    // Arène contre des bots seulement, et aucun score envoyé à Frutiparc.
    env: { VITE_ARENA: '1', VITE_ARENA_SERVER: '', VITE_NO_SCORES: '1' },
    // Sur Frutiparc, le menu garde le titre d'origine « Frutisnake 2 » (le « 3 » est une retouche
    // de la version autonome, scripts/fla/title3.py). Chemins : depuis l'app, puis dans le build.
    overrides: [{ from: 'frutiparc/hd/title_0.png', to: 'assets/hd/title_0.png' }],
  };
}

/**
 * L'environnement de Vite : celui du shell, puis la base, l'événement et les réglages du plan par-dessus.
 * VITE_EVENT vide l'emporte sur .env : le build livré est sans thème sauf demande explicite.
 * VITE_ARENA_SERVER vide l'emporte sur .env.local : l'Arène se joue hors ligne, contre des bots.
 */
export function viteEnv(plan, processEnv) {
  return { ...processEnv, VITE_BASE: plan.base, VITE_EVENT: plan.event, ...plan.env };
}

function run() {
  const plan = planBuild(process.env);
  const { target } = plan;
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const env = viteEnv(plan, process.env);
  const r = spawnSync('pnpm', ['exec', 'vite', 'build'], { cwd: root, env, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
  const dist = join(root, 'dist', 'frutisnake3');
  if (!existsSync(dist)) throw new Error(`Build introuvable : ${dist}`);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(dist, target, { recursive: true });
  for (const o of plan.overrides) {
    // Le build a passé ses images en WebP (scripts/webp.mjs) : le remplaçant suit.
    const webp = join(target, o.to.replace(/\.png$/, '.webp'));
    if (o.to.endsWith('.png') && existsSync(webp)) toWebp(join(root, o.from), webp);
    else cpSync(join(root, o.from), join(target, o.to));
  }
  console.log(`Build copié dans ${target}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();

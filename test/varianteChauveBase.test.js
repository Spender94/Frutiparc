'use strict';
/*
 * « CACHE LA COIFFURE » SURVIT AU REDÉMARRAGE — les vraies requêtes de db.js.
 *
 * Le disque du serveur est effacé à chaque déploiement : seule la base garde la
 * case. On exécute ici les requêtes de db.js (la migration, l'écriture, la
 * relecture) dans un moteur SQL en mémoire — celui de Node, faute de
 * PostgreSQL — en partant d'une table d'AVANT la case, déjà remplie. Chaque
 * « redémarrage » recharge db.js à neuf : rien ne peut venir de la mémoire.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

let DatabaseSync = null;
try { ({ DatabaseSync } = require('node:sqlite')); } catch { /* Node trop ancien */ }
const DB = path.join(__dirname, '..', 'db.js');

test('cochée, décochée, redémarrée : la base rend toujours la case', { skip: !DatabaseSync && 'pas de node:sqlite' }, async () => {
  const src = fs.readFileSync(DB, 'utf8');
  const base = new DatabaseSync(':memory:');
  const sqlite = (s) => s.replace('ADD COLUMN IF NOT EXISTS', 'ADD COLUMN')
    .replace(/TIMESTAMPTZ DEFAULT now\(\)/g, 'TEXT DEFAULT CURRENT_TIMESTAMP');
  base.exec(sqlite(src.match(/CREATE TABLE IF NOT EXISTS bouille_variantes \([\s\S]*?\n {6}\);/)[0]));
  const ajouts = src.match(/ALTER TABLE bouille_variantes ADD COLUMN[^;]*;/g);
  const chauve = ajouts.filter((a) => /\bchauve\b/.test(a));
  assert.strictEqual(chauve.length, 1, 'une migration pour la case');
  ajouts.filter((a) => a !== chauve[0]).forEach((a) => base.exec(sqlite(a)));

  // La table telle qu'elle est en ligne avant la mise à jour, puis la migration.
  base.exec("INSERT INTO bouille_variantes (id, nom, type, idx, paths) VALUES ('v1', 'Enora', 5, 8, '[{\"d\":\"M0 0Z\"}]')");
  base.exec(sqlite(chauve[0]));

  class Pool {
    on() {}
    async query(texte, valeurs = []) {
      const v = {};
      valeurs.forEach((x, i) => { v['$' + (i + 1)] = typeof x === 'boolean' ? Number(x) : x; });
      const ordre = base.prepare(texte);
      return { rows: /^\s*SELECT/i.test(texte) ? ordre.all(v) : (ordre.run(v), []) };
    }
  }
  const demarrer = () => {
    const charger = Module._load;
    Module._load = function (nom, ...r) { return nom === 'pg' ? { Pool } : charger.call(this, nom, ...r); };
    try { delete require.cache[DB]; return require(DB); } finally { Module._load = charger; delete require.cache[DB]; }
  };
  const relire = async () => (await demarrer().loadBouilleVariantes()).find((v) => v.id === 'v1');

  let v = await relire();
  assert.strictEqual(v.chauve, false, 'un accessoire d\'avant : décochée');
  await demarrer().upsertBouilleVariante({ ...v, chauve: true }, 0);
  v = await relire();
  assert.strictEqual(v.chauve, true, 'cochée puis redémarrée : elle tient');
  assert.deepStrictEqual([v.nom, v.index, v.paths.length], ['Enora', 8, 1], 'le reste est intact');
  await demarrer().upsertBouilleVariante(v, 0);
  assert.strictEqual((await relire()).chauve, true, 'réécrite telle quelle, elle tient encore');
  await demarrer().upsertBouilleVariante({ ...v, chauve: false }, 0);
  assert.strictEqual((await relire()).chauve, false, 'décochée : la base suit');
  await demarrer().upsertBouilleVariante({ ...v, id: 'v2', chauve: true }, 1);
  assert.strictEqual((await demarrer().loadBouilleVariantes()).find((x) => x.id === 'v2').chauve, true, 'cochée dès la publication');
});

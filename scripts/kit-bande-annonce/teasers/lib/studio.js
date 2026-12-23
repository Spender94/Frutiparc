/*
 * Kit bande-annonce — section « teasers » : le STUDIO, côté page.
 *
 * Les gestes de montage qu'une scène de teaser emploie, sur une toile 2D :
 *
 *   · les COURBES (douce, sortie, rebond) et les APPARITIONS (`pop` : une
 *     échelle qui dépasse un peu puis se pose — l'entrée des textes) ;
 *   · le TEXTE des réseaux : gros, gras, cerné d'un contour épais et d'une
 *     ombre portée, lisible sur n'importe quel fond et sur un petit écran,
 *     coupé en lignes, avec des MOTS EN COULEUR (`*mot*`) ;
 *   · le FOND (une image du jeu agrandie, floutée, assombrie : le cadre
 *     vertical n'est jamais vide), la FENÊTRE (le jeu recadré, coins
 *     arrondis, ombre), le VOILE coloré, l'ANNEAU d'un clic, la SECOUSSE ;
 *   · un hasard à graine, pour qu'une secousse soit la même à chaque rendu.
 *
 * Tout est déterministe : une image dépend de son numéro, jamais de l'heure.
 */
(function () {
  'use strict';

  const borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const lin = (t, a, b) => borne((t - a) / (b - a), 0, 1);
  const douce = (t) => t * t * (3 - 2 * t);
  const sortie = (t) => 1 - Math.pow(1 - t, 3);
  // Le rebond d'une apparition : dépasse de ~10 %, puis se pose.
  function rebond(t) {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  /**
   * Une apparition à l'instant `t` (s), commencée à `debut`, sur `duree` :
   * { echelle, alpha } — 0 avant, un rebond pendant, 1 après.
   */
  function pop(t, debut, duree) {
    const d = duree || 0.22;
    if (t < debut) return { echelle: 0, alpha: 0 };
    const u = lin(t, debut, debut + d);
    return { echelle: 0.55 + 0.45 * rebond(u), alpha: borne(u * 3, 0, 1) };
  }
  /** Une disparition : 1 jusqu'à `debut`, 0 après `duree`. */
  function fondu(t, debut, duree) { return 1 - lin(t, debut, debut + (duree || 0.18)); }

  function hasard(graine) {
    let a = graine >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let x = a;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  /*
   * LE TEXTE. `ligne` peut porter des mots en couleur : « On remplit *TOUT* »
   * — le mot entre astérisques prend `o.accent`. Le texte est centré sur
   * (x, y) — y au milieu de la ligne —, à l'échelle et à l'angle donnés
   * (l'apparition), cerné d'un contour de `o.contour` px et d'une ombre.
   */
  /*
   * « À » : la fonte du jeu a le A et l'accent grave, pas la lettre entière
   * (le navigateur mettait celle d'une autre police, maigre et à empattements).
   * On la compose : le A, et l'accent posé au-dessus.
   */
  function tracerMot(ctx, geste, mot, x, y, taille) {
    const sans = mot.replace(/À/g, 'A');
    ctx[geste](sans, x, y);
    for (let i = mot.indexOf('À'); i >= 0; i = mot.indexOf('À', i + 1)) {
      const a = ctx.measureText('A'), g = ctx.measureText('`');
      const milieu = x + ctx.measureText(sans.slice(0, i)).width + a.actualBoundingBoxRight * 0.6;
      ctx[geste]('`', milieu - (g.actualBoundingBoxRight - g.actualBoundingBoxLeft) / 2,
        y - a.actualBoundingBoxAscent - taille * 0.05 - g.actualBoundingBoxDescent);
    }
  }

  function texte(ctx, ligne, x, y, o) {
    const taille = o.taille || 96;
    ctx.save();
    ctx.translate(x, y);
    if (o.angle) ctx.rotate(o.angle);
    const e = o.echelle == null ? 1 : o.echelle;
    if (e !== 1) ctx.scale(e, e);
    ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    ctx.font = (o.graisse || '') + ' ' + taille + 'px ' + (o.police || '"PT Banana Split"');
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    // Les morceaux : [texte, accent ?]
    const morceaux = [];
    String(ligne).split('*').forEach((m, i) => { if (m) morceaux.push([m, i % 2 === 1]); });
    const largeurs = morceaux.map(([m]) => ctx.measureText(m.replace(/À/g, 'A')).width);
    const total = largeurs.reduce((s, w) => s + w, 0);
    // Trop large pour la toile : on resserre plutôt que de couper.
    const max = o.largeurMax || 1000;
    if (total > max) { const k = max / total; ctx.scale(k, k); }
    let cx = -total / 2;
    const contour = o.contour == null ? Math.round(taille * 0.16) : o.contour;
    // L'ombre d'abord (sous le contour), puis le contour, puis le plein.
    if (o.ombre !== false) {
      ctx.save();
      ctx.fillStyle = o.couleurOmbre || 'rgba(0,0,0,0.45)';
      ctx.strokeStyle = o.couleurOmbre || 'rgba(0,0,0,0.45)';
      ctx.lineWidth = contour;
      let ox = cx;
      const d = Math.max(4, Math.round(taille * 0.07));
      for (let i = 0; i < morceaux.length; i++) {
        tracerMot(ctx, 'strokeText', morceaux[i][0], ox + d * 0.4, d, taille);
        tracerMot(ctx, 'fillText', morceaux[i][0], ox + d * 0.4, d, taille);
        ox += largeurs[i];
      }
      ctx.restore();
    }
    for (let passe = 0; passe < 2; passe++) {
      let ox = cx;
      for (let i = 0; i < morceaux.length; i++) {
        const [m, accent] = morceaux[i];
        if (passe === 0) {
          ctx.lineWidth = contour;
          ctx.strokeStyle = o.couleurContour || '#24411a';
          if (contour > 0) tracerMot(ctx, 'strokeText', m, ox, 0, taille);
        } else {
          ctx.fillStyle = accent ? (o.accent || '#ffd23a') : (o.couleur || '#ffffff');
          tracerMot(ctx, 'fillText', m, ox, 0, taille);
        }
        ox += largeurs[i];
      }
    }
    ctx.restore();
    return total;
  }

  /** Un rectangle aux coins arrondis (chemin seul). */
  function arrondi(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /*
   * LE FOND : la source (une toile du jeu), recadrée sur `zone`, agrandie à
   * couvrir toute la toile, floutée et assombrie, plus un dégradé de haut en
   * bas — les textes du haut et du bas se lisent dessus.
   */
  function fond(ctx, source, zone, o) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    const k = Math.max(W / zone.w, H / zone.h);
    const w = zone.w * k, h = zone.h * k;
    ctx.save();
    ctx.filter = `blur(${o.flou || 36}px) brightness(${o.lumiere || 0.55}) saturate(${o.saturation || 1.25})`;
    ctx.drawImage(source, zone.x, zone.y, zone.w, zone.h, (W - w) / 2, (H - h) / 2, w, h);
    ctx.filter = 'none';
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(10,30,8,0.55)');
    g.addColorStop(0.3, 'rgba(10,30,8,0.1)');
    g.addColorStop(0.7, 'rgba(10,30,8,0.1)');
    g.addColorStop(1, 'rgba(10,30,8,0.65)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /*
   * LA FENÊTRE : `src` (rectangle de la source) dessiné dans `dst`, coins
   * arrondis, ombre portée et liseré clair. `decalage` : la secousse.
   */
  function fenetre(ctx, source, src, dst, o) {
    const r = o.rayon || 34;
    const dx = (o.decalage && o.decalage.x) || 0, dy = (o.decalage && o.decalage.y) || 0;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 14;
    arrondi(ctx, dst.x + dx, dst.y + dy, dst.w, dst.h, r);
    ctx.fillStyle = '#2a4a1c';
    ctx.fill();
    ctx.restore();
    ctx.save();
    arrondi(ctx, dst.x + dx, dst.y + dy, dst.w, dst.h, r);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, src.x, src.y, src.w, src.h, dst.x + dx, dst.y + dy, dst.w, dst.h);
    if (o.voile) { ctx.fillStyle = o.voile; ctx.fillRect(dst.x + dx, dst.y + dy, dst.w, dst.h); }
    if (o.danger) {
      // Le danger : un liseré rouge qui bat, plus fort vers les bords.
      const g = ctx.createRadialGradient(dst.x + dst.w / 2, dst.y + dst.h / 2, dst.w * 0.35, dst.x + dst.w / 2, dst.y + dst.h / 2, dst.w * 0.75);
      g.addColorStop(0, 'rgba(255,30,20,0)');
      g.addColorStop(1, `rgba(255,30,20,${0.55 * o.danger})`);
      ctx.fillStyle = g;
      ctx.fillRect(dst.x + dx, dst.y + dy, dst.w, dst.h);
    }
    ctx.restore();
    ctx.save();
    arrondi(ctx, dst.x + dx + 3, dst.y + dy + 3, dst.w - 6, dst.h - 6, r - 3);
    ctx.lineWidth = 6;
    ctx.strokeStyle = o.liseret || 'rgba(255,255,230,0.85)';
    ctx.stroke();
    ctx.restore();
  }

  /** L'anneau d'un clic : un cercle qui s'ouvre et s'efface (u de 0 à 1). */
  function anneau(ctx, x, y, u, o) {
    if (u <= 0 || u >= 1) return;
    const r = (o.rayon || 90) * sortie(u);
    ctx.save();
    ctx.globalAlpha = 1 - u;
    ctx.lineWidth = (o.epaisseur || 12) * (1 - u * 0.6);
    ctx.strokeStyle = o.couleur || '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** La flèche de la souris, en pixels d'écran (pointe en x, y). */
  function souris(ctx, x, y, taille, enfonce) {
    ctx.save();
    ctx.translate(x, y);
    const k = (taille || 60) / 20 * (enfonce ? 0.88 : 1);
    ctx.scale(k, k);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, 17); ctx.lineTo(4.2, 13.2); ctx.lineTo(7.2, 19.8);
    ctx.lineTo(10, 18.6); ctx.lineTo(7.1, 12.2); ctx.lineTo(12.6, 12.2); ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.7;
    ctx.fillStyle = '#111';
    ctx.strokeStyle = '#fff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.stroke();
    ctx.restore();
  }

  /** Une pastille (bouton d'appel à l'action) : fond plein, texte centré. */
  function pastille(ctx, ligne, x, y, o) {
    const taille = o.taille || 64;
    ctx.save();
    ctx.translate(x, y);
    const e = o.echelle == null ? 1 : o.echelle;
    ctx.scale(e, e);
    ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    ctx.font = taille + 'px ' + (o.police || '"PT Banana Split"');
    const w = ctx.measureText(ligne).width + taille * 1.3, h = taille * 1.55;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    arrondi(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fillStyle = o.fond || '#ff7a1a';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 6;
    ctx.strokeStyle = o.bord || '#fff4c2';
    ctx.stroke();
    ctx.fillStyle = o.couleur || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ligne, 0, taille * 0.04);
    ctx.restore();
  }

  window.Studio = { borne, lin, douce, sortie, rebond, pop, fondu, hasard, texte, arrondi, fond, fenetre, anneau, souris, pastille };
})();

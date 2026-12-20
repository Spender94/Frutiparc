/*
 * JamaJama — le pont avec Frutiparc.
 *
 * Le SWF déployé jouait HORS LIGNE (extension.swf remplaçait sa couche réseau
 * par un SharedObject local) : aucun score ne partait, aucun picto ne tombait.
 * Ici, le serveur reprend son rôle de 2005 : il connaît l'aventure, les
 * options, les statuts de tournoi, et il REJOUE chaque partie envoyée (la
 * liste des mouvements — le SaveScore d'origine transportait déjà le replay)
 * avant d'inscrire quoi que ce soit.
 *
 * Tout tient dans /api/jamajama/donnees au démarrage, puis trois envois :
 * le score (avec replay), l'aventure (le format « N[l,l;… » du jeu), les
 * options (« 1:1:1:AvTdS »).
 */
'use strict';

(function () {
  const R = window.JamaRegles;

  /**
   * La sauvegarde d'aventure, au format de chaîne du jeu d'origine :
   * « N[l,l,…;N[…; » — l'indice du pack, un crochet, les niveaux finis,
   * un point-virgule. Le parseur d'origine lisait l'indice par parseInt
   * puis coupait à substring(2) : un pack au-delà de 9 se lirait mal —
   * il y en a 7, la coquille dort, et on garde le format tel quel.
   */
  function AventureData(chaine) {
    this._packs = {};
    for (const morceau of String(chaine || '').split(';')) {
      if (!morceau) continue;
      const pack = parseInt(morceau, 10);
      if (!(pack >= 0)) continue;
      const liste = morceau.substring(String(pack).length + 1);
      const faits = {};
      for (const n of liste.split(',')) {
        const i = parseInt(n, 10);
        if (i >= 0) faits[i] = true;
      }
      this._packs[pack] = faits;
    }
    this._modifie = false;
  }
  AventureData.prototype.hasCompletedLevel = function (pack, niveau) {
    return !!(this._packs[pack] && this._packs[pack][niveau]);
  };
  AventureData.prototype.setLevelCompleted = function (pack, niveau) {
    if (this.hasCompletedLevel(pack, niveau)) return;
    if (!this._packs[pack]) this._packs[pack] = {};
    this._packs[pack][niveau] = true;
    this._modifie = true;
  };
  AventureData.prototype.modified = function () { return this._modifie; };
  AventureData.prototype.dump = function () {
    let s = '';
    for (const pack of Object.keys(this._packs).map(Number).sort((a, b) => a - b)) {
      const faits = Object.keys(this._packs[pack]).map(Number).sort((a, b) => a - b);
      if (!faits.length) continue;
      s += pack + '[' + faits.join(',') + ';';
    }
    return s;
  };

  /** Les options du jeu : fondu d'ouverture, fondu de fin, astuce Echap,
   *  ordre des listes — la chaîne de Consts.setParams. */
  function Options(chaine) {
    this.showBeginFade = true;
    this.showVictoFade = true;
    this.showInfoEsc = true;
    this.listOrder = 'AvTdS';
    const parts = String(chaine || '').split(':');
    if (parts.length >= 3) {
      this.listOrder = parts.pop() || 'AvTdS';
      this.showBeginFade = parts[0] === '1';
      this.showVictoFade = parts[1] === '1';
      if (parts[2] != null) this.showInfoEsc = parts[2] === '1';
    }
  }
  Options.prototype.dump = function () {
    return (this.showBeginFade ? 1 : 0) + ':' + (this.showVictoFade ? 1 : 0)
      + ':' + (this.showInfoEsc ? 1 : 0) + ':' + this.listOrder;
  };

  /*
   * LE MODE INVITÉ (/js/invite.js) : ce qui se joue sans compte. levels.xml
   * pose trois paliers d'attente — des packs à une seule entrée SANS contenu
   * (« Aide-toi, le ciel t'aidera »…), là pour barrer la route au pack
   * suivant. L'invité, qui a tout d'ouvert, n'a pas à buter dessus : on ne
   * garde que les niveaux qui se jouent, et les packs qui en ont. `indice`
   * retient la place du pack dans levels.xml : c'est elle qui choisit son
   * dessin dans la liste (jama_gui_AdventurePack, une image par pack).
   */
  function packsDeLInvite(packs) {
    const l = [];
    (packs || []).forEach((p, indice) => {
      const niveaux = (p.niveaux || []).filter((n) => n && n.contenu);
      if (niveaux.length) l.push({ titre: p.titre, total: p.total, niveaux, indice });
    });
    return l;
  }

  class Plateforme {
    constructor(sid, options) {
      // L'invité n'a JAMAIS de sid : sans lui, rien ne part au serveur — ni
      // /donnees, ni l'aventure, ni les scores, ni l'éditeur.
      this.invite = !!(options && options.invite);
      this.sid = this.invite ? '' : (sid || '');
      this.user = '';
      this.packs = [];
      this.tournoi = [];
      this.aventure = new AventureData('');
      this.options = new Options('');
      this.pret = false;
    }
    charger() {
      // L'invité lit la route PUBLIQUE des niveaux (aucune session derrière),
      // et garde tout en mémoire : l'aventure qu'il avance, ses options.
      if (this.invite) {
        return fetch('/api/jamajama/niveaux')
          .then((r) => r.json())
          .then((d) => {
            if (!d || !d.ok) throw new Error((d && d.error) || 'niveaux');
            this.packs = packsDeLInvite(d.packs);
            this.tournoi = Array.isArray(d.tournoi) ? d.tournoi : [];
            this.pret = true;
            return this;
          });
      }
      if (!this.sid) {
        // Hors du site : les tutoriels gravés dans le SWF, sans enregistrement.
        this.packs = [{ titre: 'Tutoriaux', total: -1, niveaux: [] }];
        this.pret = true;
        return Promise.resolve(this);
      }
      return fetch('/api/jamajama/donnees?sid=' + encodeURIComponent(this.sid),
        { cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => {
          if (!d.ok) throw new Error(d.error || 'donnees');
          this.user = d.user;
          this.packs = d.packs;
          this.tournoi = d.tournoi;
          this.aventure = new AventureData(d.aventure);
          this.options = new Options(d.options);
          this.pret = true;
          return this;
        });
    }
    sauverAventure() {
      if (!this.sid || !this.aventure.modified()) return Promise.resolve({ ok: true });
      const dt = this.aventure.dump();
      return fetch('/api/jamajama/aventure', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sid: this.sid, dt }),
      }).then((r) => r.json()).catch(() => ({ ok: false }));
    }
    sauverOptions() {
      if (!this.sid) return Promise.resolve({ ok: true });
      return fetch('/api/jamajama/options', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sid: this.sid, p: this.options.dump() }),
      }).then((r) => r.json()).catch(() => ({ ok: false }));
    }
    /**
     * La partie finie part au serveur avec son replay ; lui seul juge.
     * source : {type:'aventure', pack, niveau} ou {type:'tournoi', id}.
     */
    envoyerScore(source, mouvements) {
      // Une partie d'ESSAI (le test ou la validation d'un niveau de l'éditeur)
      // ne part pas au classement — game.TestState et game.ValidateState
      // n'appelaient pas SaveScore non plus. L'état d'essai reçoit les
      // mouvements, et décide seul de la suite (cf. EtatEssai, edition.js).
      if (source.type === 'essai') {
        if (source.surFin) source.surFin(mouvements);
        return Promise.resolve({ ok: true, essai: true });
      }
      if (!this.sid) return Promise.resolve({ ok: false, horsLigne: true });
      const corps = { sid: this.sid, source: source.type, mouvements };
      if (source.type === 'tournoi') corps.id = source.id;
      else { corps.pack = source.pack; corps.niveau = source.niveau; }
      return fetch('/api/jamajama/score', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps),
      }).then((r) => r.json())
        .then((d) => {
          // Les statuts du tournoi vivent côté serveur : on garde l'écho
          // pour que la liste se rafraîchisse sans recharger.
          if (d && d.ok && source.type === 'tournoi' && d.statut) {
            const t = this.tournoi.find((x) => x.id === source.id);
            if (t) t.moi = d.statut;
          }
          return d;
        })
        .catch(() => ({ ok: false }));
    }
    // ── le MODE ÉDITION : les cases du joueur (slotList, slotSave…) ──
    _poster(chemin, corps) {
      if (!this.sid) return Promise.resolve({ ok: false, error: 'horsLigne' });
      return fetch(chemin, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ sid: this.sid }, corps)),
      }).then((r) => r.json()).catch(() => ({ ok: false, error: 'reseau' }));
    }
    listeEdition() {
      if (!this.sid) return Promise.resolve({ ok: true, cases: 0, niveaux: [] });
      return fetch('/api/jamajama/edition?sid=' + encodeURIComponent(this.sid), { cache: 'no-store' })
        .then((r) => r.json()).catch(() => ({ ok: false, error: 'reseau' }));
    }
    /** niveau : un R.Level, avec son id (−1 pour une case neuve) et son titre. */
    sauverNiveau(niveau) {
      return this._poster('/api/jamajama/edition/sauver', {
        id: niveau.id > 0 ? niveau.id : null, titre: niveau.title, contenu: niveau.dump(),
      });
    }
    renommerNiveau(id, titre) {
      return this._poster('/api/jamajama/edition/renommer', { id, titre });
    }
    supprimerNiveau(id) {
      return this._poster('/api/jamajama/edition/supprimer', { id });
    }
    /** La partie gagnée par l'auteur part avec le niveau ; le serveur rejoue. */
    validerNiveau(niveau, mouvements) {
      return this._poster('/api/jamajama/edition/valider', {
        id: niveau.id > 0 ? niveau.id : null, titre: niveau.title, contenu: niveau.dump(), mouvements,
      }).then((d) => {
        // Le niveau entre au tournoi tout de suite, sans recharger le jeu.
        if (d && d.ok && d.tournoi && !this.tournoi.some((t) => t.id === d.tournoi.id)) {
          this.tournoi.push(d.tournoi);
        }
        return d;
      });
    }
    /** Les statistiques (listStats) : mode P, C, L ou O ; page depuis 0. */
    statistiques(mode, page) {
      if (!this.sid) return Promise.resolve({ ok: true, total: 0, lignes: [] });
      return fetch('/api/jamajama/stats?sid=' + encodeURIComponent(this.sid)
        + '&mode=' + encodeURIComponent(mode) + '&page=' + (page | 0), { cache: 'no-store' })
        .then((r) => r.json()).catch(() => ({ ok: false, error: 'reseau' }));
    }
    /** Où en est le joueur, picto par picto (pictos.js). */
    pictos() {
      if (!this.sid) return Promise.resolve({ ok: false, error: 'horsLigne' });
      const langue = window.FPI18n && window.FPI18n.langue === 'en' ? 'en' : 'fr';
      return fetch('/api/jamajama/pictos?sid=' + encodeURIComponent(this.sid) + '&lang=' + langue, { cache: 'no-store' })
        .then((r) => r.json()).catch(() => ({ ok: false, error: 'reseau' }));
    }

    niveauAventure(pack, indice) {
      const p = this.packs[pack];
      const n = p && p.niveaux[indice];
      return n ? R.Level.depuisChaine(n.contenu) : null;
    }

    /**
     * Les packs OUVERTS, dans l'ordre — la règle d'AdventureSetLevels.
     *
     * Le pack courant est toujours de la partie ; on passe au suivant si son
     * `total` est négatif (« le suivant est toujours accessible ») ou si l'on
     * a fini le niveau total-1. Le premier pack qui bloque ferme la liste,
     * de sorte que les indices restent ceux de levels.xml.
     */
    packsOuverts() {
      // L'invité a la version complète : tous les packs qui ont de quoi jouer.
      if (this.invite) return this.packs.slice();
      const ouverts = [];
      for (let i = 0; i < this.packs.length; i++) {
        ouverts.push(this.packs[i]);
        const total = Number(this.packs[i].total);
        if (total >= 0 && !this.aventure.hasCompletedLevel(i, total - 1)) break;
      }
      return ouverts;
    }
  }

  window.JamaPlateforme = { Plateforme, AventureData, Options, packsDeLInvite };
})();

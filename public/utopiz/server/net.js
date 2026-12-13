//
// UTOPIZ en ligne — le pont réseau (la « cervelle » côté serveur).
//
// Le modèle de Frutisnake et de Frutibandas : ce module possède le salon, les
// parties en cours et leur horloge, et traduit chaque action d'un client en
// une liste de messages { to:[usernames], xml } que le transport (server.js)
// enverra. Aucune socket ici → entièrement testable. L'identité d'un joueur =
// son username.
//
// Protocole (XML sur le WebSocket du chat, balise <uz>) :
//   client → serveur : <uz a="hello|list|seek|cancel|challenge|plan|part|ping" …/>
//   serveur → client : <uz e="lobby|start|pret|manche|end|err|pong" …> … </uz>
//
// CE QUI EST PROPRE À UTOPIZ : LE SECRET. Les deux joueurs préparent leur
// coup en même temps, et aucun ne doit voir celui de l'autre avant d'avoir
// rendu le sien. Le serveur GARDE donc chaque plan (`plan`) et n'en dit que
// « untel est prêt » (`pret`) ; quand il a les deux — ou que l'horloge de la
// manche sonne —, il résout avec le moteur (engine.js) et dévoile les deux
// d'un coup (`manche`). Les écrans rejouent la manche avec le même moteur :
// rien n'y est tiré au sort. L'état d'après voyage aussi, pour vérification.
//
// L'HORLOGE. Une manche laisse `dureePlan` pour préparer son coup — comptée
// APRÈS le temps que la manche précédente met à se jouer à l'écran
// (engine.dureeDeResolution), plus une marge pour le réseau. Un plan qui
// n'est pas arrivé à l'échéance vaut « je passe » : la partie ne s'arrête
// pas pour un joueur lent.
//
// LA COUPURE. Un téléphone qui passe en arrière-plan ferme sa socket ; ce
// n'est pas un abandon. Un joueur parti en pleine partie a `grace` pour
// revenir (ses manches passent à l'échéance) : à son retour, `hello` lui
// rend l'état entier. Passé ce délai, il perd par forfait.
//
// PAS DE NOTE. Une partie entre deux joueurs ne compte pour aucun classement
// (ni Elo ni Challenge) : celui d'Utopiz est le DÉFI DU JOUR contre le robot,
// que server.js tient à part (/api/utopiz/defi/…). Pas de robot ici non plus.
//
(function (root, factory) {
  var E = (typeof require !== "undefined") ? require("../engine.js") : (root.Utopiz && root.Utopiz.engine);
  // Le salon est celui du Battle de Frutisnake : un duel, une file d'attente,
  // des défis — de la logique pure, sans rien de propre aux serpents.
  var L = (typeof require !== "undefined") ? require("../../snake3/server/lobby.js") : (root.SnakeBattle && root.SnakeBattle.lobby);
  var api = factory(E, L);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.Utopiz = root.Utopiz || {}).net = api;
})(typeof self !== "undefined" ? self : this, function (E, L) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // opts : { clock?, dureePlan?, marge?, grace?, onMatchForming?, onResult? }
  function UtopizNet(opts) {
    opts = opts || {};
    this.lobby = new L.SnakeLobby();
    this.sessions = {};                 // gameId → la partie (voir _startSession)
    this.names = {};                    // username → nom affiché
    this.bouilles = {};                 // username → frutibouille
    this.absents = {};                  // username → l'heure où sa socket est tombée
    this.clock = opts.clock || function () { return Date.now(); };
    this.dureePlan = opts.dureePlan || 40000;    // préparer son coup
    this.marge = opts.marge === undefined ? 2500 : opts.marge;   // le réseau, l'écran qui finit de jouer
    this.grace = opts.grace || 45000;            // revenir après une coupure
    // onMatchForming(joueurs) : l'hôte allume le voyant de jeu de chacun ;
    // { ok:false, blocked:[…] } refuserait la partie (jeu fermé…).
    this.onMatchForming = opts.onMatchForming || null;
    this.onResult = opts.onResult || function () {};
  }

  // ── Sérialisation ──────────────────────────────────────────────────────────
  UtopizNet.prototype._lobbyXml = function () {
    var self = this;
    var players = this.lobby.listPlayers().map(function (p) {
      return '<pl u="' + esc(p.id) + '" n="' + esc(p.name || p.id) + '" s="' + esc(p.status) +
        '" f="' + esc(self.bouilles[p.id] || "") + '"/>';
    }).join("");
    return '<uz e="lobby">' + players + "</uz>";
  };
  UtopizNet.prototype._lobbyBroadcast = function () {
    var to = this.lobby.listPlayers().map(function (p) { return p.id; });
    return to.length ? [{ to: to, xml: this._lobbyXml() }] : [];
  };
  UtopizNet.prototype._err = function (username, code) {
    return { to: [username], xml: '<uz e="err" m="' + esc(code) + '"/>' };
  };
  UtopizNet.prototype._ids = function (sess) { return sess.players.map(function (p) { return p.id; }); };
  UtopizNet.prototype._rang = function (sess, username) {
    return sess.players[0].id === username ? 0 : (sess.players[1].id === username ? 1 : -1);
  };

  // L'état ENTIER, pour un joueur : au départ, et à son retour après une
  // coupure. `me` : son numéro ; `d` : ce qu'il lui reste pour préparer son
  // coup ; `r0`/`r1` : qui est déjà prêt ; `p` : son propre plan s'il l'a
  // rendu (jamais celui de l'autre).
  UtopizNet.prototype._startXml = function (sess, j) {
    var reste = Math.max(0, Math.min(this.dureePlan, sess.echeance - this.marge - this.clock()));
    var pls = sess.players.map(function (p) {
      return '<p u="' + esc(p.id) + '" n="' + esc(p.name) + '" f="' + esc(p.fb || "") + '"/>';
    }).join("");
    return '<uz e="start" g="' + esc(sess.id) + '" me="' + j + '" st="' + esc(E.etatEnTexte(sess.etat)) +
      '" d="' + Math.round(reste) + '" r0="' + (sess.plans[0] ? 1 : 0) + '" r1="' + (sess.plans[1] ? 1 : 0) + '"' +
      (sess.plans[j] ? ' p="' + esc(E.planEnTexte(sess.plans[j])) + '"' : "") + ">" + pls + "</uz>";
  };

  // ── Le départ d'une partie ────────────────────────────────────────────────
  UtopizNet.prototype._startSession = function (game) {
    var self = this;
    if (this.onMatchForming) {
      var chk;
      try { chk = this.onMatchForming(game.players.slice()); } catch (e) { chk = null; }
      if (chk && chk.ok === false) {
        this.lobby.endGame(game.id);
        var blocked = (chk.blocked && chk.blocked.length) ? chk.blocked : game.players;
        return game.players.map(function (uid) {
          return { to: [uid], xml: '<uz e="err" m="' + (blocked.indexOf(uid) >= 0 ? "refus" : "opp-refus") + '"/>' };
        });
      }
    }
    var sess = {
      id: game.id,
      players: game.players.map(function (uid) { return { id: uid, name: self.names[uid] || uid, fb: self.bouilles[uid] || "" }; }),
      etat: E.nouvellePartie(),
      plans: [null, null],            // le plan rendu par chacun pour la manche en cours
      echeance: this.clock() + this.dureePlan + this.marge,
      ended: false, winner: null, endReason: "",
    };
    this.sessions[game.id] = sess;
    return sess.players.map(function (p, j) { return { to: [p.id], xml: self._startXml(sess, j) }; });
  };

  UtopizNet.prototype._sessionOf = function (username) {
    var p = this.lobby.getPlayer(username);
    if (!p || !p.gameId) return null;
    return this.sessions[p.gameId] || null;
  };
  // Ce joueur a-t-il une partie qui l'attend ? (L'hôte le dit à la page qui
  // s'ouvre : après un rechargement, elle rouvre le salon d'elle-même et
  // retrouve sa partie au lieu de laisser le joueur devant le menu.)
  UtopizNet.prototype.enPartie = function (username) {
    var sess = this._sessionOf(username);
    return !!(sess && !sess.ended);
  };

  // ── La manche : les deux plans sont là (ou l'heure a sonné) ───────────────
  UtopizNet.prototype._resoudre = function (sess) {
    var plans = [sess.plans[0] || [], sess.plans[1] || []];
    var jouee = sess.etat.manche;
    var r = E.resoudre(sess.etat, plans);
    sess.etat = r.etat;
    sess.plans = [null, null];
    sess.echeance = this.clock() + E.dureeDeResolution(r.evenements) + this.dureePlan + this.marge;
    var out = [{ to: this._ids(sess), xml: '<uz e="manche" g="' + esc(sess.id) + '" n="' + jouee +
      '" p0="' + esc(E.planEnTexte(plans[0])) + '" p1="' + esc(E.planEnTexte(plans[1])) +
      '" st="' + esc(E.etatEnTexte(sess.etat)) + '" d="' + this.dureePlan + '"/>' }];
    if (sess.etat.finie) {
      var fin = r.evenements.filter(function (e) { return e.e === "fin"; })[0];
      out = out.concat(this._conclure(sess, sess.etat.gagnant, fin ? fin.raison : "hauteur"));
    }
    return out;
  };

  // Conclut : l'annonce, le hook de l'hôte, le salon libéré.
  UtopizNet.prototype._conclure = function (sess, gagnant, raison) {
    var self = this;
    sess.ended = true; sess.winner = gagnant; sess.endReason = raison;
    var out = [{ to: this._ids(sess), xml: '<uz e="end" g="' + esc(sess.id) + '" w="' + gagnant + '" r="' + esc(raison) +
      '" st="' + esc(E.etatEnTexte(sess.etat)) + '"/>' }];
    try { this.onResult(sess, gagnant, raison); } catch (e) { /* la partie prime */ }
    this.lobby.endGame(sess.id);
    delete this.sessions[sess.id];
    // Un joueur qui n'est jamais revenu quitte le salon avec sa partie.
    sess.players.forEach(function (p) {
      if (self.absents[p.id] !== undefined) { delete self.absents[p.id]; self.lobby.removePlayer(p.id); }
    });
    return out.concat(this._lobbyBroadcast());
  };
  UtopizNet.prototype._forfait = function (sess, username, raison) {
    var j = this._rang(sess, username);
    var r = E.abandonner(sess.etat, j, raison);
    sess.etat = r.etat;
    return this._conclure(sess, 1 - j, raison);
  };

  // ── Dispatch d'une action client ────────────────────────────────────────────
  UtopizNet.prototype.handle = function (username, attrs) {
    attrs = attrs || {};
    var a = attrs.a, r, sess;
    switch (a) {
      case "hello": {
        this.names[username] = attrs.n || username;
        if (attrs.f) this.bouilles[username] = attrs.f;
        delete this.absents[username];              // de retour
        this.lobby.addPlayer(username, this.names[username]);
        var out = this._lobbyBroadcast();
        sess = this._sessionOf(username);
        if (sess && !sess.ended) out.push({ to: [username], xml: this._startXml(sess, this._rang(sess, username)) });
        return out;
      }

      case "list":
        return [{ to: [username], xml: this._lobbyXml() }];

      case "seek":
        r = this.lobby.seek(username);
        if (!r.ok) return [this._err(username, r.error)];
        if (r.started) return this._startSession(r.game).concat(this._lobbyBroadcast());
        return this._lobbyBroadcast();

      case "cancel":
        r = this.lobby.cancel(username);
        return r.ok ? this._lobbyBroadcast() : [this._err(username, r.error)];

      case "challenge": {
        r = this.lobby.challenge(username, attrs.u);
        if (!r.ok) return [this._err(username, r.error)];
        return this._startSession(r.game).concat(this._lobbyBroadcast());
      }

      // LE PLAN DE LA MANCHE. `n` : la manche pour laquelle il est fait (un
      // plan en retard, arrivé après l'échéance, ne compte pas pour la
      // suivante). Un plan ne se reprend pas. Un plan que le moteur refuse
      // (trop d'actions, pas assez de jetons…) vaut « je passe » — l'écran ne
      // permet pas d'en composer un, seul un client trafiqué en envoie.
      case "plan": {
        sess = this._sessionOf(username);
        if (!sess || sess.ended) return [this._err(username, "not-in-game")];
        var j = this._rang(sess, username);
        if (Number(attrs.n) !== sess.etat.manche || sess.plans[j]) return [];
        var v = E.validerPlan(sess.etat, j, E.planDepuisTexte(attrs.p));
        sess.plans[j] = v.ok ? v.plan : [];
        var msgs = [{ to: this._ids(sess), xml: '<uz e="pret" j="' + j + '"/>' }];
        if (sess.plans[0] && sess.plans[1]) msgs = msgs.concat(this._resoudre(sess));
        return msgs;
      }

      case "part": {
        sess = this._sessionOf(username);
        if (sess && !sess.ended) return this._forfait(sess, username, "abandon");
        this.lobby.partGame(username);
        return this._lobbyBroadcast();
      }

      case "ping":
        return [{ to: [username], xml: '<uz e="pong" t="' + esc(attrs.t || "") + '" st="' + this.clock() + '"/>' }];

      default:
        return [this._err(username, "unknown-action")];
    }
  };

  // Déconnexion : en pleine partie, le joueur a `grace` pour revenir ; sinon
  // il quitte le salon tout de suite.
  UtopizNet.prototype.onDisconnect = function (username) {
    var sess = this._sessionOf(username);
    if (sess && !sess.ended) { this.absents[username] = this.clock(); return []; }
    delete this.absents[username];
    var rm = this.lobby.removePlayer(username);
    return (rm && rm.ok) ? this._lobbyBroadcast() : [];
  };

  // ── Le tick (une fois par seconde suffit) : les échéances, les absents ────
  UtopizNet.prototype.tick = function (now) {
    if (now === undefined) now = this.clock();
    var out = [], self = this;
    // Les absents qui ne sont pas revenus : forfait.
    Object.keys(this.absents).forEach(function (u) {
      if (now - self.absents[u] < self.grace) return;
      var sess = self._sessionOf(u);
      if (sess && !sess.ended) out = out.concat(self._forfait(sess, u, "deconnexion"));
      else { delete self.absents[u]; self.lobby.removePlayer(u); out = out.concat(self._lobbyBroadcast()); }
    });
    // Les manches dont l'heure a sonné : ce qui n'est pas rendu vaut « je passe ».
    Object.keys(this.sessions).forEach(function (id) {
      var sess = self.sessions[id];
      if (!sess || sess.ended || now < sess.echeance) return;
      out = out.concat(self._resoudre(sess));
    });
    return out;
  };

  return { UtopizNet: UtopizNet };
});

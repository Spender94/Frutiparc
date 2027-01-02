const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('render.com')
    ? { rejectUnauthorized: false }
    : undefined,
  connectionTimeoutMillis: 5000,
  query_timeout: 5000,
});

// pg pool emits 'error' on background failures (e.g. idle client lost,
// network hiccup, server restart). We log loudly so Render's logs show
// the issue, and we increment a counter; if errors burst above a
// sensible threshold we exit the process so Render's supervisor
// restarts us with a fresh pool, rather than serving requests against
// a wedged connection set.
let _poolErrorBurst = 0;
let _poolErrorBurstStart = 0;
const POOL_ERROR_BURST_WINDOW_MS = 60 * 1000; // 1 min
const POOL_ERROR_BURST_MAX = 10;
pool.on('error', (err) => {
  const msg = (err && err.message) ? err.message : String(err);
  console.error('[DB] Unexpected pool error: ' + msg);
  const now = Date.now();
  if (now - _poolErrorBurstStart > POOL_ERROR_BURST_WINDOW_MS) {
    _poolErrorBurstStart = now;
    _poolErrorBurst = 0;
  }
  if (++_poolErrorBurst >= POOL_ERROR_BURST_MAX) {
    console.error('[DB] Pool error burst: ' + _poolErrorBurst + ' errors in ' +
      Math.round((now - _poolErrorBurstStart) / 1000) + 's — exiting so the supervisor can restart with a fresh pool');
    // Defer the exit one tick so the current log line flushes.
    setTimeout(() => process.exit(1), 100);
  }
});

async function initSchema() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id               SERIAL PRIMARY KEY,
        username         TEXT UNIQUE NOT NULL,
        password         TEXT NOT NULL,
        xp               INTEGER DEFAULT 1,
        kikooz           INTEGER DEFAULT 200,
        fbouille         TEXT DEFAULT '000000010000000000000000',
        gender           TEXT DEFAULT 'M',
        birthday         DATE DEFAULT '1990-05-15',
        country          TEXT DEFAULT 'FR',
        region           TEXT DEFAULT 'IDF',
        prefs            TEXT DEFAULT '',
        is_moderator     BOOLEAN DEFAULT false,
        needs_bouille    BOOLEAN DEFAULT false,
        first_name       TEXT DEFAULT '',
        last_name        TEXT DEFAULT '',
        last_name_public TEXT DEFAULT 'Y',
        real_job         TEXT DEFAULT '',
        city             TEXT DEFAULT '',
        country_index    TEXT DEFAULT '1',
        region_index     TEXT DEFAULT '1',
        department_index TEXT DEFAULT '1',
        site_url         TEXT DEFAULT '',
        comment          TEXT DEFAULT '',
        created_at       TIMESTAMPTZ DEFAULT now(),
        updated_at       TIMESTAMPTZ DEFAULT now()
      );

      -- Profile columns added after initial schema
      DO $$ BEGIN
        ALTER TABLE users ALTER COLUMN xp SET DEFAULT 1;
        -- La dotation d'inscription (server.js, KIKOOZ_INSCRIPTION) : c'est la
        -- base qui la pose, createUser ne cite pas la colonne. Les comptes
        -- déjà créés gardent leur solde — un DEFAULT ne touche que les
        -- insertions à venir.
        ALTER TABLE users ALTER COLUMN kikooz SET DEFAULT 200;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name_public TEXT DEFAULT 'Y';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS real_job TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS city TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS country_index TEXT DEFAULT '1';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS region_index TEXT DEFAULT '1';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS department_index TEXT DEFAULT '1';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS site_url TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS comment TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT DEFAULT NULL;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS fruti_sign INTEGER DEFAULT -1;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS fruti_sign_b INTEGER DEFAULT -1;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS frutijob TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS is_animator BOOLEAN DEFAULT false;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ;
        -- Jour (clé YYYY-MM-DD, fuseau Paris) où le bonus XP de connexion
        -- quotidienne a été versé pour la dernière fois. Stocké en base (≠ disque
        -- éphémère) pour qu'un redémarrage du serveur ne re-verse PAS le bonus à
        -- chaque reconnexion.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_xp_day TEXT DEFAULT '';
        -- Récompense de connexion quotidienne (kikooz). daily_kikooz_day = jour
        -- (clé YYYY-MM-DD, fuseau Paris) où la récompense a été versée pour la
        -- dernière fois ; daily_streak = nombre de jours consécutifs de connexion.
        -- Stockés en base (≠ disque éphémère) pour survivre aux redémarrages.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_kikooz_day TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_streak INTEGER DEFAULT 0;
        -- Gaspard a souhaité la bienvenue (et versé ses kikooz) : une fois pour toutes.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS gaspard_accueil_at TIMESTAMPTZ;
        -- Compteur de « FD » (disquettes de partie challenge) : JSON
        -- { d:'YYYY-MM-DD', g:{ <jeu>:{ u:parties utilisées, b:FD achetés } } }.
        -- Remis à zéro chaque jour (via la clé d). Stocké en base pour survivre aux
        -- redémarrages : un reboot ne rend pas des FD gratuits ni ne perd les FD payés.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS fd_state TEXT DEFAULT NULL;
        -- Feutres spéciaux possédés (achat boutique), JSON : ["mc", ...]. Les 17
        -- feutres d'origine restent offerts par défaut (hors de cette liste).
        ALTER TABLE users ADD COLUMN IF NOT EXISTS owned_feutres TEXT DEFAULT NULL;
        -- Options de jeu achetées en boutique (rubrique « Packs »), JSON :
        -- ["snake3Hud", ...]. Une option est un confort de jeu permanent, activé
        -- dès l'achat ; distinct des feutres (cosmétique de chat).
        ALTER TABLE users ADD COLUMN IF NOT EXISTS owned_features TEXT DEFAULT NULL;
        -- Combien de cadeaux Père Melin a déjà remis à ce joueur (tous passages
        -- confondus) : le meneur le voit à côté du nom, pour gâter équitablement.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS pere_melin_cadeaux INTEGER NOT NULL DEFAULT 0;
        -- Ce que le joueur a POSÉ SUR SON BUREAU — disques et contacts — dans
        -- l'ordre où il les y a mis, JSON : [{u:"grapiz1",t:"disc"}, …]. Le
        -- bureau du portail d'origine était un dossier comme un autre : on y
        -- déposait ses disques et ses Frutiz, et on les y retrouvait à la
        -- connexion suivante. Sans cette colonne, la copie déposée cohabitait
        -- avec l'original du catalogue (le disque semblait dupliqué) et
        -- disparaissait au rechargement.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS desktop_items TEXT DEFAULT NULL;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT DEFAULT NULL;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_until TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_by TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_reason TEXT DEFAULT '';
        -- Rôle admin par compte (accès partiel à /admin). NULL = aucun accès admin.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_role TEXT DEFAULT NULL;
        -- Signature de forum (BBCode) affichée à la fin de tous les posts de l'auteur.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS forum_signature TEXT DEFAULT '';
        -- Les pseudos que le joueur portait sur le Frutiparc d'époque, tels
        -- qu'il les déclare sur sa fiche (« Kiwi2005, Pomme »). Facultatif.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS anciens_pseudos TEXT DEFAULT '';
        -- needs_bouille now means strictly "an admin asked this user to redo
        -- their bouille". First-time setup is handled separately (the onident
        -- gate opens the editor while the user still has the default bouille),
        -- so the column must default OFF — a true-by-default re-opened the
        -- editbouille editor on every login.
        ALTER TABLE users ALTER COLUMN needs_bouille SET DEFAULT false;
        -- ── Parrainage ──────────────────────────────────────────────────────
        -- referred_by : pseudo (lowercase) du parrain ; register_ip / device_token
        -- servent à détecter le multi-compte ; referral_state suit le cycle
        -- pending → rewarded | suspect | rejected (récompense débloquée au niveau 2).
        ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by TEXT DEFAULT NULL;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_at TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS register_ip TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS device_token TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_state TEXT DEFAULT 'none';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_flag TEXT DEFAULT '';
        -- LA BOUILLE PRINCIPALE — celle qu'on retrouve en retirant une
        -- incarnation. La colonne fbouille porte ce que le joueur MONTRE ;
        -- quand c'est une incarnation (une autre bouille qu'il a achetée et
        -- qu'il enfile), la sienne serait perdue au premier rechargement. On
        -- la garde ici, mise à jour chaque fois qu'il montre sa propre tête.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS fbouille_base TEXT DEFAULT '';
        CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users(referred_by);
      EXCEPTION WHEN OTHERS THEN NULL;
      END $$;

      -- ── RGPD ──────────────────────────────────────────────────────────────
      -- Un bloc À PART : le précédent avale ses erreurs d'un seul tenant, et
      -- ces colonnes-ci ne doivent dépendre de rien.
      DO $$ BEGIN
        -- Le joueur a demandé la suppression de son compte : la date de la
        -- demande. Sept jours plus tard, le balayage efface pour de bon ; une
        -- reconnexion entre-temps annule (et remet la colonne à NULL).
        ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ;
        -- Quand le jeton d'appareil a été posé : il ne vit que six mois.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS device_token_at TIMESTAMPTZ;
        -- Le compte est inactif depuis longtemps et le joueur en a été averti
        -- par e-mail : la date du préavis. L'effacement attend trente jours.
        ALTER TABLE users ADD COLUMN IF NOT EXISTS inactivity_warned_at TIMESTAMPTZ;
        -- La langue du joueur (« fr », « en ») : celle du site, des jeux, et des
        -- répliques des PNJ qu'il reçoit (voir public/js/i18n.js).
        ALTER TABLE users ADD COLUMN IF NOT EXISTS lang TEXT DEFAULT 'fr';
        -- La Pépinière : le joueur ne veut plus être prévenu de ce que
        -- deviennent ses pépins (la case à droite des onglets).
        ALTER TABLE users ADD COLUMN IF NOT EXISTS pepins_muet BOOLEAN NOT NULL DEFAULT FALSE;
        -- Une date de naissance INVENTÉE (1990-05-15) était posée d'office sur
        -- chaque compte : tout le monde avait « 36 ans » sur sa fiche sans
        -- l'avoir jamais dit. Elle est facultative et se renseigne dans la
        -- fiche ; un compte qui n'en a pas n'en a pas.
        ALTER TABLE users ALTER COLUMN birthday DROP DEFAULT;
      EXCEPTION WHEN OTHERS THEN NULL;
      END $$;

      CREATE TABLE IF NOT EXISTS sessions (
        sid         TEXT PRIMARY KEY,
        user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
        created_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Usernames of deleted accounts. They stay reserved so a deleted user
      -- can't recreate an account under the same pseudo (which would also let
      -- them inherit the old account's forum posts, keyed by username).
      CREATE TABLE IF NOT EXISTS deleted_usernames (
        username    TEXT PRIMARY KEY,
        deleted_by  TEXT DEFAULT '',
        deleted_at  TIMESTAMPTZ DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS user_items (
        user_id   INTEGER REFERENCES users(id) ON DELETE CASCADE,
        item_id   INTEGER NOT NULL,
        PRIMARY KEY (user_id, item_id)
      );

      CREATE TABLE IF NOT EXISTS scores (
        user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
        ranking_id  TEXT NOT NULL,
        score       BIGINT NOT NULL,
        data        TEXT DEFAULT '',
        updated_at  TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, ranking_id)
      );

      CREATE INDEX IF NOT EXISTS idx_scores_ranking ON scores(ranking_id, score);

      CREATE TABLE IF NOT EXISTS fruti_slots (
        user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
        game       TEXT NOT NULL,
        slot_id    SMALLINT NOT NULL,
        data       TEXT DEFAULT '',
        updated_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, game, slot_id)
      );

      CREATE TABLE IF NOT EXISTS user_accessories (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
        acc_id     TEXT NOT NULL,
        shop_id    INTEGER,
        name       TEXT DEFAULT '',
        value      TEXT DEFAULT '',
        quantity   TEXT DEFAULT '',
        price      TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS idx_user_accessories_user ON user_accessories(user_id);

      CREATE TABLE IF NOT EXISTS user_game_items (
        user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
        item_name  TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, item_name)
      );

      CREATE TABLE IF NOT EXISTS contacts (
        user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
        contact_name TEXT NOT NULL,
        folder       TEXT DEFAULT 'mycontact',
        created_at   TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, contact_name)
      );

      CREATE TABLE IF NOT EXISTS blacklist (
        user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
        blocked_name TEXT NOT NULL,
        created_at   TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, blocked_name)
      );

      CREATE TABLE IF NOT EXISTS contact_folders (
        user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
        folder_uid  TEXT NOT NULL,
        folder_name TEXT NOT NULL,
        created_at  TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, folder_uid)
      );

      CREATE TABLE IF NOT EXISTS user_logs (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
        log_type   TEXT NOT NULL,
        entry_type INTEGER DEFAULT 1,
        content    TEXT DEFAULT '',
        is_new     BOOLEAN DEFAULT false,
        created_at TIMESTAMPTZ DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS idx_user_logs_user ON user_logs(user_id, log_type, created_at DESC);
      -- L'entrée dans la langue de chacun : \`content\` reste le texte FRANÇAIS
      -- (le bureau Flash, les recherches par contenu) ; une entrée faite d'un
      -- gabarit range aussi sa clé et ses paramètres, et se refait dans la
      -- langue du lecteur. Les anciennes lignes, sans clé, restent en français.
      ALTER TABLE user_logs ADD COLUMN IF NOT EXISTS msg_key TEXT NULL;
      ALTER TABLE user_logs ADD COLUMN IF NOT EXISTS msg_params JSONB NULL;

      CREATE TABLE IF NOT EXISTS challenge_medals (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
        username    TEXT NOT NULL,
        ranking_id  TEXT NOT NULL,
        game        TEXT NOT NULL,
        rank        SMALLINT NOT NULL,
        medal       TEXT NOT NULL,
        awarded_day TEXT NOT NULL,
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_challenge_medals_user ON challenge_medals(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_challenge_medals_day ON challenge_medals(awarded_day);
      DELETE FROM challenge_medals a USING challenge_medals b
        WHERE a.id < b.id
          AND a.username = b.username
          AND a.ranking_id = b.ranking_id
          AND a.awarded_day = b.awarded_day;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_challenge_medals_user_rk_day
        ON challenge_medals(username, ranking_id, awarded_day);

      CREATE TABLE IF NOT EXISTS challenge_score_archive (
        id          SERIAL PRIMARY KEY,
        day_key     TEXT NOT NULL,
        ranking_id  TEXT NOT NULL,
        username    TEXT NOT NULL,
        score       BIGINT NOT NULL,
        data        TEXT DEFAULT '',
        updated_at  TIMESTAMPTZ,
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      ALTER TABLE challenge_score_archive ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
      CREATE INDEX IF NOT EXISTS idx_challenge_archive_day ON challenge_score_archive(day_key, ranking_id);
      DELETE FROM challenge_score_archive a USING challenge_score_archive b
        WHERE a.id < b.id
          AND a.day_key = b.day_key
          AND a.ranking_id = b.ranking_id
          AND a.username = b.username;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_challenge_archive_day_rk_user
        ON challenge_score_archive(day_key, ranking_id, username);

      CREATE TABLE IF NOT EXISTS shop_packs (
        id          INTEGER PRIMARY KEY,
        name        TEXT NOT NULL,
        category    TEXT DEFAULT 'Accessoires',
        price       INTEGER DEFAULT 0,
        description TEXT DEFAULT '',
        suffix9     TEXT NOT NULL,
        comment     TEXT DEFAULT '',
        wallpaper_id TEXT DEFAULT NULL,
        picto       TEXT DEFAULT NULL,
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS wallpaper_id TEXT DEFAULT NULL;
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS picto TEXT DEFAULT NULL;
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS disabled BOOLEAN DEFAULT FALSE;
      -- L'AUTEUR d'un article : le pseudo du joueur qui a dessiné l'accessoire
      -- (une variante publiée depuis l'atelier). C'est lui qui touche la
      -- commission à chaque vente, et c'est ce qui range l'article au rayon
      -- « Accessoires maison ». Vide pour les accessoires d'époque.
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS auteur TEXT DEFAULT '';
      -- LA PAIRE D'IRIS d'une incarnation : la clé d'une paire récoltée
      -- (public/fbouille/prunelles.json). Un article du rayon « Incarnations »
      -- ne se pose pas au bout de la chaîne d'état comme un accessoire — il
      -- remplace les caractères 4-5 —, et c'est cette clé qui dit laquelle.
      -- Vide pour tout le reste du catalogue.
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS prunelle TEXT DEFAULT '';
      -- LA TEINTE DU MAQUILLAGE D'EGERIE (public/fbouille/maquillage-egerie.json) :
      -- un article qui remplace les yeux et la bouche de bloc, comme la
      -- prunelle remplace l'iris. Vide pour tout le reste.
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS maquillage TEXT DEFAULT '';
      -- UNE BOUILLE ENTIÈRE (Egerie) : la chaîne d'état de 24 caractères
      -- qu'un article d'incarnation d'époque met à l'inventaire telle quelle.
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS incarnation TEXT DEFAULT '';
      -- L'ANGLAIS D'UN ARTICLE, facultatif : ce que la boutique du light montre
      -- à un joueur anglophone (vide : le français, ou le dictionnaire pour un
      -- article livré avec le code). Le nom français reste l'identifiant.
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS name_en TEXT DEFAULT '';
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS description_en TEXT DEFAULT '';
      ALTER TABLE shop_packs ADD COLUMN IF NOT EXISTS comment_en TEXT DEFAULT '';

      -- LES REVENTES. Un joueur rend un accessoire à la boutique contre la
      -- moitié de ce qu'il l'a payé — ou trente kikooz s'il l'a reçu. Une
      -- ligne par revente ; comparée aux achats du même article, elle dit si
      -- l'exemplaire qu'il détient encore a été acheté ou offert.
      CREATE TABLE IF NOT EXISTS shop_sales (
        id          SERIAL PRIMARY KEY,
        username    TEXT NOT NULL,
        pack_id     INTEGER,
        pack_name   TEXT,
        price       INTEGER,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_shop_sales_user ON shop_sales(LOWER(username), pack_id);

      -- Notifications push (Web Push, appli mobile /light). Un abonnement par
      -- APPAREIL : l'endpoint est l'adresse que le navigateur a donnée, unique
      -- par construction. Un joueur peut en avoir plusieurs (téléphone +
      -- tablette) ; un endpoint mort (410 au moment d'envoyer) est supprimé.
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id         SERIAL PRIMARY KEY,
        username   TEXT NOT NULL,
        endpoint   TEXT UNIQUE NOT NULL,
        p256dh     TEXT NOT NULL,
        auth       TEXT NOT NULL,
        ua         TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
        ON push_subscriptions(username);
      -- La langue du joueur au moment où l'appareil s'abonne (tenue à jour
      -- quand il en change) : une notification part souvent vers un absent,
      -- dont le compte n'est pas chargé en mémoire.
      ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS lang TEXT NULL;

      -- La paire de clés VAPID qui signe les envois. Générée au premier
      -- démarrage et conservée : en changer invaliderait tous les abonnements
      -- existants (le navigateur vérifie que la clé n'a pas bougé).
      CREATE TABLE IF NOT EXISTS push_vapid (
        id          INTEGER PRIMARY KEY CHECK (id = 1),
        public_key  TEXT NOT NULL,
        private_key TEXT NOT NULL,
        created_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Historique CENTRALISÉ des achats boutique (passes, accessoires, fonds
      -- d'écran…). Une ligne par achat, consultable dans l'admin (« Achats
      -- boutique ») — notamment pour suivre qui achète des pass.
      CREATE TABLE IF NOT EXISTS shop_purchases (
        id          SERIAL PRIMARY KEY,
        username    TEXT NOT NULL,
        pack_id     INTEGER,
        pack_name   TEXT,
        category    TEXT,
        price       INTEGER,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_shop_purchases_created ON shop_purchases(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_shop_purchases_cat ON shop_purchases(category, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_shop_purchases_user ON shop_purchases(LOWER(username));

      -- L'historique des salons — la fenêtre des logs du staff (24 heures).
      -- La mémoire seule s'efface à chaque redémarrage du serveur : une ligne
      -- par trame <t> diffusée, purgée au-delà de la fenêtre.
      CREATE TABLE IF NOT EXISTS chat_history (
        id      BIGSERIAL PRIMARY KEY,
        channel TEXT NOT NULL,
        at_ms   BIGINT NOT NULL,
        xml     TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_chat_history_channel_at ON chat_history(channel, at_ms);

      -- Images de boutique éditables depuis l'admin (aperçu d'un produit, ex.
      -- feutre spécial). BYTES en base (disque éphémère au reboot). Clé libre
      -- (ex. "feutre:mc"). Servi par /shop-asset/:key.
      CREATE TABLE IF NOT EXISTS shop_assets (
        key         TEXT PRIMARY KEY,
        mime        TEXT NOT NULL,
        data        BYTEA NOT NULL,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Map challenge du jour de MotionBall 2 (contenu de mb2data.dat). Le disque
      -- du conteneur est ÉPHÉMÈRE et ce fichier est gitignoré : sans cette copie
      -- en base, chaque reboot régénérait la map (et écrasait une map posée à la
      -- main via l'admin). slot 'current' = la map servie ; 'previous' = celle
      -- d'avant (bouton admin « Rétablir la map précédente »).
      CREATE TABLE IF NOT EXISTS mb2_maps (
        slot        TEXT PRIMARY KEY CHECK (slot IN ('current', 'previous')),
        day_key     TEXT NOT NULL,
        seed        TEXT NOT NULL DEFAULT '',
        data        TEXT NOT NULL,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- VARIANTES D'ACCESSOIRE de frutibouille, dessinées par un graphiste et
      -- injectées au chargement par le lecteur JS. Même raison que les maps
      -- ci-dessus, et conséquence plus grave : le disque du conteneur est
      -- ÉPHÉMÈRE, or un joueur ACHÈTE l'accessoire. L'article de boutique et sa
      -- possession vivent en base, mais le DESSIN vivait dans un fichier — un
      -- déploiement suffisait à le faire disparaître, et l'accessoire acheté ne
      -- montrait plus rien.
      --
      -- La colonne idx est la place DÉFINITIVE de la variante dans le rouleau : elle est
      -- attribuée à la publication et ne change jamais, sinon les bouilles qui
      -- la portent désigneraient un autre accessoire.
      CREATE TABLE IF NOT EXISTS bouille_variantes (
        id          TEXT PRIMARY KEY,
        nom         TEXT NOT NULL DEFAULT '',
        famille     INTEGER NOT NULL DEFAULT 0,
        type        INTEGER NOT NULL,
        idx         INTEGER,
        coiffure    INTEGER NOT NULL DEFAULT 8,
        paths       TEXT NOT NULL DEFAULT '[]',
        retire      BOOLEAN NOT NULL DEFAULT FALSE,
        rang        INTEGER NOT NULL DEFAULT 0,
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      -- L'auteur (le pseudo du graphiste), repris par l'article de boutique.
      ALTER TABLE bouille_variantes ADD COLUMN IF NOT EXISTS auteur TEXT NOT NULL DEFAULT '';
      -- PURGÉE : une variante retirée que l'admin a effacée de sa liste. La
      -- ligne reste — son index est un contrat, la place ne se libère jamais —
      -- mais elle ne se montre plus.
      ALTER TABLE bouille_variantes ADD COLUMN IF NOT EXISTS purge BOOLEAN NOT NULL DEFAULT FALSE;
      -- L'ANIMATION d'une variante ({durees:[…]}, JSON) : la tenue de chaque
      -- image. NULL pour une variante fixe — toutes celles d'avant.
      ALTER TABLE bouille_variantes ADD COLUMN IF NOT EXISTS anim TEXT;
      -- CACHE LA COIFFURE : portée, la variante remplace les cheveux (une crête,
      -- une perruque). Faux pour toutes celles d'avant.
      ALTER TABLE bouille_variantes ADD COLUMN IF NOT EXISTS chauve BOOLEAN NOT NULL DEFAULT FALSE;

      -- LES ACCESSOIRES MAISON (dessins SVG posés par-dessus la bouille) et QUI
      -- les porte. Ils ne vivaient que dans data/, sur le disque ÉPHÉMÈRE du
      -- conteneur : chaque redéploiement les effaçait, catalogue et port
      -- compris — l'accessoire tout juste donné par l'admin sautait au reboot.
      -- Le dessin (paths, couleurs…) est rangé tel quel, en JSON.
      CREATE TABLE IF NOT EXISTS accessoires_maison (
        id          TEXT PRIMARY KEY,
        donnees     TEXT NOT NULL DEFAULT '{}',
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS accessoires_maison_port (
        username    TEXT PRIMARY KEY,
        acc_id      TEXT NOT NULL,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Map challenge du jour de Mini-Wave, pour la même raison que celle de
      -- MotionBall : la graine est stable (elle vient de la date), mais les
      -- NIVEAUX sont l'œuvre d'un générateur qu'on fait évoluer. Sans cette
      -- copie, le moindre déploiement changeait la map en cours de journée —
      -- et le classement du jour comparait alors des scores faits sur deux
      -- parcours différents. La map posée ici vaut jusqu'à minuit Paris.
      CREATE TABLE IF NOT EXISTS miniwave_maps (
        slot        TEXT PRIMARY KEY CHECK (slot IN ('current')),
        day_key     TEXT NOT NULL,
        seed        TEXT NOT NULL DEFAULT '',
        data        TEXT NOT NULL,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Burning Kiwi : LE FANTÔME de chaque joueur, un par circuit.
      -- Le mode Ghost-Run du fichier d'époque gardait la trace de la course
      -- dans une variable de la timeline : elle mourait avec la page, et l'on
      -- ne pouvait défier son meilleur tour que dans la même séance. La trace
      -- vit ici, encodée (public/bkiwi/jeu/fantome.js) : cinq octets par point,
      -- une dizaine de kilo-octets pour une course. Elle a sa table, PAS une
      -- case de fruticard : elle ne doit pas voyager avec la carte à chaque
      -- ouverture du jeu, mais seulement quand on entre en Ghost-Run.
      -- « race_time » est le temps total de la course qui a produit la trace ;
      -- c'est lui qui décide si un nouveau fantôme remplace l'ancien.
      CREATE TABLE IF NOT EXISTS bkiwi_ghosts (
        user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
        track      SMALLINT NOT NULL,
        car        SMALLINT NOT NULL DEFAULT 0,
        race_time  INTEGER NOT NULL,
        data       TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, track)
      );

      -- JamaJama : les niveaux du MODE ÉDITION, ceux que les joueurs dessinent.
      -- Le SWF les rangeait côté serveur (slotSave / slotList / slotFree /
      -- slotSubmit) ; la version déployée, hors ligne, les gardait dans un
      -- SharedObject. Un niveau VALIDÉ (gagné par son auteur, qui pose alors le
      -- record) entre au tournoi pour tout le monde et ne s'édite plus. Une
      -- table à part, pas la case de fruticard du joueur : le tournoi lit les
      -- niveaux de TOUS les auteurs, connectés ou non.
      CREATE TABLE IF NOT EXISTS jama_niveaux (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
        auteur      TEXT NOT NULL,
        titre       TEXT NOT NULL DEFAULT '',
        contenu     TEXT NOT NULL,
        valide      BOOLEAN NOT NULL DEFAULT FALSE,
        record      INTEGER NOT NULL DEFAULT 0,
        valide_le   TIMESTAMPTZ,
        created_at  TIMESTAMPTZ DEFAULT now(),
        updated_at  TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_jama_niveaux_auteur ON jama_niveaux(auteur);

      -- Frutisnake : la CARTE du tournoi (mode « Entraînement » du light).
      -- Générée d'une graine par l'admin, ouverte/fermée à la demande ; la
      -- copie en base fait survivre la carte (et son état) aux redéploiements,
      -- sans quoi une carte régénérée en pleine fenêtre casserait l'équité —
      -- même souci, même remède que miniwave_maps juste au-dessus.
      CREATE TABLE IF NOT EXISTS snake3_tournoi (
        slot        TEXT PRIMARY KEY CHECK (slot IN ('current')),
        graine      TEXT NOT NULL DEFAULT '',
        carte       TEXT NOT NULL DEFAULT '[]',
        ouvert      BOOLEAN NOT NULL DEFAULT FALSE,
        classement  BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Les EXIGENCES de la carte (chutes imposées [{t, id}], en unités de
      -- tmod) : la table a pu naître sans la colonne, on la complète.
      ALTER TABLE snake3_tournoi ADD COLUMN IF NOT EXISTS exigences TEXT NOT NULL DEFAULT '[]';
      -- « organique » : le tirage libre autour des chutes imposées. Éteint, la
      -- carte ne porte QUE les exigences (une carte à un seul objet, ou à
      -- quatre-vingts objets choisis un à un). « manuelle » : la carte a été
      -- écrite/retouchée à la main dans l'admin — elle ne découle donc plus de
      -- la graine, et régénérer l'écraserait. Deux témoins d'état, pas des
      -- réglages du jeu : le contenu, lui, vit dans la colonne « carte ».
      ALTER TABLE snake3_tournoi ADD COLUMN IF NOT EXISTS organique BOOLEAN NOT NULL DEFAULT TRUE;
      ALTER TABLE snake3_tournoi ADD COLUMN IF NOT EXISTS manuelle BOOLEAN NOT NULL DEFAULT FALSE;

      -- Custom wallpapers ("fonds d'écran") uploaded from the admin panel. The
      -- image BYTES live in the DB (not on disk) so a bought wallpaper keeps
      -- loading even after an ephemeral-filesystem redeploy. Served on demand by
      -- the /wal-custom/:file route and registered in the in-memory wallpaper map.
      CREATE TABLE IF NOT EXISTS wallpapers (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        color       TEXT NOT NULL DEFAULT '000000;',
        mime        TEXT NOT NULL,
        ext         TEXT NOT NULL DEFAULT 'jpg',
        data        BYTEA NOT NULL,
        created_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Les RÉGLAGES d'un fond (intégré ou ajouté), faits depuis l'admin :
      -- posés par-dessus le catalogue. NULL = comme à l'origine.
      CREATE TABLE IF NOT EXISTS wallpaper_reglages (
        id          TEXT PRIMARY KEY,
        name        TEXT,
        color       TEXT,
        color_nuit  TEXT,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );
      -- Ses images remplacées : jour, jour-mobile, nuit, nuit-mobile.
      CREATE TABLE IF NOT EXISTS wallpaper_images (
        id          TEXT NOT NULL,
        variante    TEXT NOT NULL,
        mime        TEXT NOT NULL,
        ext         TEXT NOT NULL,
        version     TEXT NOT NULL,
        data        BYTEA NOT NULL,
        PRIMARY KEY (id, variante)
      );

      -- ── Pictos inédits (créés dans l'admin, image en base, distribués aux joueurs) ──
      CREATE TABLE IF NOT EXISTS custom_pictos (
        name         TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        category     TEXT NOT NULL DEFAULT 'Collector',
        mime         TEXT NOT NULL DEFAULT 'image/gif',
        data         BYTEA NOT NULL,
        created_at   TIMESTAMPTZ DEFAULT now()
      );

      -- ── Images téléversées dans les posts du forum ──
      -- Adressées par contenu (hash) et stockées EN BASE pour survivre aux
      -- reboots du conteneur (le disque est éphémère) : sans ça les images des
      -- posts disparaissaient à chaque redémarrage.
      CREATE TABLE IF NOT EXISTS forum_images (
        hash        TEXT PRIMARY KEY,
        mime        TEXT NOT NULL,
        ext         TEXT NOT NULL,
        data        BYTEA NOT NULL,
        created_at  TIMESTAMPTZ DEFAULT now()
      );

      -- ── Tournois (« Maître ÈS … ») ──────────────────────────────────────
      -- Phase de qualif (leaderboard sur une fenêtre) → coupe à élimination
      -- directe (tours successifs). Un match se départage au MEILLEUR score posté
      -- pendant la fenêtre du tour (capturé dans tournament_round_scores).
      CREATE TABLE IF NOT EXISTS tournaments (
        id             SERIAL PRIMARY KEY,
        name           TEXT NOT NULL,
        game           TEXT NOT NULL,                 -- swfName (ex. 'swapou2')
        ranking_id     TEXT NOT NULL,                 -- ex. 'swapou2_classic'
        status         TEXT NOT NULL DEFAULT 'draft', -- draft|qualif|seeded|bracket|finished|cancelled
        bracket_size   INTEGER DEFAULT 8,             -- places visées (0 = auto/flexible)
        round_hours    INTEGER DEFAULT 72,            -- durée d'un tour (défaut 3 j)
        qualif_start   TIMESTAMPTZ,
        qualif_end     TIMESTAMPTZ,
        current_round  INTEGER DEFAULT 0,             -- 0 = qualif ; 1.. = tours de coupe
        champion       TEXT DEFAULT NULL,
        best_qualifier TEXT DEFAULT NULL,             -- n°1 de la qualif (honneur séparé)
        created_at     TIMESTAMPTZ DEFAULT now(),
        updated_at     TIMESTAMPTZ DEFAULT now()
      );

      -- Participants qualifiés (retenus à la clôture de la qualif), avec leur seed.
      CREATE TABLE IF NOT EXISTS tournament_players (
        tournament_id INTEGER NOT NULL,
        username      TEXT NOT NULL,
        seed          INTEGER DEFAULT 0,             -- 1..N (1 = meilleur qualifié)
        qualif_score  BIGINT DEFAULT 0,
        status        TEXT DEFAULT 'qualified',      -- qualified|eliminated|champion|runner_up
        created_at    TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (tournament_id, username)
      );

      -- Matchs de la coupe (une affiche par ligne). winner/score* à la clôture du tour.
      CREATE TABLE IF NOT EXISTS tournament_matches (
        id            SERIAL PRIMARY KEY,
        tournament_id INTEGER NOT NULL,
        round         INTEGER NOT NULL,              -- 1 = premier tour de coupe, etc.
        slot          INTEGER NOT NULL,              -- position dans le tour (affichage/appariement)
        player1       TEXT DEFAULT NULL,             -- NULL = bye / à déterminer
        player2       TEXT DEFAULT NULL,
        score1        BIGINT DEFAULT NULL,
        score2        BIGINT DEFAULT NULL,
        winner        TEXT DEFAULT NULL,
        third_place   BOOLEAN DEFAULT FALSE,         -- petite finale
        window_start  TIMESTAMPTZ,
        window_end    TIMESTAMPTZ,
        status        TEXT DEFAULT 'pending',        -- pending|live|done
        created_at    TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_tmatches_tour ON tournament_matches(tournament_id, round, slot);

      -- Format DUEL (Frutibandas) : le tournoi ne se départage plus au score
      -- mais au MATCH entre deux joueurs, joué « à l'écart » (2-0, 3-1, 4-2…),
      -- précédé d'une phase de POULES. Voir tournoiDuel.js.
      --   tournaments.format      'score' (Maître ÈS, l'existant) | 'duel'
      --   tournaments.win_by      victoires d'écart pour plier un match
      --   tournaments.poule_size  joueurs par poule
      --   tournaments.qualif_par_poule  combien passent en coupe par poule
      --   tournament_players.poule  la lettre de son groupe (A, B, C…)
      --   tournament_matches.poule  idem, sur l'affiche
      -- En duel, score1/score2 comptent les MANCHES gagnées, et round vaut
      -- 0 pour les poules, -1 pour le repêchage, 1.. pour les tours de coupe.
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS format TEXT DEFAULT 'score';
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS win_by INTEGER DEFAULT 2;
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS poule_size INTEGER DEFAULT 3;
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS qualif_par_poule INTEGER DEFAULT 2;
      ALTER TABLE tournament_players ADD COLUMN IF NOT EXISTS poule TEXT DEFAULT NULL;
      ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS poule TEXT DEFAULT NULL;

      -- LES PARIS EN KIKOOZ, une option du tournoi (baissée par défaut). Pari
      -- mutuel : les mises d'un match font un pot que se partagent ceux qui
      -- ont vu juste (paris.js). Un pari par joueur et par match, qu'on peut
      -- grossir jusqu'au plafond, jamais retourner.
      --   tournaments.paris_actifs     l'option ;
      --   tournaments.paris_plafond    la mise maximale d'un joueur sur un match ;
      --   tournament_matches.paris_fermes  le match a commencé : plus de mise ;
      --   tournament_paris.statut      'ouvert', 'gagne', 'perdu', 'rembourse' ;
      --   tournament_paris.gain        ce que le parieur a reçu (mise comprise).
      -- LES TOURS AUTOMATIQUES d'un tournoi au score (option, baissée par
      -- défaut) : chaque tour de coupe s'ouvre pour round_hours heures,
      -- retient le meilleur score de chacun, désigne les vainqueurs à la
      -- clôture et lance le suivant, tours_pause_h heures plus tard (le temps
      -- de parier sur les nouvelles affiches).
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS tours_auto BOOLEAN DEFAULT false;
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS tours_pause_h INTEGER DEFAULT 0;
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS paris_actifs BOOLEAN DEFAULT false;
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS paris_plafond INTEGER DEFAULT 100;
      ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS paris_fermes BOOLEAN DEFAULT false;
      -- Au score, un match se joue en 72 h : les paris restent ouverts pendant
      -- ses paris_delai_h premières heures (24 par défaut). paris_fermes_main :
      -- l'organisateur a fermé ce match lui-même — rien ne le rouvre.
      ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS paris_delai_h INTEGER DEFAULT 24;
      ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS paris_fermes_main BOOLEAN DEFAULT false;
      CREATE TABLE IF NOT EXISTS tournament_paris (
        id             SERIAL PRIMARY KEY,
        tournament_id  INTEGER NOT NULL,
        match_id       INTEGER NOT NULL,
        username       TEXT NOT NULL,
        choix          TEXT NOT NULL,
        mise           INTEGER NOT NULL,
        statut         TEXT NOT NULL DEFAULT 'ouvert',
        gain           INTEGER NOT NULL DEFAULT 0,
        affiche        TEXT NOT NULL DEFAULT '',
        cree_le        TIMESTAMPTZ NOT NULL DEFAULT now(),
        regle_le       TIMESTAMPTZ,
        UNIQUE (match_id, username)
      );
      CREATE INDEX IF NOT EXISTS idx_tparis_tournoi ON tournament_paris(tournament_id, statut);
      -- LES COTES FIXES (coteTournoi.js) : la cote est figée à la mise, et
      -- « retour » est ce que rendra le pari s'il gagne (mise comprise ; une
      -- rallonge s'y ajoute à la cote du moment). NULL : un pari mutuel posé
      -- avant les cotes, réglé comme tel.
      ALTER TABLE tournament_paris ADD COLUMN IF NOT EXISTS cote NUMERIC(6,2);
      ALTER TABLE tournament_paris ADD COLUMN IF NOT EXISTS retour INTEGER;
      CREATE INDEX IF NOT EXISTS idx_tparis_user ON tournament_paris(LOWER(username), cree_le DESC);

      -- LES PARIS DU CHALLENGE : sur les médaillés du lendemain. On mise la
      -- veille (jusqu'à minuit) ; le pot se règle au changement de jour, sur
      -- le podium que le roll vient de calculer.
      --   jour   le jour du Challenge parié (heure de Paris) ;
      --   jeu    le classement (ou 'bkiwi' : le circuit du jour, quel qu'il soit) ;
      --   type   'podium' (sera médaillé) ou 'or' (aura la médaille d'or).
      CREATE TABLE IF NOT EXISTS challenge_paris (
        id         SERIAL PRIMARY KEY,
        jour       TEXT NOT NULL,
        jeu        TEXT NOT NULL,
        type       TEXT NOT NULL,
        username   TEXT NOT NULL,
        choix      TEXT NOT NULL,
        mise       INTEGER NOT NULL,
        statut     TEXT NOT NULL DEFAULT 'ouvert',
        gain       INTEGER NOT NULL DEFAULT 0,
        cree_le    TIMESTAMPTZ NOT NULL DEFAULT now(),
        regle_le   TIMESTAMPTZ,
        UNIQUE (jour, jeu, type, username, choix)
      );
      -- La cote fixe, figée à la mise, et ce que rendra la mise si elle gagne.
      -- NULL : un pari posé sous l'ancienne règle (pari mutuel).
      ALTER TABLE challenge_paris ADD COLUMN IF NOT EXISTS cote NUMERIC(6,2);
      ALTER TABLE challenge_paris ADD COLUMN IF NOT EXISTS retour INTEGER;
      CREATE INDEX IF NOT EXISTS idx_cparis_jour ON challenge_paris(jour, statut);
      CREATE INDEX IF NOT EXISTS idx_cparis_user ON challenge_paris(LOWER(username), cree_le DESC);

      -- LA PÉPINIÈRE (pepins.js) : ce que les frutiz déposent, et leurs
      -- votes (1 : pertinent, -1 : pas pertinent ; un par joueur et par pépin).
      --   staff    déposé par le staff : ni limite, ni prime ;
      --   prime    réglée par un gardien (NULL : celle du type) ;
      --   fait_le  posé UNE fois, à la première réalisation : c'est lui qui
      --            garantit que la prime n'est versée qu'une fois ;
      --   versee   les kikooz effectivement versés à l'auteur.
      CREATE TABLE IF NOT EXISTS pepins (
        id          SERIAL PRIMARY KEY,
        auteur      TEXT NOT NULL,
        staff       BOOLEAN NOT NULL DEFAULT false,
        type        TEXT NOT NULL,
        sujet       TEXT NOT NULL,
        titre       TEXT NOT NULL,
        texte       TEXT NOT NULL DEFAULT '',
        etat        TEXT NOT NULL DEFAULT 'nouveau',
        prime       INTEGER,
        versee      INTEGER,
        double_de   INTEGER REFERENCES pepins(id) ON DELETE SET NULL,
        reponse     TEXT NOT NULL DEFAULT '',
        reponse_par TEXT,
        cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
        maj_le      TIMESTAMPTZ NOT NULL DEFAULT now(),
        fait_le     TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_pepins_auteur ON pepins(LOWER(auteur), cree_le DESC);
      -- Le jour où l'auteur a retouché son pépin (rien s'il ne l'a jamais fait).
      ALTER TABLE pepins ADD COLUMN IF NOT EXISTS modifie_le TIMESTAMPTZ;
      -- LES VERSIONS REMPLACÉES : à chaque retouche de l'auteur, ce que le
      -- pépin disait juste avant. Les gardiens les relisent, pour voir si
      -- les votes ont été donnés à autre chose que ce qu'on lit aujourd'hui.
      CREATE TABLE IF NOT EXISTS pepins_versions (
        id          SERIAL PRIMARY KEY,
        pepin_id    INTEGER NOT NULL REFERENCES pepins(id) ON DELETE CASCADE,
        type        TEXT NOT NULL,
        sujet       TEXT NOT NULL,
        titre       TEXT NOT NULL,
        texte       TEXT NOT NULL DEFAULT '',
        remplace_le TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_pepins_versions ON pepins_versions(pepin_id, id);
      CREATE TABLE IF NOT EXISTS pepins_votes (
        pepin_id  INTEGER NOT NULL REFERENCES pepins(id) ON DELETE CASCADE,
        username  TEXT NOT NULL,
        vote      SMALLINT NOT NULL CHECK (vote IN (1, -1, 2)),
        vote_le   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (pepin_id, username)
      );
      -- « PEU IMPORTE » (2) : un troisième vote, qui ne pèse ni pour ni contre.
      -- Une table née avant lui refuse le 2 : sa règle est refaite.
      ALTER TABLE pepins_votes DROP CONSTRAINT IF EXISTS pepins_votes_vote_check;
      ALTER TABLE pepins_votes ADD CONSTRAINT pepins_votes_vote_check CHECK (vote IN (1, -1, 2));
      -- LES COMMENTAIRES : un par frutiz et par pépin (255 caractères au
      -- plus, pepins.js AVIS_MAX), qu'il réécrit ou retire à sa guise ; un
      -- gardien peut le retirer aussi.
      CREATE TABLE IF NOT EXISTS pepins_avis (
        pepin_id   INTEGER NOT NULL REFERENCES pepins(id) ON DELETE CASCADE,
        username   TEXT NOT NULL,
        texte      TEXT NOT NULL,
        cree_le    TIMESTAMPTZ NOT NULL DEFAULT now(),
        modifie_le TIMESTAMPTZ,
        PRIMARY KEY (pepin_id, username)
      );

      -- L'XP DES MÉDAILLES DU CHALLENGE : une ligne par médaille déjà payée en
      -- XP. C'est ce registre, et lui seul, qui garantit qu'une médaille ne
      -- rapporte son XP qu'une fois — un roll rejoué, un redémarrage au mauvais
      -- moment, des médailles régénérées par l'admin (qui effacent et réécrivent
      -- challenge_medals) ne paient pas deux fois.
      CREATE TABLE IF NOT EXISTS challenge_medailles_xp (
        username    TEXT NOT NULL,
        ranking_id  TEXT NOT NULL,
        awarded_day TEXT NOT NULL,
        medal       TEXT NOT NULL,
        xp          INTEGER NOT NULL,
        cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (username, ranking_id, awarded_day)
      );

      -- LES PARTIES EN DIFFÉRÉ (Grapiz, Frutibandas) : une partie par
      -- correspondance dort des jours entre deux coups, elle doit survivre à
      -- un redémarrage. La ligne entière (joueurs, trait, échéance, état du
      -- jeu — poses cachées comprises, que seul le serveur lit) est le JSON de
      -- la colonne donnees ; les autres colonnes servent au filtrage et au RGPD.
      CREATE TABLE IF NOT EXISTS parties_differees (
        id        TEXT PRIMARY KEY,
        jeu       TEXT NOT NULL,
        statut    TEXT NOT NULL,
        joueur_a  TEXT NOT NULL,
        joueur_b  TEXT NOT NULL,
        echeance  TIMESTAMPTZ,
        donnees   JSONB NOT NULL,
        maj_le    TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_pdiff_jeu ON parties_differees(jeu, statut);

      -- Capture des scores postés pendant une fenêtre (round 0 = qualif, sinon le tour).
      -- On garde le MEILLEUR score par joueur et par tour (indépendant du record perso).
      CREATE TABLE IF NOT EXISTS tournament_round_scores (
        tournament_id INTEGER NOT NULL,
        round         INTEGER NOT NULL,              -- 0 = qualif ; 1.. = tours
        username      TEXT NOT NULL,
        score         BIGINT NOT NULL DEFAULT 0,
        data          TEXT DEFAULT '',
        updated_at    TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (tournament_id, round, username)
      );

      -- Les MARQUES DU SERVEUR : de petits drapeaux durables, qui ne valent pas
      -- une table à eux seuls. Le premier est « les questions par défaut de
      -- MikeHorny ont été semées » — sans lui, un backlog vidé jusqu'au bout
      -- les verrait repousser au redémarrage suivant, et l'animateur reposerait
      -- des questions déjà posées.
      CREATE TABLE IF NOT EXISTS app_state (
        key         TEXT PRIMARY KEY,
        value       TEXT NOT NULL DEFAULT '',
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- LES QUÊTES DE GROMELIN (quetes.js) : où en est chaque joueur, quête par
      -- quête, pour la semaine (le lundi, heure de Paris). « etat » est ce que la
      -- quête retient (meilleur score, compteur, jours joués) ; « fait_at » se
      -- pose UNE fois, dans la même écriture que le paiement est décidé — c'est
      -- ce qui empêche de payer deux fois. Les quêtes tirées et les réglages
      -- vivent dans app_state (quetes_semaine, quetes_reglages).
      CREATE TABLE IF NOT EXISTS quetes_progres (
        semaine     TEXT NOT NULL,
        username    TEXT NOT NULL,
        quete_id    TEXT NOT NULL,
        etat        JSONB NOT NULL DEFAULT '{}'::jsonb,
        fait_at     TIMESTAMPTZ,
        gain        INTEGER NOT NULL DEFAULT 0,
        updated_at  TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (semaine, username, quete_id)
      );
      -- La dernière visite à la fenêtre des quêtes : ce qui est arrivé depuis,
      -- Gromelin le raconte ; une semaine pas encore vue fait gigoter l'icône.
      -- LE CONTRAT DE LA SEMAINE, propre à chaque joueur : les trois
      -- propositions de Gromelin, figées à la première visite, et celle que le
      -- joueur a signée (son avancement vit dans quetes_progres, id « contrat »).
      -- LES QUÊTES INDIVIDUELLES de la semaine, taillées sur les scores de
      -- chacun et figées à leur préparation (définitions complètes, comme
      -- quetes_semaine) ; leur avancement vit dans quetes_progres.
      CREATE TABLE IF NOT EXISTS quetes_individuelles (
        semaine     TEXT NOT NULL,
        username    TEXT NOT NULL,
        quetes      JSONB NOT NULL DEFAULT '[]'::jsonb,
        connu       BOOLEAN NOT NULL DEFAULT false,
        cree_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (semaine, username)
      );
      -- Le modèle des paliers : les quêtes de rechange (la réserve), et
      -- l'échange de la semaine (une quête changée, une fois).
      ALTER TABLE quetes_individuelles ADD COLUMN IF NOT EXISTS reserve JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE quetes_individuelles ADD COLUMN IF NOT EXISTS echange JSONB;
      ALTER TABLE quetes_individuelles ADD COLUMN IF NOT EXISTS niveaux JSONB NOT NULL DEFAULT '{}'::jsonb;
      -- LES MISES À PRIX : un record absolu du parc battu (en détrônant
      -- quelqu'un), une prime par classement et par semaine.
      CREATE TABLE IF NOT EXISTS quetes_primes (
        semaine        TEXT NOT NULL,
        ranking_id     TEXT NOT NULL,
        username       TEXT NOT NULL,
        score          DOUBLE PRECISION NOT NULL,
        ancien         TEXT,
        ancien_score   DOUBLE PRECISION,
        gain           INTEGER NOT NULL DEFAULT 0,
        pris_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (semaine, ranking_id)
      );
      CREATE TABLE IF NOT EXISTS quetes_contrats (
        semaine       TEXT NOT NULL,
        username      TEXT NOT NULL,
        propositions  JSONB NOT NULL DEFAULT '[]'::jsonb,
        choix         INTEGER,
        signe_at      TIMESTAMPTZ,
        PRIMARY KEY (semaine, username)
      );
      CREATE TABLE IF NOT EXISTS quetes_visites (
        username    TEXT PRIMARY KEY,
        semaine     TEXT NOT NULL DEFAULT '',
        vu_at       TIMESTAMPTZ
      );

      -- MikeHorny "Question à 60 kikooz" backlog (admin-managed)
      CREATE TABLE IF NOT EXISTS kiloute_questions (
        id          SERIAL PRIMARY KEY,
        question    TEXT NOT NULL,
        answers     TEXT NOT NULL DEFAULT '[]',
        reveal      TEXT NOT NULL DEFAULT '',
        sort_order  INTEGER DEFAULT 0,
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      -- Optional image attached to a question (id referencing quiz_images) — for
      -- the "image" quizzes animated by MikeHorny.
      ALTER TABLE kiloute_questions ADD COLUMN IF NOT EXISTS image TEXT DEFAULT NULL;
      -- La version anglaise, facultative : MikeHorny pose la question à chacun
      -- dans sa langue, et accepte les réponses des deux listes.
      ALTER TABLE kiloute_questions ADD COLUMN IF NOT EXISTS question_en TEXT NOT NULL DEFAULT '';
      ALTER TABLE kiloute_questions ADD COLUMN IF NOT EXISTS answers_en TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE kiloute_questions ADD COLUMN IF NOT EXISTS reveal_en TEXT NOT NULL DEFAULT '';

      -- Quiz images uploaded from the admin panel. Like custom wallpapers, the
      -- image BYTES live in the DB (not on disk) so they survive an ephemeral-
      -- filesystem redeploy. Served same-origin by the /quiz-img/:file route, so
      -- Ruffle can load them in the desktop SWF window AND the Light/mobile
      -- client can render them inline in the chat body.
      CREATE TABLE IF NOT EXISTS quiz_images (
        id          TEXT PRIMARY KEY,
        title       TEXT NOT NULL DEFAULT '',
        mime        TEXT NOT NULL,
        ext         TEXT NOT NULL DEFAULT 'jpg',
        w           INTEGER DEFAULT 0,
        h           INTEGER DEFAULT 0,
        data        BYTEA NOT NULL,
        created_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Quizz (événements multi-questions animés par MikeHorny, lancés à la
      -- demande) — distincts du backlog "Question à 60 kikooz" quotidien. Les
      -- questions du quiz (avec réponses acceptées + image éventuelle) sont
      -- stockées en JSON puisqu'un quiz s'édite et se joue comme un tout.
      CREATE TABLE IF NOT EXISTS quizzes (
        id          SERIAL PRIMARY KEY,
        name        TEXT NOT NULL,
        reward      INTEGER NOT NULL DEFAULT 60,
        window_sec  INTEGER NOT NULL DEFAULT 90,
        questions   TEXT NOT NULL DEFAULT '[]',
        sort_order  INTEGER DEFAULT 0,
        -- Heure de programmation "HH:MM" (Europe/Paris), NULL = lancement manuel.
        schedule_time TEXT DEFAULT NULL,
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      -- Migration des bases existantes (table créée avant la programmation).
      ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS schedule_time TEXT DEFAULT NULL;
      -- Le nom anglais du quiz, facultatif (ses questions anglaises sont dans
      -- le JSON des questions : qEn, aEn, rEn).
      ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS name_en TEXT NOT NULL DEFAULT '';

      -- Trombinoscope : annuaire des Frutiz (pseudo + code bouille), alimenté par
      -- l'admin depuis des CSV (données retrouvées sur les blogs archivés).
      CREATE TABLE IF NOT EXISTS trombinoscope (
        id          SERIAL PRIMARY KEY,
        pseudo      TEXT NOT NULL,
        bouille     TEXT NOT NULL,
        sort_order  INTEGER DEFAULT 0,
        created_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Cache PNG/GIF des bouilles, DURABLE (survit aux redéploiements). Le
      -- disque (data/bouille-cache) reste un cache local rapide reconstruit à la
      -- volée depuis cette table. key = hash sha1(s|e|anim|size|fmt).
      CREATE TABLE IF NOT EXISTS bouille_images (
        key         TEXT PRIMARY KEY,
        fmt         TEXT NOT NULL,
        bytes       BYTEA NOT NULL,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Forum tables
      CREATE TABLE IF NOT EXISTS forum_categories (
        id         SERIAL PRIMARY KEY,
        name       TEXT NOT NULL,
        sort_order INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS forum_boards (
        id          SERIAL PRIMARY KEY,
        category_id INTEGER REFERENCES forum_categories(id) ON DELETE CASCADE,
        name        TEXT NOT NULL,
        description TEXT DEFAULT '',
        sort_order  INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS forum_topics (
        id              SERIAL PRIMARY KEY,
        board_id        INTEGER REFERENCES forum_boards(id) ON DELETE CASCADE,
        author_username TEXT NOT NULL,
        title           TEXT NOT NULL,
        is_sticky       BOOLEAN DEFAULT false,
        is_locked       BOOLEAN DEFAULT false,
        view_count      INTEGER DEFAULT 0,
        last_post_at    TIMESTAMPTZ DEFAULT now(),
        last_post_by    TEXT DEFAULT '',
        created_at      TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_forum_topics_board ON forum_topics(board_id, is_sticky DESC, last_post_at DESC);

      CREATE TABLE IF NOT EXISTS forum_posts (
        id              SERIAL PRIMARY KEY,
        topic_id        INTEGER REFERENCES forum_topics(id) ON DELETE CASCADE,
        author_username TEXT NOT NULL,
        content         TEXT NOT NULL,
        bouille         TEXT,
        mood            SMALLINT,
        created_at      TIMESTAMPTZ DEFAULT now(),
        updated_at      TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_forum_posts_topic ON forum_posts(topic_id, created_at ASC);

      ALTER TABLE forum_posts ADD COLUMN IF NOT EXISTS bouille TEXT;
      -- Mood ("humeur") = emote index 0-7, kept SEPARATE from the bouille
      -- string (it's an animation/expression, not part of the avatar code).
      ALTER TABLE forum_posts ADD COLUMN IF NOT EXISTS mood SMALLINT;

      -- LES DATES D'UNE ANIMATION (animations.js) : un sujet du forum
      -- « Animations officielles » peut dire quand elle se joue — un jour de
      -- début 'AAAA-MM-JJ', une heure 'HH:MM' facultative, un jour de fin
      -- facultatif. Vides par défaut : un sujet sans dates n'est pas au planning.
      ALTER TABLE forum_topics ADD COLUMN IF NOT EXISTS anim_debut TEXT DEFAULT '';
      ALTER TABLE forum_topics ADD COLUMN IF NOT EXISTS anim_heure TEXT DEFAULT '';
      ALTER TABLE forum_topics ADD COLUMN IF NOT EXISTS anim_fin TEXT DEFAULT '';

      -- Per-user read tracking for forum topics. A topic is "unread" for a
      -- given username when forum_topics.last_post_at > read_at — or when
      -- no row exists at all (the user has never opened it).
      CREATE TABLE IF NOT EXISTS forum_topic_reads (
        username   TEXT NOT NULL,
        topic_id   INTEGER NOT NULL REFERENCES forum_topics(id) ON DELETE CASCADE,
        read_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (username, topic_id)
      );
      CREATE INDEX IF NOT EXISTS idx_forum_topic_reads_user ON forum_topic_reads(username);

      -- Les sujets SUIVIS — le ❤ qu'on pose sur un fil qui compte. Sert à la
      -- préférence forum_notify en mode « seulement mes sujets suivis » : le
      -- voyant ne s'allume plus que sur eux, et un nouveau message dans l'un
      -- d'eux pousse une notification. Une ligne = un joueur suit un sujet ;
      -- pas de ligne = il ne le suit pas. Rien de tout cela n'existait en
      -- 2005 : le forum d'époque ne notifiait rien du tout.
      CREATE TABLE IF NOT EXISTS forum_topic_follows (
        username   TEXT NOT NULL,
        topic_id   INTEGER NOT NULL REFERENCES forum_topics(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (username, topic_id)
      );
      CREATE INDEX IF NOT EXISTS idx_forum_topic_follows_user ON forum_topic_follows(username);
      CREATE INDEX IF NOT EXISTS idx_forum_topic_follows_topic ON forum_topic_follows(topic_id);

      -- Forum polls ("sondages"). At most one poll per topic (enforced by the
      -- unique index on topic_id). A poll is a question + a fixed set of
      -- options; each user may cast a single vote, recorded in forum_poll_votes
      -- (PRIMARY KEY (poll_id, voter_username) => one vote per user, and votes
      -- can't be changed once cast — classic phpBB behaviour). The topic author
      -- or a moderator can close the poll, which freezes voting and reveals the
      -- results to everyone.
      CREATE TABLE IF NOT EXISTS forum_polls (
        id         SERIAL PRIMARY KEY,
        topic_id   INTEGER NOT NULL REFERENCES forum_topics(id) ON DELETE CASCADE,
        question   TEXT NOT NULL,
        is_closed  BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_forum_polls_topic ON forum_polls(topic_id);

      CREATE TABLE IF NOT EXISTS forum_poll_options (
        id         SERIAL PRIMARY KEY,
        poll_id    INTEGER NOT NULL REFERENCES forum_polls(id) ON DELETE CASCADE,
        label      TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_forum_poll_options_poll ON forum_poll_options(poll_id, sort_order, id);

      CREATE TABLE IF NOT EXISTS forum_poll_votes (
        poll_id        INTEGER NOT NULL REFERENCES forum_polls(id) ON DELETE CASCADE,
        option_id      INTEGER NOT NULL REFERENCES forum_poll_options(id) ON DELETE CASCADE,
        voter_username TEXT NOT NULL,
        created_at     TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (poll_id, voter_username)
      );
      CREATE INDEX IF NOT EXISTS idx_forum_poll_votes_option ON forum_poll_votes(option_id);

      -- LES RÉACTIONS : un smiley posé sur un message. La clé primaire dit la
      -- règle — UNE seule réaction par joueur et par message.
      CREATE TABLE IF NOT EXISTS forum_reactions (
        post_id    INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
        username   TEXT NOT NULL,
        code       TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (post_id, username)
      );
      CREATE INDEX IF NOT EXISTS idx_forum_reactions_user ON forum_reactions(username);

      -- Internal mailbox
      CREATE TABLE IF NOT EXISTS user_mails (
        uid          TEXT PRIMARY KEY,
        user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
        from_user    TEXT NOT NULL,
        from_addr    TEXT NOT NULL,
        to_users     TEXT DEFAULT '',
        to_addrs     TEXT DEFAULT '',
        subject      TEXT DEFAULT '',
        body         TEXT DEFAULT '',
        folder       TEXT NOT NULL DEFAULT 'inbox',
        is_read      BOOLEAN DEFAULT false,
        date_str     TEXT NOT NULL,
        created_at   TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_user_mails_user_folder ON user_mails(user_id, folder, date_str DESC);

      CREATE TABLE IF NOT EXISTS channels (
        name         TEXT PRIMARY KEY,
        label        TEXT DEFAULT '',
        topic        TEXT DEFAULT '',
        updated_at   TIMESTAMPTZ DEFAULT now()
      );
      -- Le FOND D'ÉCRAN du salon (/bg), de jour et de nuit : vu par tous.
      ALTER TABLE channels ADD COLUMN IF NOT EXISTS bg_jour TEXT DEFAULT '';
      ALTER TABLE channels ADD COLUMN IF NOT EXISTS bg_nuit TEXT DEFAULT '';
      ALTER TABLE channels ADD COLUMN IF NOT EXISTS bg_opacite INTEGER DEFAULT 65;

      CREATE TABLE IF NOT EXISTS moderation_logs (
        id              SERIAL PRIMARY KEY,
        target_username TEXT NOT NULL,
        moderator       TEXT NOT NULL,
        action          TEXT NOT NULL,
        detail          TEXT DEFAULT '',
        created_at      TIMESTAMPTZ DEFAULT now()
      );

      -- Gaspard help topics. Hierarchical (parent_id null = top-level index
      -- entry); each topic has a short title shown in the index list and a
      -- body (HTML/AS2 textfield-style markup) rendered inside Gaspard's
      -- help window. sort_order controls display position within a parent.
      CREATE TABLE IF NOT EXISTS gaspard_help_topics (
        id          SERIAL PRIMARY KEY,
        title       TEXT NOT NULL,
        body        TEXT NOT NULL DEFAULT '',
        parent_id   INTEGER REFERENCES gaspard_help_topics(id) ON DELETE CASCADE,
        sort_order  INTEGER NOT NULL DEFAULT 0,
        keywords    TEXT NOT NULL DEFAULT '',
        is_index    BOOLEAN NOT NULL DEFAULT FALSE,
        created_at  TIMESTAMPTZ DEFAULT now(),
        updated_at  TIMESTAMPTZ DEFAULT now()
      );
      ALTER TABLE gaspard_help_topics ADD COLUMN IF NOT EXISTS is_index BOOLEAN NOT NULL DEFAULT FALSE;
      -- La version anglaise d'une rubrique, facultative : vide, la rubrique se
      -- montre (et Gaspard la cite au chat) en français à tout le monde.
      ALTER TABLE gaspard_help_topics ADD COLUMN IF NOT EXISTS title_en TEXT NOT NULL DEFAULT '';
      ALTER TABLE gaspard_help_topics ADD COLUMN IF NOT EXISTS body_en TEXT NOT NULL DEFAULT '';
      ALTER TABLE gaspard_help_topics ADD COLUMN IF NOT EXISTS keywords_en TEXT NOT NULL DEFAULT '';
      CREATE INDEX IF NOT EXISTS idx_gaspard_help_parent ON gaspard_help_topics(parent_id, sort_order);
      -- Only one topic can act as the help-window landing page.
      CREATE UNIQUE INDEX IF NOT EXISTS idx_gaspard_help_one_index
        ON gaspard_help_topics (is_index) WHERE is_index;
      CREATE INDEX IF NOT EXISTS idx_moderation_logs_target ON moderation_logs(target_username, created_at DESC);

      -- Le registre des dons de kikooz (/donne). Le destinataire en gardait
      -- bien une trace dans SON journal, mais rien ne disait qui avait donné
      -- quoi : impossible pour l'équipe de relire ses propres distributions,
      -- ni de savoir où était passé le quota hebdomadaire d'un animateur.
      -- week_key est la semaine parisienne du don (parisWeekKey) : c'est sur
      -- elle que se recompte l'enveloppe des 2000 kikooz.
      -- La colonne source sépare les deux dons, qui n'ont rien à voir :
      --   'enveloppe'  /don — l'animateur puise dans son quota hebdomadaire,
      --                les kikooz sont CRÉÉS, son compte n'est pas touché ;
      --   'personnel'  /donne, /kikooz, /give — il donne SON argent, et cela
      --                ne regarde pas l'enveloppe.
      -- Seuls les dons 'enveloppe' comptent dans le quota.
      CREATE TABLE IF NOT EXISTS kikooz_gifts (
        id          SERIAL PRIMARY KEY,
        giver       TEXT NOT NULL,
        recipient   TEXT NOT NULL,
        amount      INTEGER NOT NULL,
        reason      TEXT NOT NULL DEFAULT '',
        giver_role  TEXT NOT NULL DEFAULT '',
        source      TEXT NOT NULL DEFAULT 'personnel',
        week_key    TEXT NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      ALTER TABLE kikooz_gifts ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'personnel';
      CREATE INDEX IF NOT EXISTS idx_kikooz_gifts_giver ON kikooz_gifts(giver, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_kikooz_gifts_date ON kikooz_gifts(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_kikooz_gifts_week ON kikooz_gifts(giver, week_key);

      -- L'HISTORIQUE KIKOOZ DU JOUEUR (box.KikoozLog, /ft/log, /api/light/kikooz).
      -- Il ne vivait qu'en mémoire (user.kikoozLog) : chaque redémarrage
      -- l'effaçait, et le don reçu la veille avait disparu le lendemain. Une
      -- ligne par nœud d'époque — b (achat), c (kikooz reçus), g (filleul),
      -- a (offerts par l'animation ou l'équipe) —, relue à l'hydratation.
      CREATE TABLE IF NOT EXISTS kikooz_log (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        entry_type  TEXT NOT NULL,
        amount      INTEGER NOT NULL DEFAULT 0,
        label       TEXT NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_kikooz_log_user ON kikooz_log(user_id, created_at DESC);
      -- Le motif d'une entrée « obtenus par » en CODE (clé + paramètres), en
      -- plus du libellé français : il se lit dans la langue du joueur.
      ALTER TABLE kikooz_log ADD COLUMN IF NOT EXISTS label_key TEXT NULL;
      ALTER TABLE kikooz_log ADD COLUMN IF NOT EXISTS label_params JSONB NULL;

      -- Les scores de Swapou joués AVEC l'analyse en partie (l'« IA »). Ils ne
      -- vont dans aucun classement : ils se rangent ici, pour l'admin seulement.
      CREATE TABLE IF NOT EXISTS swapou_ia_scores (
        id          SERIAL PRIMARY KEY,
        username    TEXT NOT NULL,
        score       INTEGER NOT NULL DEFAULT 0,
        data        TEXT NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_swapou_ia_scores_user ON swapou_ia_scores(LOWER(username), created_at DESC);

      -- LES PARTIES DE SWAPOU CHALLENGE, VÉRIFIÉES. Le serveur donne la graine
      -- (/api/swapou/partie), le navigateur rend le journal des coups avec le
      -- score ; le serveur rejoue la partie (swapouRejeu.js) AVANT de classer
      -- quoi que ce soit : seule une partie rejouée conforme, sur une graine
      -- qu'il a donnée à ce joueur, rendue une fois, sans l'IA et dans un
      -- temps possible, entre au classement (colonne classe). Les lignes
      -- d'avant (le « mode observateur ») n'ont décidé de rien.
      --   source  : 'serveur' (graine donnée par le serveur) ou 'locale' (le
      --             serveur n'a pas répondu, le navigateur a tiré la sienne :
      --             rejouable, mais jamais classée) ;
      --   verdict : 'en_cours', 'conforme', 'divergent' (le rejeu ne retombe
      --             pas sur le score déclaré), 'refuse' (rejouée, mais écartée
      --             par une règle : graine locale, durée impossible…),
      --             'non_verifiable' (rien à rejouer, ou le rejeu a échoué).
      CREATE TABLE IF NOT EXISTS swapou_parties (
        id             TEXT PRIMARY KEY,
        username       TEXT NOT NULL,
        graine         BIGINT NOT NULL,
        source         TEXT NOT NULL DEFAULT 'serveur',
        perso          INTEGER,
        cree_le        TIMESTAMPTZ NOT NULL DEFAULT now(),
        fini_le        TIMESTAMPTZ,
        score_declare  INTEGER,
        score_rejoue   INTEGER,
        verdict        TEXT NOT NULL DEFAULT 'en_cours',
        raison         TEXT NOT NULL DEFAULT '',
        coups          TEXT NOT NULL DEFAULT '',
        nb_coups       INTEGER NOT NULL DEFAULT 0,
        duree_ms       INTEGER NOT NULL DEFAULT 0,
        rythme         JSONB,
        accord         JSONB,
        ia_detenteur   BOOLEAN NOT NULL DEFAULT false,
        tournoi        BOOLEAN NOT NULL DEFAULT false
      );
      CREATE INDEX IF NOT EXISTS idx_swapou_parties_user ON swapou_parties(LOWER(username), cree_le DESC);
      CREATE INDEX IF NOT EXISTS idx_swapou_parties_date ON swapou_parties(cree_le DESC);
      -- Le rejeu décisif : ce qui a été décidé, et de quoi.
      --   classe          : le score est entré au classement (rejeu, ou l'admin) ;
      --   classe_par      : 'rejeu' ou 'admin' ;
      --   ranking_id, data, fd : où le score devait aller, sa donnée (le
      --             perso), et si le joueur avait encore un FD — de quoi le
      --             classer à la main plus tard ;
      --   essai           : une partie d'essai (jamais classée ; ses combos
      --             comptent comme les autres) ;
      --   duree_serveur_ms : de la graine donnée au score reçu, à l'horloge du
      --             serveur (duree_ms, elle, est déclarée par le navigateur) ;
      --   temps_jeu_ms    : la durée minimale de la partie, d'après le rejeu ;
      --   combos          : les combos tombés dans la partie, comptés au rejeu ;
      --   combos_comptes  : déjà ajoutés au compteur du joueur (une fois).
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS classe BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS classe_par TEXT NOT NULL DEFAULT '';
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS ranking_id TEXT NOT NULL DEFAULT '';
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS data TEXT NOT NULL DEFAULT '';
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS fd BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS essai BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS duree_serveur_ms INTEGER;
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS temps_jeu_ms INTEGER;
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS combos JSONB;
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS combos_comptes BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE swapou_parties ADD COLUMN IF NOT EXISTS indices JSONB;

      -- LES COMBOS DE SWAPOU, TENUS PAR LE SERVEUR. Le jeu les comptait dans
      -- la fiche (« $combos » du slot 0), que le navigateur écrit à sa guise :
      -- le serveur les compte désormais lui-même, au rejeu des parties.
      --   verifies : les combos des parties rejouées conformes (11 cases, de
      --              la confiture de fraise au cocktail swapolotof) ;
      --   herites  : ce que la fiche disait à la mise en service — gardé à
      --              part, ni effacé ni cru : l'admin décide (herites_note dit
      --              ce qui en a été fait).
      -- La fiche montre herites + verifies ; le picto d'un combo vient au
      -- cinquième.
      CREATE TABLE IF NOT EXISTS swapou_combos (
        username     TEXT PRIMARY KEY,
        verifies     JSONB NOT NULL DEFAULT '[]',
        herites      JSONB NOT NULL DEFAULT '[]',
        herites_le   TIMESTAMPTZ NOT NULL DEFAULT now(),
        herites_note TEXT NOT NULL DEFAULT '',
        maj_le       TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      -- LES PARTIES VÉRIFIÉES des autres jeux classés au challenge : l'Arbre
      -- creux de MiniPixiz et l'arcade de Mini-Fever (antitricheLight.js). Le
      -- serveur donne la graine et un jeton au départ, le navigateur rend le
      -- journal de la partie, le serveur la rejoue. Contrairement à Swapou, le
      -- verdict DÉCIDE : seul un score rejoué conforme entre au classement
      -- (colonne classe). L'admin relit tout ici, et peut classer à la main une
      -- partie écartée (colonne valide_par).
      --   jeu     : 'minipixiz' (l'arbre) ou 'minifever' (l'arcade) ;
      --   source  : 'serveur' (jeton du serveur), 'saveScore' / 'bureau' (un
      --             score arrivé sans partie : refusé ou non vérifiable) ;
      --   verdict : 'en_cours', 'conforme', 'ecart', 'divergent', 'refuse',
      --             'non_verifiable' ;
      --   indices : les signaux faibles (pauses très longues, cadence…), qui
      --             n'écartent rien seuls mais se lisent.
      CREATE TABLE IF NOT EXISTS parties_verifiees (
        id             TEXT PRIMARY KEY,
        jeu            TEXT NOT NULL,
        username       TEXT NOT NULL,
        graine         BIGINT NOT NULL DEFAULT 0,
        mode           INTEGER NOT NULL DEFAULT 0,
        source         TEXT NOT NULL DEFAULT 'serveur',
        cree_le        TIMESTAMPTZ NOT NULL DEFAULT now(),
        fini_le        TIMESTAMPTZ,
        jour           TEXT NOT NULL DEFAULT '',
        score_declare  INTEGER,
        score_verifie  INTEGER,
        verdict        TEXT NOT NULL DEFAULT 'en_cours',
        raison         TEXT NOT NULL DEFAULT '',
        indices        JSONB,
        details        JSONB,
        classe         BOOLEAN NOT NULL DEFAULT false,
        duree_ms       INTEGER NOT NULL DEFAULT 0,
        temps_jeu_ms   INTEGER NOT NULL DEFAULT 0,
        journal        TEXT NOT NULL DEFAULT '',
        valide_par     TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_parties_verifiees_user ON parties_verifiees(LOWER(username), cree_le DESC);
      CREATE INDEX IF NOT EXISTS idx_parties_verifiees_jeu ON parties_verifiees(jeu, fini_le DESC);

      -- LES ALERTES DE TRICHE — le registre commun de tout ce qui a été
      -- écarté ou paraît louche : une partie Swapou qui ne se rejoue pas, un
      -- score implausible, une porte de côté refusée, une sauvegarde qui
      -- gonfle sans partie… Chaque mécanisme y écrit par signalerTriche
      -- (server.js) ; l'admin les lit, les classe, et agit (onglet Alertes).
      --   gravite : 'info' | 'suspect' | 'grave' ;
      --   statut  : 'ouverte' | 'classee' (sans suite) | 'traitee' (sanctionnée).
      CREATE TABLE IF NOT EXISTS alertes_triche (
        id          BIGSERIAL PRIMARY KEY,
        cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
        username    TEXT NOT NULL,
        jeu         TEXT NOT NULL DEFAULT '',
        type        TEXT NOT NULL,
        gravite     TEXT NOT NULL DEFAULT 'suspect',
        resume      TEXT NOT NULL DEFAULT '',
        details     JSONB,
        statut      TEXT NOT NULL DEFAULT 'ouverte',
        traite_par  TEXT NOT NULL DEFAULT '',
        traite_le   TIMESTAMPTZ,
        note        TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_alertes_triche_user ON alertes_triche(LOWER(username), cree_le DESC);
      CREATE INDEX IF NOT EXISTS idx_alertes_triche_statut ON alertes_triche(statut, cree_le DESC);

      -- L'HISTORIQUE DES SAUVEGARDES. Les fiches de jeu (fruti_slots) sont
      -- écrites par le navigateur, et portent ce qui donne pictos, records et
      -- statistiques. À chaque écriture, le serveur compare les champs qui
      -- comptent (historiserSlot, server.js) et range ici, champ par champ, la
      -- valeur d'avant et celle d'après — rien quand rien de sensible n'a
      -- bougé. Avec l'IP et l'appareil : six mois de rétention (RGPD_IP_JOURS).
      --   canal : 'http' (/api/saveFrutiSlot) ou 'fil' (la socket du bureau).
      CREATE TABLE IF NOT EXISTS historique_slots (
        id          BIGSERIAL PRIMARY KEY,
        cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
        username    TEXT NOT NULL,
        jeu         TEXT NOT NULL,
        slot        SMALLINT NOT NULL DEFAULT 0,
        champ       TEXT NOT NULL,
        avant       TEXT,
        apres       TEXT,
        ip          TEXT NOT NULL DEFAULT '',
        appareil    TEXT NOT NULL DEFAULT '',
        navigateur  TEXT NOT NULL DEFAULT '',
        canal       TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_historique_slots_user ON historique_slots(LOWER(username), cree_le DESC);
      CREATE INDEX IF NOT EXISTS idx_historique_slots_date ON historique_slots(cree_le);

      -- LES SANCTIONS de l'onglet Alertes. L'exclusion des classements : ses
      -- nouveaux scores ne sont plus classés (persistScore) et partent en
      -- alerte ; on la lève en supprimant la ligne. Les pictos retirés : la
      -- prochaine sauvegarde ne les redonne pas (extractGameItemsFromSlot).
      CREATE TABLE IF NOT EXISTS triche_exclusions (
        username  TEXT PRIMARY KEY,
        depuis    TIMESTAMPTZ NOT NULL DEFAULT now(),
        par       TEXT NOT NULL DEFAULT '',
        motif     TEXT NOT NULL DEFAULT ''
      );
      -- LES BANS PAR JEU, à durée : le joueur ne se classe plus à CE jeu
      -- (classements, médailles, tournois) jusqu'à « fin » — NULL : définitif.
      -- Une ligne par sanction, jamais effacée : c'est l'historique qui fait
      -- l'échelon de la suivante (barème progressif). « annule » : levé parce
      -- que c'était une erreur — ne compte pas dans le barème.
      CREATE TABLE IF NOT EXISTS bans_jeu (
        id          SERIAL PRIMARY KEY,
        username    TEXT NOT NULL,
        jeu         TEXT NOT NULL,
        debut       TIMESTAMPTZ NOT NULL DEFAULT now(),
        fin         TIMESTAMPTZ,
        echelon     INTEGER NOT NULL DEFAULT 1,
        motif       TEXT NOT NULL DEFAULT '',
        par         TEXT NOT NULL DEFAULT '',
        leve_le     TIMESTAMPTZ,
        leve_par    TEXT NOT NULL DEFAULT '',
        leve_motif  TEXT NOT NULL DEFAULT '',
        annule      BOOLEAN NOT NULL DEFAULT false
      );
      CREATE INDEX IF NOT EXISTS idx_bans_jeu_user ON bans_jeu(username, jeu);
      -- LES PARTIES TRACÉES : chaque score qui passe par /api/saveScore (les
      -- jeux qui ne se rejouent pas : Kaluga, MotionBall, Burning Kiwi…), avec
      -- ce qu'on en sait — la durée mesurée par le SERVEUR quand le jeu a
      -- annoncé son début (/api/partie/debut), le temps de jeu et le relevé que
      -- le jeu déclare (statistiques, combos), et ce que le serveur a répondu.
      CREATE TABLE IF NOT EXISTS parties_tracees (
        id                SERIAL PRIMARY KEY,
        username          TEXT NOT NULL,
        jeu               TEXT NOT NULL,
        ranking_id        TEXT NOT NULL DEFAULT '',
        score             BIGINT NOT NULL DEFAULT 0,
        data              TEXT NOT NULL DEFAULT '',
        debut             TIMESTAMPTZ,
        fin               TIMESTAMPTZ NOT NULL DEFAULT now(),
        jour              TEXT NOT NULL DEFAULT '',
        duree_serveur_ms  INTEGER,
        duree_jeu_ms      INTEGER,
        releve            JSONB,
        reponse           JSONB
      );
      CREATE INDEX IF NOT EXISTS idx_parties_tracees_user ON parties_tracees(username, fin DESC);
      CREATE INDEX IF NOT EXISTS idx_parties_tracees_jeu ON parties_tracees(jeu, fin DESC);
      -- Le verdict du contrôle d'une partie quand le jeu en a un (MiniCorridor :
      -- le rejeu et le chronomètre — voir « LE CONTRÔLE » dans server.js).
      ALTER TABLE parties_tracees ADD COLUMN IF NOT EXISTS verif JSONB;
      CREATE TABLE IF NOT EXISTS triche_pictos_retires (
        username   TEXT NOT NULL,
        item_name  TEXT NOT NULL,
        par        TEXT NOT NULL DEFAULT '',
        le         TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (username, item_name)
      );

      -- LES NOTES DE CHAMPIONNAT, tenues par le serveur (Grapiz, Frutibandas,
      -- Frutisnake). La fiche { l, ls } vivait seulement dans un slot de la
      -- fruticarte, que le navigateur peut écrire : la note d'Elo de départ
      -- s'y lisait, donc s'y gonflait. Elle vit désormais ici, écrite après
      -- chaque partie classée ; le slot n'en est plus qu'une copie.
      --   origine : 'partie' (écrite par l'Elo du serveur) | 'reprise'
      --             (la fiche du slot reprise telle quelle, la première fois).
      CREATE TABLE IF NOT EXISTS notes_championnat (
        username   TEXT NOT NULL,
        jeu        TEXT NOT NULL,
        note       INTEGER NOT NULL,
        fiche      JSONB NOT NULL,
        origine    TEXT NOT NULL DEFAULT 'partie',
        maj        TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (username, jeu)
      );

      -- LE JOURNAL DES CONNEXIONS, pour démasquer les multi-comptes. Une ligne
      -- par joueur, par jour, par adresse et par appareil — les connexions
      -- suivantes du même jour ne font que monter le compteur. On y range
      -- l'adresse TELLE QUE REÇUE (la chaîne X-Forwarded-For entière et
      -- l'adresse de la socket), sans rien décider : c'est l'admin qui lit.
      -- Six mois de rétention (RGPD_IP_JOURS), comme l'IP d'inscription.
      CREATE TABLE IF NOT EXISTS connexions (
        id         SERIAL PRIMARY KEY,
        username   TEXT NOT NULL,
        jour       TEXT NOT NULL,
        ip         TEXT NOT NULL DEFAULT '',
        xff        TEXT NOT NULL DEFAULT '',
        socket_ip  TEXT NOT NULL DEFAULT '',
        appareil   TEXT NOT NULL DEFAULT '',
        navigateur TEXT NOT NULL DEFAULT '',
        origine    TEXT NOT NULL DEFAULT '',
        premiere   TIMESTAMPTZ NOT NULL DEFAULT now(),
        derniere   TIMESTAMPTZ NOT NULL DEFAULT now(),
        n          INTEGER NOT NULL DEFAULT 1,
        UNIQUE (username, jour, ip, appareil)
      );
      CREATE INDEX IF NOT EXISTS idx_connexions_ip ON connexions(ip);
      CREATE INDEX IF NOT EXISTS idx_connexions_appareil ON connexions(appareil) WHERE appareil <> '';
      CREATE INDEX IF NOT EXISTS idx_connexions_user ON connexions(LOWER(username), derniere DESC);

      -- Chat auto-moderation: words triggering an instant totoché. Matched
      -- case-insensitively on the accent-stripped message, with word
      -- boundaries (so "pdf" doesn't hit "pd"). Edited live from /admin.
      CREATE TABLE IF NOT EXISTS chat_banned_words (
        id   SERIAL PRIMARY KEY,
        word TEXT NOT NULL UNIQUE
      );

      -- Forum censorship pairs (word -> replacement). Applied
      -- case-insensitively with word boundaries to forum titles/posts.
      CREATE TABLE IF NOT EXISTS forum_word_replacements (
        id          SERIAL PRIMARY KEY,
        word        TEXT NOT NULL UNIQUE,
        replacement TEXT NOT NULL
      );

      -- Password reset tokens. We store only a SHA-256 HASH of the token (never
      -- the token itself), so a DB leak can't be used to reset accounts. One
      -- row per request; expires after a short window and is single-use.
      CREATE TABLE IF NOT EXISTS password_resets (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
        token_hash  TEXT NOT NULL,
        expires_at  TIMESTAMPTZ NOT NULL,
        used_at     TIMESTAMPTZ,
        created_at  TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_password_resets_hash ON password_resets(token_hash);

      -- LA PRÉSENCE, JOUR PAR JOUR (heure de Paris). Une ligne par Frutiz et par
      -- jour où il s'est montré : c'est le « connectés aujourd'hui » du parc,
      -- et l'historique de l'onglet Statistiques de l'admin. last_login ne
      -- garde que la dernière date — il ne sait pas dire qui était là mardi.
      CREATE TABLE IF NOT EXISTS presence_jour (
        jour      TEXT NOT NULL,
        username  TEXT NOT NULL,
        PRIMARY KEY (jour, username)
      );
      -- Ce que le jour a eu de remarquable : le pic de connectés simultanés
      -- (et son heure), les parties classées par jeu ({ "bkiwi": 12, … }).
      CREATE TABLE IF NOT EXISTS stats_jour (
        jour      TEXT PRIMARY KEY,
        pic       INTEGER NOT NULL DEFAULT 0,
        pic_at    TIMESTAMPTZ,
        parties   JSONB NOT NULL DEFAULT '{}'::jsonb
      );
      -- L'ACTIVITÉ DE CHACUN, jour par jour : les minutes où il a vraiment
      -- interagi (une trame de chat, une partie, un jeu ouvert à l'écran), le
      -- nombre de sessions qu'elles font (une pause de plus d'un quart d'heure
      -- en ouvre une autre), et ses messages dans les salons.
      CREATE TABLE IF NOT EXISTS activite_jour (
        jour      TEXT NOT NULL,
        username  TEXT NOT NULL,
        minutes   INTEGER NOT NULL DEFAULT 0,
        sessions  INTEGER NOT NULL DEFAULT 0,
        chat      INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (jour, username)
      );
      -- Qui a joué à quoi, jour par jour (les parties classées de stats_jour,
      -- mais par joueur) : de quoi compter les joueurs DIFFÉRENTS d'un jeu.
      CREATE TABLE IF NOT EXISTS parties_joueur_jour (
        jour      TEXT NOT NULL,
        username  TEXT NOT NULL,
        jeu       TEXT NOT NULL,
        n         INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (jour, username, jeu)
      );
      -- La partie du jour (1re, 2e…) qui a fait le meilleur score du jour d'un
      -- classement du Challenge : l'infobulle « obtenu à la 4e partie ».
      CREATE TABLE IF NOT EXISTS partie_record_jour (
        jour        TEXT NOT NULL,
        username    TEXT NOT NULL,
        ranking_id  TEXT NOT NULL,
        partie      INTEGER NOT NULL,
        PRIMARY KEY (jour, username, ranking_id)
      );

      -- LES RECORDS DE MINI-CORRIDOR, MODE PAR MODE (« classique », « challenge »).
      -- Le record personnel de chaque joueur, hors du roulement du jour : le
      -- classement se vide chaque nuit et changera de mode à la bascule vers
      -- Mini-Corridor 2 — pas cette table. Une ligne par joueur et par mode,
      -- attachée au compte (elle le suit s'il change de pseudo).
      CREATE TABLE IF NOT EXISTS corridor_records (
        user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
        mode        TEXT NOT NULL,
        score       BIGINT NOT NULL,
        data        TEXT DEFAULT '',
        record_at   TIMESTAMPTZ,
        source      TEXT DEFAULT '',
        updated_at  TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (user_id, mode)
      );

      -- LA CARTE DE POULPI (la cartouche de la Mini Frusion) : ce que montre sa
      -- fruticard — meilleur score, niveau atteint, fins de partie, combos.
      -- Une ligne par joueur, attachée au compte ; seul le serveur l'écrit,
      -- après avoir rejoué la partie.
      CREATE TABLE IF NOT EXISTS poulpi_cartes (
        user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        data        JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- LA CARTE DE ZIBAL (la cartouche de la Mini Frusion) : le dernier niveau
      -- ouvert, le record du mode Challenge et le meilleur temps à chaque
      -- niveau d'entraînement. Une ligne par joueur ; seul le serveur l'écrit.
      CREATE TABLE IF NOT EXISTS zibal_cartes (
        user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        data        JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at  TIMESTAMPTZ DEFAULT now()
      );

      -- Tracks one-off data migrations that can't be expressed as idempotent
      -- DDL (e.g. a one-time UPDATE that must NOT re-run on later boots).
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name        TEXT PRIMARY KEY,
        applied_at  TIMESTAMPTZ DEFAULT now()
      );
    `);

    // One-time reconciliation: needs_bouille used to default to true, which —
    // combined with the onident gate that force-opens the editor when the flag
    // is set — re-opened the editbouille editor on EVERY login for essentially
    // every user. The flag now means only "an admin asked this user to redo
    // their bouille", so clear the historical blanket-true values once. Brand
    // new accounts still get the editor on first connect via the separate
    // default-bouille check, and admin re-triggers set after this runs are
    // preserved (the migration is recorded and never re-runs).
    const BOUILLE_FLAG_MIGRATION = 'needs_bouille_admin_only_2026_06';
    const already = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [BOUILLE_FLAG_MIGRATION]);
    if (already.rowCount === 0) {
      const res = await client.query('UPDATE users SET needs_bouille = false WHERE needs_bouille = true');
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [BOUILLE_FLAG_MIGRATION]);
      console.log(`[DB] migration ${BOUILLE_FLAG_MIGRATION}: cleared needs_bouille on ${res.rowCount} user(s)`);
    }

    console.log('[DB] Schema initialized');
  } finally {
    client.release();
  }
}

// Les comptes dont la série de connexion quotidienne a atteint `n` jours, et
// qui n'ont pas encore l'article `shopId` (les cadeaux des 100 et des 200 jours,
// cf. server.js offrirCadeauSerie) : de quoi rattraper ceux que le premier
// passage avait manqués.
async function seriesSansArticle(n, shopId) {
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.fbouille, u.daily_streak FROM users u
      WHERE u.daily_streak >= $1
        AND NOT EXISTS (SELECT 1 FROM user_accessories a WHERE a.user_id = u.id AND a.shop_id = $2)
      ORDER BY u.daily_streak DESC`,
    [Math.trunc(Number(n) || 0), Math.trunc(Number(shopId) || 0)]);
  return rows;
}

async function findUserByUsername(username) {
  const { rows } = await pool.query(
    'SELECT * FROM users WHERE username = $1',
    [username]
  );
  return rows[0] || null;
}

/*
 * LES PSEUDOS QUI COMMENCENT PAR… — l'annuaire des @mentions.
 *
 * Le chat complétait sur les gens du salon, et à défaut sur le Bouilloscope :
 * une collection de bouilles, pas un registre de comptes. Un joueur qui n'y
 * figure pas ne se proposait donc jamais, et le forum, où l'on nomme des gens
 * qui ne sont pas là, n'avait rien du tout.
 *
 * `username` porte l'index primaire et n'a que des minuscules à l'écriture :
 * le préfixe se compare tel quel, sans `LOWER()` qui empêcherait l'index de
 * servir. `display_name` garde la casse choisie par le joueur — c'est elle
 * qu'on rend, puisque c'est elle qu'il faut écrire.
 */
async function searchUsernames(prefix, limit = 10) {
  const p = String(prefix || '').toLowerCase();
  if (!p) return [];
  const { rows } = await pool.query(
    `SELECT username, display_name FROM users
      WHERE username LIKE $1 || '%'
      ORDER BY username LIMIT $2`,
    [p, Math.max(1, Math.min(50, Number(limit) || 10))]
  );
  return rows.map((r) => String(r.display_name || r.username));
}

// Case-insensitive email lookup for password reset. Returns the first match
// (emails are stored lowercased on register, but be tolerant of legacy rows).
async function findUserByEmail(email) {
  const { rows } = await pool.query(
    'SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
    [String(email || '')]
  );
  return rows[0] || null;
}

// ── Password reset tokens (token stored hashed; single-use; expiring) ──
async function createPasswordReset(userId, tokenHash, expiresAt) {
  await pool.query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt]
  );
}
// Return a still-valid (unused, unexpired) reset row for this token hash, with
// the owning username joined in.
async function findValidPasswordReset(tokenHash) {
  const { rows } = await pool.query(
    `SELECT pr.id, pr.user_id, u.username
       FROM password_resets pr JOIN users u ON u.id = pr.user_id
      WHERE pr.token_hash = $1 AND pr.used_at IS NULL AND pr.expires_at > now()
      LIMIT 1`,
    [tokenHash]
  );
  return rows[0] || null;
}
async function markPasswordResetUsed(id) {
  await pool.query(`UPDATE password_resets SET used_at = now() WHERE id = $1`, [id]);
}
// Invalidate any outstanding resets for a user (e.g. after a successful reset
// or a new request) so old links can't be replayed.
async function invalidateUserPasswordResets(userId) {
  await pool.query(
    `UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`,
    [userId]
  );
}

async function createUser(username, password, email = null, referral = {}) {
  // referral = { referredBy, registerIp, deviceToken, referralState }. referredBy
  // non nul ⇒ on horodate l'arrivée du filleul (referred_at).
  // L'inscription ne demande QUE pseudo, code secret et e-mail facultatif : la
  // date de naissance se renseigne plus tard, dans la fiche, si on veut.
  const r = referral || {};
  const referredBy = r.referredBy || null;
  const { rows } = await pool.query(
    `INSERT INTO users (username, password, email, referred_by, register_ip, device_token, referral_state, referred_at,
                        device_token_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, ${referredBy ? 'now()' : 'NULL'},
             ${r.deviceToken ? 'now()' : 'NULL'})
     ON CONFLICT (username) DO NOTHING
     RETURNING *`,
    [username, password, email, referredBy, r.registerIp || '', r.deviceToken || '', r.referralState || 'none']
  );
  return rows[0] || null;
}

// Liste des parrainages (filleuls) pour la revue admin / l'écran « Mes filleuls ».
// Si sponsor est fourni, on filtre sur ce parrain ; sinon on renvoie tout.
async function listReferrals(sponsor = null) {
  const where = sponsor ? 'WHERE referred_by = $1' : 'WHERE referred_by IS NOT NULL';
  const params = sponsor ? [String(sponsor).toLowerCase()] : [];
  const { rows } = await pool.query(
    `SELECT username, display_name, referred_by, register_ip, device_token,
            referral_state, referral_flag, referred_at, xp, created_at
     FROM users ${where} ORDER BY referred_at DESC NULLS LAST, created_at DESC LIMIT 2000`,
    params
  );
  return rows;
}

// Un autre compte utilise-t-il déjà ce jeton d'appareil ? (anti multi-compte)
async function findUsernameByDeviceToken(token) {
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT username FROM users WHERE device_token = $1 LIMIT 1`,
    [String(token)]
  );
  return rows[0] ? rows[0].username : null;
}

// Compte les comptes déjà récompensés pour une IP donnée (plafond anti-abus).
async function countRewardedByIp(ip) {
  if (!ip) return 0;
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM users WHERE register_ip = $1 AND referral_state = 'rewarded'`,
    [String(ip)]
  );
  return rows[0] ? rows[0].n : 0;
}

async function updateUser(username, fields) {
  const keys = Object.keys(fields);
  if (keys.length === 0) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  sets.push('updated_at = now()');
  const values = keys.map((k) => fields[k]);
  await pool.query(
    `UPDATE users SET ${sets.join(', ')} WHERE username = $1`,
    [username, ...values]
  );
}

// Crédit ATOMIQUE de kikooz (kikooz = kikooz + delta) : sûr même si le joueur
// est hors ligne et gagne plusieurs médailles le même jour, ou se connecte au
// même instant (pas de lecture-modif-écriture côté application). Renvoie le
// nouveau solde, ou null si l'utilisateur n'existe pas.
async function incrementKikooz(username, delta) {
  const { rows } = await pool.query(
    `UPDATE users SET kikooz = kikooz + $2, updated_at = now() WHERE username = $1 RETURNING kikooz`,
    [username, Math.trunc(Number(delta) || 0)]
  );
  return rows[0] ? rows[0].kikooz : null;
}

// Crédit ATOMIQUE d'XP pour un joueur hors ligne (même raison qu'incrementKikooz).
// Renvoie le nouveau total, ou null si l'utilisateur n'existe pas.
async function incrementXp(username, delta) {
  const { rows } = await pool.query(
    `UPDATE users SET xp = COALESCE(xp, 0) + $2, updated_at = now() WHERE username = $1 RETURNING xp`,
    [username, Math.trunc(Number(delta) || 0)]
  );
  return rows[0] ? Number(rows[0].xp) : null;
}

// ── Les alertes de triche (cf. la table alertes_triche) ──
// Une action de l'admin (type 'action_admin') s'écrit d'emblée traitée, avec
// son auteur et sa note : c'est une trace, pas une alerte à instruire.
async function ajouterAlerteTriche(a) {
  const traitee = !!a.statut && a.statut !== 'ouverte';
  const { rows } = await pool.query(
    `INSERT INTO alertes_triche (username, jeu, type, gravite, resume, details, statut, traite_par, traite_le, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, cree_le`,
    [String(a.username || '').toLowerCase(), String(a.jeu || ''), String(a.type || ''),
      String(a.gravite || 'suspect'), String(a.resume || '').slice(0, 500), a.details ? JSON.stringify(a.details) : null,
      traitee ? String(a.statut) : 'ouverte', String(a.traitePar || ''), traitee ? new Date() : null,
      String(a.note || '').slice(0, 500)]);
  return rows[0];
}
async function listerAlertesTriche({ statut = '', username = '', jeu = '', gravite = '', type = '', limite = 200 } = {}) {
  const conds = [], vals = [];
  if (statut) { vals.push(statut); conds.push('statut = $' + vals.length); }
  if (username) { vals.push(String(username).toLowerCase()); conds.push('LOWER(username) = $' + vals.length); }
  if (jeu) { vals.push(jeu); conds.push('jeu = $' + vals.length); }
  if (gravite) { vals.push(gravite); conds.push('gravite = $' + vals.length); }
  if (type) { vals.push(type); conds.push('type = $' + vals.length); }
  vals.push(Math.max(1, Math.min(2000, Math.trunc(Number(limite) || 200))));
  const { rows } = await pool.query(
    'SELECT * FROM alertes_triche ' + (conds.length ? 'WHERE ' + conds.join(' AND ') : '')
      + ' ORDER BY cree_le DESC LIMIT $' + vals.length, vals);
  return rows;
}
async function traiterAlerteTriche(id, statut, par, note) {
  const { rows } = await pool.query(
    `UPDATE alertes_triche SET statut = $2, traite_par = $3, traite_le = now(), note = $4
      WHERE id = $1 RETURNING *`, [Number(id), statut, String(par || ''), String(note || '').slice(0, 500)]);
  return rows[0] || null;
}
// ── Les notes de Championnat (cf. la table notes_championnat) ──
async function listerNotesChampionnat() {
  const { rows } = await pool.query('SELECT username, jeu, note, fiche, origine FROM notes_championnat');
  return rows;
}
async function ecrireNoteChampionnat(username, jeu, fiche, origine = 'partie') {
  const ls = Array.isArray(fiche && fiche.ls) ? fiche.ls : [];
  await pool.query(
    `INSERT INTO notes_championnat (username, jeu, note, fiche, origine, maj)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (username, jeu) DO UPDATE
       SET note = EXCLUDED.note, fiche = EXCLUDED.fiche, origine = EXCLUDED.origine, maj = now()`,
    [String(username).toLowerCase(), String(jeu), Math.round(Number(ls[0]) || 0),
      JSON.stringify({ l: fiche && fiche.l, ls }), String(origine || 'partie')]);
}

// Le décompte par joueur : combien d'alertes, de quelle gravité, ouvertes ou
// non. Les actions de l'admin n'y comptent pas : ce sont des suites, pas des
// soupçons.
async function compterAlertesTriche(jours = 90) {
  const { rows } = await pool.query(
    `SELECT LOWER(username) AS username, COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE statut = 'ouverte')::int AS ouvertes,
            COUNT(*) FILTER (WHERE gravite = 'grave')::int AS graves,
            MAX(cree_le) AS derniere
       FROM alertes_triche WHERE cree_le > now() - make_interval(days => $1)
        AND type <> 'action_admin'
      GROUP BY LOWER(username) ORDER BY graves DESC, ouvertes DESC, total DESC`,
    [Math.max(1, Math.trunc(Number(jours) || 90))]);
  return rows;
}

// ── L'historique des sauvegardes (cf. la table historique_slots) ──
// Une écriture de fiche = quelques lignes, une par champ sensible qui a bougé.
async function ajouterHistoriqueSlots(lignes) {
  if (!Array.isArray(lignes) || !lignes.length) return 0;
  const vals = [], parts = [];
  for (const l of lignes) {
    const b = vals.length;
    vals.push(String(l.username || '').toLowerCase(), String(l.jeu || ''), Math.trunc(Number(l.slot) || 0),
      String(l.champ || '').slice(0, 120), l.avant == null ? null : String(l.avant).slice(0, 300),
      l.apres == null ? null : String(l.apres).slice(0, 300), String(l.ip || '').slice(0, 64),
      String(l.appareil || '').slice(0, 80), String(l.navigateur || '').slice(0, 200), String(l.canal || '').slice(0, 10));
    parts.push('(' + Array.from({ length: 10 }, (_, i) => '$' + (b + i + 1)).join(', ') + ')');
  }
  const r = await pool.query(
    `INSERT INTO historique_slots (username, jeu, slot, champ, avant, apres, ip, appareil, navigateur, canal)
     VALUES ${parts.join(', ')}`, vals);
  return r.rowCount;
}
async function listerHistoriqueSlots({ username = '', jeu = '', limite = 300 } = {}) {
  const conds = [], vals = [];
  if (username) { vals.push(String(username).toLowerCase()); conds.push('LOWER(username) = $' + vals.length); }
  if (jeu) { vals.push(jeu); conds.push('jeu = $' + vals.length); }
  vals.push(Math.max(1, Math.min(3000, Math.trunc(Number(limite) || 300))));
  const { rows } = await pool.query(
    'SELECT * FROM historique_slots ' + (conds.length ? 'WHERE ' + conds.join(' AND ') : '')
      + ' ORDER BY cree_le DESC, id DESC LIMIT $' + vals.length, vals);
  return rows;
}
// Six mois, comme le journal des connexions : l'IP y figure.
async function purgerHistoriqueSlots(jours) {
  const r = await pool.query(
    'DELETE FROM historique_slots WHERE cree_le < now() - make_interval(days => $1)',
    [Math.max(1, Number(jours) || 0)]);
  return r.rowCount;
}
// A-t-il joué à ce jeu dernièrement ? Les parties classées (parties_joueur_jour,
// aujourd'hui ou hier — une partie finie à minuit moins une se sauve à minuit
// passé) et, pour Swapou, les parties à graine des dernières 24 heures.
async function partiesRecentesJoueur(username, jeu, jours) {
  const u = String(username || '').toLowerCase();
  const { rows } = await pool.query(
    `SELECT (SELECT COALESCE(SUM(n), 0) FROM parties_joueur_jour
              WHERE username = $1 AND jeu = $2 AND jour = ANY($3::text[]))::int AS parties,
            (SELECT COUNT(*) FROM swapou_parties
              WHERE LOWER(username) = $1 AND cree_le > now() - interval '24 hours')::int AS swapou`,
    [u, String(jeu || ''), (jours || []).map(String)]);
  return rows[0] || { parties: 0, swapou: 0 };
}

// ── Les sanctions de l'onglet Alertes ──
// L'exclusion des classements : un drapeau par joueur, relu au démarrage.
async function listerExclusionsClassement() {
  const { rows } = await pool.query('SELECT username, depuis, par, motif FROM triche_exclusions');
  return rows;
}
async function exclureDesClassements(username, par, motif) {
  await pool.query(
    `INSERT INTO triche_exclusions (username, par, motif) VALUES ($1, $2, $3)
     ON CONFLICT (username) DO UPDATE SET par = EXCLUDED.par, motif = EXCLUDED.motif`,
    [String(username || '').toLowerCase(), String(par || ''), String(motif || '').slice(0, 500)]);
}
async function leverExclusionClassement(username) {
  const r = await pool.query('DELETE FROM triche_exclusions WHERE username = $1', [String(username || '').toLowerCase()]);
  return r.rowCount;
}
// Les bans par jeu : tous, relus au démarrage (l'historique fait le barème).
async function listerBansJeu() {
  const { rows } = await pool.query('SELECT * FROM bans_jeu ORDER BY debut');
  return rows;
}
async function ajouterBanJeu(b) {
  const { rows } = await pool.query(
    `INSERT INTO bans_jeu (username, jeu, fin, echelon, motif, par)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [String(b.username || '').toLowerCase(), String(b.jeu || ''), b.fin ? new Date(b.fin) : null,
      Math.max(1, Number(b.echelon) || 1), String(b.motif || '').slice(0, 500), String(b.par || '')]);
  return rows[0];
}
async function leverBanJeu(id, par, motif, annule) {
  const { rows } = await pool.query(
    `UPDATE bans_jeu SET leve_le = now(), leve_par = $2, leve_motif = $3, annule = $4
      WHERE id = $1 AND leve_le IS NULL RETURNING *`,
    [Number(id), String(par || ''), String(motif || '').slice(0, 500), !!annule]);
  return rows[0] || null;
}
// ── Les parties tracées (jeux sans rejeu) ──
async function tracerPartie(p) {
  await pool.query(
    `INSERT INTO parties_tracees (username, jeu, ranking_id, score, data, debut, jour, duree_serveur_ms, duree_jeu_ms, releve, reponse, verif)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [String(p.username).toLowerCase(), String(p.jeu || ''), String(p.rankingId || ''), Math.round(Number(p.score) || 0),
      String(p.data || '').slice(0, 200), p.debut ? new Date(p.debut) : null, String(p.jour || ''),
      p.dureeServeurMs == null ? null : Math.round(p.dureeServeurMs), p.dureeJeuMs == null ? null : Math.round(p.dureeJeuMs),
      p.releve ? JSON.stringify(p.releve) : null, p.reponse ? JSON.stringify(p.reponse) : null,
      p.verif ? JSON.stringify(p.verif) : null]);
}
async function listerPartiesTracees(f) {
  const cond = ['fin >= $1'];
  const args = [f.depuis ? new Date(f.depuis) : new Date(0)];
  if (f.jeu) { args.push(String(f.jeu)); cond.push(`jeu = $${args.length}`); }
  if (f.username) { args.push(String(f.username).toLowerCase()); cond.push(`username = $${args.length}`); }
  args.push(Math.max(1, Math.min(Number(f.limit) || 300, 2000)));
  const { rows } = await pool.query(
    `SELECT id, username, jeu, ranking_id, score, data, debut, fin, jour, duree_serveur_ms, duree_jeu_ms, releve, reponse, verif
       FROM parties_tracees WHERE ${cond.join(' AND ')} ORDER BY fin DESC LIMIT $${args.length}`, args);
  return rows;
}
async function purgerPartiesTracees(jours) {
  const r = await pool.query('DELETE FROM parties_tracees WHERE fin < now() - make_interval(days => $1)',
    [Math.max(1, Number(jours) || 0)]);
  return r.rowCount;
}
// Les pictos retirés : la sauvegarde suivante ne doit pas les rendre.
async function listerPictosRetires() {
  const { rows } = await pool.query('SELECT username, item_name, par, le FROM triche_pictos_retires');
  return rows;
}
async function noterPictoRetire(username, itemName, par) {
  await pool.query(
    `INSERT INTO triche_pictos_retires (username, item_name, par) VALUES ($1, $2, $3)
     ON CONFLICT (username, item_name) DO NOTHING`,
    [String(username || '').toLowerCase(), String(itemName || ''), String(par || '')]);
}
async function oublierPictoRetire(username, itemName) {
  const r = await pool.query('DELETE FROM triche_pictos_retires WHERE username = $1 AND item_name = $2',
    [String(username || '').toLowerCase(), String(itemName || '')]);
  return r.rowCount;
}
// L'archive du Challenge d'un joueur, jour par jour (la fiche de suspicion
// en tire sa distribution habituelle par classement).
async function archiveChallengeDe(username, limite = 3000) {
  const { rows } = await pool.query(
    `SELECT ranking_id, day_key, score, data FROM challenge_score_archive
      WHERE LOWER(username) = LOWER($1) ORDER BY day_key DESC LIMIT $2`,
    [String(username || ''), Math.max(1, Math.min(Number(limite) || 3000, 10000))]);
  return rows;
}
// Une seule journée archivée d'un classement — l'annulation d'un score passé.
async function supprimerScoreArchiveJour(username, rankingId, jour) {
  const r = await pool.query(
    `DELETE FROM challenge_score_archive
      WHERE LOWER(username) = LOWER($1) AND ranking_id = $2 AND day_key = $3 RETURNING score`,
    [String(username || ''), String(rankingId || ''), String(jour || '')]);
  return r.rows;
}

// L'XP des médailles : inscrit au registre celles qui n'y sont pas encore, et
// rend les classements (ranking_id) qu'on vient d'y inscrire — ceux-là, et
// eux seuls, sont à payer. `medailles` : [{ rankingId, medal, xp }].
async function marquerXpMedailles(username, jour, medailles) {
  const nouvelles = [];
  for (const m of medailles || []) {
    const { rows } = await pool.query(
      `INSERT INTO challenge_medailles_xp (username, ranking_id, awarded_day, medal, xp)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING ranking_id`,
      [String(username).toLowerCase(), String(m.rankingId), String(jour), String(m.medal), Math.trunc(Number(m.xp) || 0)]);
    if (rows[0]) nouvelles.push(rows[0].ranking_id);
  }
  return nouvelles;
}

async function recordLogin(username) {
  await pool.query(
    `UPDATE users SET last_login = now() WHERE username = $1`,
    [username]
  );
}

async function createSession(sid, userId) {
  await pool.query(
    `INSERT INTO sessions (sid, user_id)
     VALUES ($1, $2)
     ON CONFLICT (sid) DO UPDATE SET user_id = $2`,
    [sid, userId]
  );
}

async function getSessionUser(sid) {
  const { rows } = await pool.query(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.sid = $1`,
    [sid]
  );
  return rows[0] || null;
}

async function deleteSession(sid) {
  await pool.query(`DELETE FROM sessions WHERE sid = $1`, [sid]);
}

/*
 * LES SESSIONS ENCORE VALABLES, pour les remettre en mémoire au démarrage.
 *
 * La table est tenue depuis toujours (createSession à la connexion,
 * deleteSession à la déconnexion, purgerSessionsAnciennes pour la rétention)
 * mais personne ne la RELISAIT : un redémarrage — et le disque est éphémère
 * là où le site est déployé — oubliait toutes les sessions d'un coup. On rend
 * ici ce qui a moins de `jours` jours, sid, pseudo et date ; le serveur les
 * garde dormantes et ne réveille chacune qu'à son premier appel.
 */
async function loadSessions(jours) {
  const { rows } = await pool.query(
    `SELECT s.sid, u.username, s.created_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.created_at > now() - make_interval(days => $1)`,
    [Math.max(1, Number(jours) || 1)]
  );
  return rows.map((r) => ({
    sid: r.sid,
    username: r.username,
    createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
  }));
}

async function getUserItems(userId) {
  const { rows } = await pool.query(
    'SELECT item_id FROM user_items WHERE user_id = $1',
    [userId]
  );
  return rows.map((r) => r.item_id);
}

async function setUserItems(userId, itemIds) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM user_items WHERE user_id = $1', [userId]);
    if (itemIds.length > 0) {
      const values = itemIds.map((id, i) => `($1, $${i + 2})`).join(', ');
      await client.query(
        `INSERT INTO user_items (user_id, item_id) VALUES ${values} ON CONFLICT DO NOTHING`,
        [userId, ...itemIds]
      );
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

async function upsertScore(userId, rankingId, score, data) {
  await pool.query(
    `INSERT INTO scores (user_id, ranking_id, score, data)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, ranking_id)
     DO UPDATE SET score = $3, data = $4, updated_at = now()`,
    [userId, rankingId, score, data]
  );
}

async function getScores(rankingId) {
  const { rows } = await pool.query(
    `SELECT u.username, s.score, s.data, s.updated_at
     FROM scores s JOIN users u ON u.id = s.user_id
     WHERE s.ranking_id = $1
     ORDER BY s.score DESC`,
    [rankingId]
  );
  return rows;
}

async function upsertFrutiSlot(userId, game, slotId, data) {
  await pool.query(
    `INSERT INTO fruti_slots (user_id, game, slot_id, data)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, game, slot_id)
     DO UPDATE SET data = $4, updated_at = now()`,
    [userId, game, slotId, data]
  );
}

async function deleteFrutiSlotsForGame(userId, game) {
  await pool.query(
    `DELETE FROM fruti_slots WHERE user_id = $1 AND game = $2`,
    [userId, game]
  );
}

async function getFrutiSlots(userId, game) {
  const { rows } = await pool.query(
    'SELECT slot_id, data FROM fruti_slots WHERE user_id = $1 AND game = $2',
    [userId, game]
  );
  const slots = {};
  for (const r of rows) {
    slots[r.slot_id] = r.data;
  }
  return slots;
}

async function getAllFrutiSlot0(userId) {
  const { rows } = await pool.query(
    'SELECT game, data FROM fruti_slots WHERE user_id = $1 AND slot_id = 0',
    [userId]
  );
  return rows;
}

// Toutes les cartes slot 0 d'un jeu, avec le pseudo de leur propriétaire.
// Sert au backfill des records du Club : re-balayer les progressions déjà
// importées pour publier rétroactivement leurs records dans l'archive.
async function getSlot0ForGame(game) {
  const { rows } = await pool.query(
    `SELECT u.username, fs.data, fs.updated_at
       FROM fruti_slots fs JOIN users u ON u.id = fs.user_id
      WHERE fs.game = $1 AND fs.slot_id = 0`,
    [game]
  );
  return rows;
}

async function getAllFrutiSlots(userId) {
  const { rows } = await pool.query(
    'SELECT game, slot_id, data FROM fruti_slots WHERE user_id = $1',
    [userId]
  );
  const result = {};
  for (const r of rows) {
    if (!result[r.game]) result[r.game] = {};
    result[r.game][r.slot_id] = r.data;
  }
  return result;
}

async function addAccessory(userId, acc) {
  await pool.query(
    `INSERT INTO user_accessories (user_id, acc_id, shop_id, name, value, quantity, price)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [userId, acc.id, acc.shopId || null, acc.n || '', acc.v || '', acc.q || '', acc.p || '']
  );
}

// Les lignes d'inventaire qui ne sont ni une bouille de 24 caractères ni un
// fond d'écran (`wp:`) — les dons d'avant le correctif de la fiche joueur.
async function accessoiresIncomplets() {
  const { rows } = await pool.query(
    `SELECT a.id, a.user_id, a.acc_id, a.shop_id, a.name, a.value, u.username, u.fbouille
       FROM user_accessories a JOIN users u ON u.id = a.user_id
      WHERE length(coalesce(a.value, '')) <> 24 AND coalesce(a.value, '') NOT LIKE 'wp:%'
      ORDER BY a.id`);
  return rows;
}

async function corrigerValeurAccessoire(rowId, value) {
  await pool.query('UPDATE user_accessories SET value = $2 WHERE id = $1', [rowId, String(value)]);
}

async function getUserAccessories(userId) {
  const { rows } = await pool.query(
    'SELECT * FROM user_accessories WHERE user_id = $1 ORDER BY created_at',
    [userId]
  );
  return rows.map((r) => ({
    dbRowId: r.id,
    id: r.acc_id,
    shopId: r.shop_id || undefined,
    n: r.name,
    v: r.value,
    q: r.quantity,
    p: r.price,
    at: r.created_at ? r.created_at.toISOString().replace('T', ' ').substring(0, 19) : '',
  }));
}

async function hasAccessoryByShopId(userId, shopId) {
  const { rows } = await pool.query(
    'SELECT 1 FROM user_accessories WHERE user_id = $1 AND shop_id = $2 LIMIT 1',
    [userId, shopId]
  );
  return rows.length > 0;
}

async function getContacts(userId) {
  const { rows } = await pool.query(
    `SELECT contact_name, folder
     FROM contacts
     WHERE user_id = $1
     ORDER BY created_at ASC`,
    [userId]
  );
  return rows
    .filter((r) => r.contact_name)
    .map((r) => ({ addr: r.contact_name, folder: r.folder || 'mycontact' }));
}

async function getContactFolders(userId) {
  const { rows } = await pool.query(
    `SELECT folder_uid, folder_name
     FROM contact_folders
     WHERE user_id = $1
     ORDER BY created_at ASC`,
    [userId]
  );
  return rows.map((r) => ({ uid: r.folder_uid, name: r.folder_name }));
}

async function addContactFolder(userId, folderUid, folderName) {
  await pool.query(
    `INSERT INTO contact_folders (user_id, folder_uid, folder_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, folder_uid) DO UPDATE SET folder_name = EXCLUDED.folder_name`,
    [userId, folderUid, folderName]
  );
}

async function removeContactFolder(userId, folderUid) {
  await pool.query(
    `UPDATE contacts SET folder = 'mycontact'
     WHERE user_id = $1 AND folder = $2`,
    [userId, folderUid]
  );
  await pool.query(
    'DELETE FROM contact_folders WHERE user_id = $1 AND folder_uid = $2',
    [userId, folderUid]
  );
}

async function updateContactFolder(userId, contactName, folder) {
  await pool.query(
    `UPDATE contacts SET folder = $3
     WHERE user_id = $1 AND contact_name = $2`,
    [userId, contactName, folder]
  );
}

async function getBlacklist(userId) {
  const { rows } = await pool.query(
    `SELECT blocked_name
     FROM blacklist
     WHERE user_id = $1
     ORDER BY created_at ASC`,
    [userId]
  );
  return rows.map((r) => r.blocked_name).filter(Boolean);
}

async function addContact(userId, contactName, folder = 'mycontact') {
  await pool.query(
    `INSERT INTO contacts (user_id, contact_name, folder)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, contact_name) DO UPDATE SET folder = EXCLUDED.folder`,
    [userId, contactName, folder]
  );
}

async function removeContact(userId, contactName) {
  await pool.query(
    'DELETE FROM contacts WHERE user_id = $1 AND contact_name = $2',
    [userId, contactName]
  );
}

async function addBlacklist(userId, blockedName) {
  await pool.query(
    `INSERT INTO blacklist (user_id, blocked_name)
     VALUES ($1, $2)
     ON CONFLICT (user_id, blocked_name) DO NOTHING`,
    [userId, blockedName]
  );
}

async function removeBlacklist(userId, blockedName) {
  await pool.query(
    'DELETE FROM blacklist WHERE user_id = $1 AND blocked_name = $2',
    [userId, blockedName]
  );
}

async function loadScoresForUser(userId) {
  const { rows } = await pool.query(
    'SELECT ranking_id, score, data, updated_at FROM scores WHERE user_id = $1',
    [userId]
  );
  const result = {};
  for (const r of rows) {
    result[r.ranking_id] = {
      score: Number(r.score),
      data: r.data || '',
      updatedAt: r.updated_at ? r.updated_at.toISOString() : '',
    };
  }
  return result;
}

async function loadAllScores() {
  const { rows } = await pool.query(
    `SELECT u.username, s.ranking_id, s.score, s.data, s.updated_at
     FROM scores s JOIN users u ON u.id = s.user_id`
  );
  const result = {};
  for (const r of rows) {
    if (!result[r.username]) result[r.username] = {};
    result[r.username][r.ranking_id] = {
      score: Number(r.score),
      data: r.data || '',
      updatedAt: r.updated_at ? r.updated_at.toISOString() : '',
    };
  }
  return result;
}

async function loadAllBouilles() {
  const { rows } = await pool.query(
    'SELECT username, fbouille FROM users WHERE fbouille IS NOT NULL'
  );
  const result = {};
  for (const r of rows) {
    if (r.fbouille) result[r.username] = r.fbouille;
  }
  return result;
}

async function clearDailyChallengeScores(rankingIds) {
  if (!Array.isArray(rankingIds) || rankingIds.length === 0) return;
  await pool.query(
    'DELETE FROM scores WHERE ranking_id = ANY($1::text[])',
    [rankingIds]
  );
}

async function saveMedal(userId, username, rankingId, game, rank, medal, awardedDay) {
  await pool.query(
    `INSERT INTO challenge_medals (user_id, username, ranking_id, game, rank, medal, awarded_day)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (username, ranking_id, awarded_day) DO UPDATE
       SET rank = EXCLUDED.rank, medal = EXCLUDED.medal, user_id = EXCLUDED.user_id`,
    [userId, username, rankingId, game, rank, medal, awardedDay]
  );
}

async function getMedalsForUser(username) {
  const { rows } = await pool.query(
    `SELECT ranking_id, game, rank, medal, awarded_day, created_at
     FROM challenge_medals WHERE username = $1 ORDER BY created_at DESC`,
    [username]
  );
  return rows;
}

async function getMedalsForUserByDay(username, day) {
  const { rows } = await pool.query(
    `SELECT ranking_id, game, rank, medal, awarded_day, created_at
     FROM challenge_medals WHERE username = $1 AND awarded_day = $2 ORDER BY created_at DESC`,
    [username, day]
  );
  return rows;
}

async function getMedalsByDay(day) {
  const { rows } = await pool.query(
    'SELECT username, ranking_id, game, rank, medal FROM challenge_medals WHERE awarded_day = $1',
    [day]
  );
  const result = {};
  for (const r of rows) {
    if (!result[r.username]) result[r.username] = [];
    result[r.username].push({ game: r.game, rankingId: r.ranking_id, rank: r.rank, medal: r.medal });
  }
  return result;
}

async function clearAllChallengeData() {
  await pool.query('DELETE FROM challenge_medals');
  await pool.query('DELETE FROM challenge_score_archive');
  await pool.query(
    'DELETE FROM scores WHERE ranking_id = ANY($1::text[])',
    [['bkiwi_classic', 'snake3_classic', 'swapou2_classic', 'kaluga_classic']]
  );
}

async function listAllUsers() {
  const { rows } = await pool.query(
    // `country_index` / `region_index` sont les INDEX de lang_french.xml — les
    // seuls que le bureau sache lire (Lang.country / Lang.region). La recherche
    // les envoie dans `co`/`rg` ; sans eux la fiche d'un joueur hors ligne
    // affichait « Inconnu » et le filtre par pays ne retenait personne.
    'SELECT id, username, display_name, email, xp, kikooz, fbouille, gender, is_moderator, is_animator, fruti_sign, fruti_sign_b, real_job, frutijob, birthday, country, region, country_index, region_index, city, created_at, last_login, banned_until FROM users ORDER BY created_at DESC'
  );
  return rows;
}

async function deleteUser(userId) {
  await pool.query('DELETE FROM users WHERE id = $1', [userId]);
}

/*
 * ══════════════════════════════════════════════════════════════════════════
 * RGPD — ce que le joueur peut demander, et ce que le temps efface
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Quatre choses vivent ici, et rien d'autre :
 *
 *   · L'EXPORT (art. 15 et 20) : tout ce que la base tient sur un joueur, table
 *     par table, dans un seul objet. Le mot de passe haché n'en fait pas
 *     partie — il ne lui apprendrait rien, et il n'a rien à faire dans un
 *     fichier qui va traîner dans des téléchargements.
 *   · LA DEMANDE DE SUPPRESSION (art. 17) : une date posée sur le compte, que
 *     le balayage lit sept jours plus tard, et qu'une reconnexion efface.
 *   · L'ANONYMISATION : ce qui reste d'un joueur APRÈS `deleteUser`. Presque
 *     tout part en cascade (les tables à `user_id`) ; reste ce que les autres
 *     ont de lui, et les tables historiques qui le nomment par son PSEUDO —
 *     exactement les colonnes que le renommage réécrit. On y pose une pierre
 *     tombale, `compte_supprime`, ou l'on retire la ligne quand elle n'a plus
 *     de sens (le carnet de contacts d'un autre, un abonnement de notification,
 *     une case du trombinoscope).
 *   · LES PURGES DE RÉTENTION : les durées que la politique de confidentialité
 *     annonce, appliquées. Chacune rend le nombre de lignes touchées, pour le
 *     journal.
 */
const PSEUDO_SUPPRIME = 'compte_supprime';

async function deleteSessionsForUser(userId) {
  const r = await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  return r.rowCount;
}

async function demanderSuppression(userId) {
  await pool.query(
    'UPDATE users SET deletion_requested_at = now(), updated_at = now() WHERE id = $1', [userId]);
}
async function annulerSuppression(userId) {
  const r = await pool.query(
    `UPDATE users SET deletion_requested_at = NULL, updated_at = now()
      WHERE id = $1 AND deletion_requested_at IS NOT NULL`, [userId]);
  return r.rowCount > 0;
}
// Les comptes dont le délai de grâce est écoulé.
async function comptesASupprimer(joursDeGrace) {
  const { rows } = await pool.query(
    `SELECT id, username, deletion_requested_at FROM users
      WHERE deletion_requested_at IS NOT NULL
        AND deletion_requested_at < now() - make_interval(days => $1)
      ORDER BY deletion_requested_at ASC LIMIT 200`,
    [Math.max(0, Number(joursDeGrace) || 0)]);
  return rows;
}

/*
 * LES COMPTES INACTIFS. La dernière activité, c'est `last_login` — ou, pour
 * un compte qui ne s'est jamais connecté depuis que la colonne existe, sa
 * création. Deux listes :
 *   · à AVERTIR : inactifs depuis (limite − préavis), qui ont un e-mail et
 *     n'ont pas encore reçu le mot ;
 *   · à EFFACER : inactifs depuis la limite, et soit sans e-mail, soit avertis
 *     depuis au moins le préavis (le mot est parti, le délai a couru).
 * Un compte qui a demandé sa suppression suit son propre chemin.
 */
async function comptesInactifs(joursLimite, joursPreavis) {
  const lim = Math.max(30, Number(joursLimite) || 0);
  const pre = Math.max(1, Number(joursPreavis) || 0);
  const aAvertir = (await pool.query(
    `SELECT id, username, email, lang, COALESCE(last_login, created_at) AS derniere
       FROM users
      WHERE COALESCE(last_login, created_at) < now() - make_interval(days => $1)
        AND email IS NOT NULL AND email <> ''
        AND inactivity_warned_at IS NULL
        AND deletion_requested_at IS NULL
      ORDER BY derniere ASC LIMIT 200`,
    [lim - pre])).rows;
  const aEffacer = (await pool.query(
    `SELECT id, username, email, COALESCE(last_login, created_at) AS derniere, inactivity_warned_at
       FROM users
      WHERE COALESCE(last_login, created_at) < now() - make_interval(days => $1)
        AND deletion_requested_at IS NULL
        AND (email IS NULL OR email = ''
             OR inactivity_warned_at < now() - make_interval(days => $2))
      ORDER BY derniere ASC LIMIT 200`,
    [lim, pre])).rows;
  return { aAvertir, aEffacer };
}
async function marquerPreavisInactivite(userId) {
  await pool.query('UPDATE users SET inactivity_warned_at = now() WHERE id = $1', [userId]);
}
// Une reconnexion efface le préavis : le compte n'est plus inactif.
async function leverPreavisInactivite(userId) {
  await pool.query(
    'UPDATE users SET inactivity_warned_at = NULL WHERE id = $1 AND inactivity_warned_at IS NOT NULL', [userId]);
}

// L'IP et le jeton d'inscription ne servent qu'à l'anti-multi-comptes du
// parrainage : passé six mois, ils n'ont plus rien à dire.
async function purgerIdentifiantsInscription(jours) {
  const j = Math.max(1, Number(jours) || 0);
  const ip = await pool.query(
    `UPDATE users SET register_ip = '' WHERE register_ip <> ''
        AND created_at < now() - make_interval(days => $1)`, [j]);
  const jeton = await pool.query(
    `UPDATE users SET device_token = '', device_token_at = NULL WHERE device_token <> ''
        AND COALESCE(device_token_at, created_at) < now() - make_interval(days => $1)`, [j]);
  return { ip: ip.rowCount, jeton: jeton.rowCount };
}
async function poserJetonAppareil(username, token) {
  await pool.query(
    'UPDATE users SET device_token = $2, device_token_at = now() WHERE username = $1',
    [username, String(token || '')]);
}
async function purgerJournauxModeration(jours) {
  const r = await pool.query(
    'DELETE FROM moderation_logs WHERE created_at < now() - make_interval(days => $1)',
    [Math.max(1, Number(jours) || 0)]);
  return r.rowCount;
}
async function purgerSessionsAnciennes(jours) {
  const r = await pool.query(
    'DELETE FROM sessions WHERE created_at < now() - make_interval(days => $1)',
    [Math.max(1, Number(jours) || 0)]);
  return r.rowCount;
}
async function purgerJetonsReset(jours) {
  const r = await pool.query(
    `DELETE FROM password_resets
      WHERE created_at < now() - make_interval(days => $1)`,
    [Math.max(1, Number(jours) || 0)]);
  return r.rowCount;
}
// Les lignes de salon d'un joueur : la trame porte son pseudo en `u="…"`.
async function purgerChatDe(username) {
  const u = String(username || '').trim();
  if (!u) return 0;
  const r = await pool.query(
    `DELETE FROM chat_history WHERE xml ILIKE $1`, ['%u="' + u.replace(/[%_\\]/g, '\\$&') + '"%']);
  return r.rowCount;
}

/*
 * L'ANONYMISATION, avant `deleteUser`. Les tables à `user_id` partent en
 * cascade avec la ligne du joueur ; ici, ce sont celles qui le nomment.
 */
async function anonymiserJoueur(username) {
  const a = String(username || '').toLowerCase().trim();
  if (!a) throw new Error('pseudo manquant');
  const client = await pool.connect();
  const touche = {};
  const note = (cle, n) => { if (n) touche[cle] = (touche[cle] || 0) + n; };
  try {
    await client.query('BEGIN');
    // Ce qui n'a plus de sens sans lui : on retire.
    for (const [table, col, quoi] of [
      ['push_subscriptions', 'username', 'brut'],
      ['forum_topic_reads', 'username', 'brut'],
      ['forum_topic_follows', 'username', 'brut'],
      ['forum_reactions', 'username', 'brut'],
      ['trombinoscope', 'pseudo', 'brut'],
      ['contacts', 'contact_name', 'adresse'],
      ['blacklist', 'blocked_name', 'adresse'],
      ['swapou_parties', 'username', 'brut'],
      ['swapou_combos', 'username', 'brut'],
      ['parties_verifiees', 'username', 'brut'],
      ['connexions', 'username', 'brut'],
      // L'anti-triche : l'historique de ses sauvegardes, ses alertes, ses
      // sanctions — sans lui, plus rien à instruire.
      ['historique_slots', 'username', 'brut'],
      ['alertes_triche', 'username', 'brut'],
      ['triche_exclusions', 'username', 'brut'],
      ['bans_jeu', 'username', 'brut'],
      ['parties_tracees', 'username', 'brut'],
      ['triche_pictos_retires', 'username', 'brut'],
      // Ses paris : déjà payés ou bientôt sans objet. Les garder sous la
      // pierre tombale heurterait « un pari par joueur et par match » dès que
      // deux comptes supprimés auraient misé sur le même match.
      ['tournament_paris', 'username', 'brut'],
      ['challenge_paris', 'username', 'brut'],
      // Ses votes sur les pépins (ce qu'il a déposé reste, sous la pierre tombale).
      ['pepins_votes', 'username', 'brut'],
      ['pepins_avis', 'username', 'brut'],
      // Le registre de l'XP de ses médailles : l'XP part avec le compte.
      ['challenge_medailles_xp', 'username', 'brut'],
      // Ses quêtes : payées ou perdues, elles ne racontent plus rien.
      ['quetes_progres', 'username', 'brut'],
      ['quetes_visites', 'username', 'brut'],
      ['quetes_contrats', 'username', 'brut'],
      ['quetes_individuelles', 'username', 'brut'],
      ['quetes_primes', 'username', 'brut'],
      // Ses parties en différé : sans lui, elles n'ont plus d'adversaire.
      ['parties_differees', 'joueur_a', 'brut'],
      ['parties_differees', 'joueur_b', 'brut'],
    ]) {
      const r = quoi === 'adresse'
        ? await client.query(`DELETE FROM ${table} WHERE LOWER(SPLIT_PART(${col}, '@', 1)) = $1`, [a])
        : await client.query(`DELETE FROM ${table} WHERE LOWER(${col}) = $1`, [a]);
      note(`${table}.${col}`, r.rowCount);
    }
    // Le parrain d'un filleul : le lien tombe, le filleul reste.
    note('users.referred_by', (await client.query(
      'UPDATE users SET referred_by = NULL WHERE LOWER(referred_by) = $1', [a])).rowCount);
    // Tout ce qui le NOMME par ailleurs — l'auteur d'un sujet, d'un message,
    // d'un courrier, un don, un achat, un tournoi — prend la pierre tombale.
    const retirees = new Set(['push_subscriptions.username', 'trombinoscope.pseudo',
      'forum_topic_reads.username', 'forum_topic_follows.username', 'forum_reactions.username', 'users.referred_by',
      'swapou_parties.username', 'swapou_combos.username', 'parties_verifiees.username', 'connexions.username', 'tournament_paris.username',
      'historique_slots.username', 'alertes_triche.username', 'triche_exclusions.username', 'triche_pictos_retires.username',
      'pepins_votes.username', 'pepins_avis.username', 'challenge_paris.username', 'challenge_medailles_xp.username', 'parties_differees.joueur_a', 'parties_differees.joueur_b']);
    for (const [table, col] of RENOMMAGE_COLONNES) {
      if (retirees.has(`${table}.${col}`)) continue;
      const r = await client.query(
        `UPDATE ${table} SET ${col} = $1 WHERE LOWER(${col}) = $2`, [PSEUDO_SUPPRIME, a]);
      note(`${table}.${col}`, r.rowCount);
    }
    // L'expéditeur d'un courrier reçu par un autre : l'adresse suit le pseudo.
    const adr = await client.query(
      `UPDATE user_mails
          SET from_addr = CASE WHEN POSITION('@' IN from_addr) > 0
                               THEN $1 || '@' || SPLIT_PART(from_addr, '@', 2) ELSE $1 END
        WHERE LOWER(SPLIT_PART(from_addr, '@', 1)) = $2`, [PSEUDO_SUPPRIME, a]);
    note('user_mails.from_addr', adr.rowCount);
    const listes = await client.query(
      `UPDATE user_mails
          SET to_users = array_to_string(ARRAY(
                SELECT CASE WHEN LOWER(TRIM(t)) = $2 THEN $1 ELSE TRIM(t) END
                  FROM unnest(string_to_array(to_users, ',')) AS t), ','),
              to_addrs = array_to_string(ARRAY(
                SELECT CASE WHEN LOWER(SPLIT_PART(TRIM(t), '@', 1)) = $2
                            THEN $1 || '@' || SPLIT_PART(TRIM(t), '@', 2) ELSE TRIM(t) END
                  FROM unnest(string_to_array(to_addrs, ',')) AS t), ',')
        WHERE LOWER(to_users) LIKE $3 OR LOWER(to_addrs) LIKE $3`,
      [PSEUDO_SUPPRIME, a, '%' + a + '%']);
    note('user_mails.to_users', listes.rowCount);
    await client.query('COMMIT');
    return touche;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/*
 * L'EXPORT. Une clé par table, les lignes telles qu'elles sont — à trois
 * exceptions près : le mot de passe (jamais), les clés des abonnements de
 * notification (elles ne servent qu'au serveur), et les jetons de
 * réinitialisation (on n'en donne que le nombre).
 */
async function exporterDonnees(userId, username) {
  const id = Number(userId);
  const u = String(username || '').toLowerCase().trim();
  const q = async (sql, params) => (await pool.query(sql, params)).rows;
  const compte = (await q('SELECT * FROM users WHERE id = $1', [id]))[0];
  if (!compte) return null;
  delete compte.password;
  const tables = {
    inventaire: await q('SELECT item_id FROM user_items WHERE user_id = $1 ORDER BY item_id', [id]),
    accessoires: await q('SELECT acc_id, shop_id, name, value, quantity, price, created_at FROM user_accessories WHERE user_id = $1 ORDER BY id', [id]),
    objets_de_jeu: await q('SELECT item_name, created_at FROM user_game_items WHERE user_id = $1 ORDER BY created_at', [id]),
    scores: await q('SELECT ranking_id, score, data, updated_at FROM scores WHERE user_id = $1 ORDER BY ranking_id', [id]),
    scores_archives: await q('SELECT day_key, ranking_id, score, data, updated_at FROM challenge_score_archive WHERE LOWER(username) = $1 ORDER BY day_key, ranking_id', [u]),
    medailles: await q('SELECT ranking_id, game, rank, medal, awarded_day FROM challenge_medals WHERE user_id = $1 ORDER BY awarded_day', [id]),
    fruticards: await q('SELECT game, slot_id, data, updated_at FROM fruti_slots WHERE user_id = $1 ORDER BY game, slot_id', [id]),
    records_corridor: await q('SELECT mode, score, data, record_at, source FROM corridor_records WHERE user_id = $1 ORDER BY mode', [id]),
    carte_poulpi: await q('SELECT data, updated_at FROM poulpi_cartes WHERE user_id = $1', [id]),
    carte_zibal: await q('SELECT data, updated_at FROM zibal_cartes WHERE user_id = $1', [id]),
    contacts: await q('SELECT contact_name, folder, created_at FROM contacts WHERE user_id = $1 ORDER BY created_at', [id]),
    dossiers_de_contacts: await q('SELECT folder_uid, folder_name, created_at FROM contact_folders WHERE user_id = $1', [id]),
    liste_noire: await q('SELECT blocked_name, created_at FROM blacklist WHERE user_id = $1 ORDER BY created_at', [id]),
    historique: await q('SELECT log_type, entry_type, content, created_at FROM user_logs WHERE user_id = $1 ORDER BY created_at', [id]),
    historique_kikooz: await q('SELECT entry_type, amount, label, created_at FROM kikooz_log WHERE user_id = $1 ORDER BY created_at', [id]),
    dons_kikooz: await q('SELECT giver, recipient, amount, reason, source, created_at FROM kikooz_gifts WHERE LOWER(giver) = $1 OR LOWER(recipient) = $1 ORDER BY created_at', [u]),
    achats: await q('SELECT pack_id, pack_name, category, price, created_at FROM shop_purchases WHERE LOWER(username) = $1 ORDER BY created_at', [u]),
    reventes: await q('SELECT pack_id, pack_name, price, created_at FROM shop_sales WHERE LOWER(username) = $1 ORDER BY created_at', [u]),
    courrier: await q('SELECT uid, from_user, to_users, subject, body, folder, is_read, date_str FROM user_mails WHERE user_id = $1 ORDER BY created_at', [id]),
    forum_sujets: await q('SELECT id, board_id, title, created_at FROM forum_topics WHERE LOWER(author_username) = $1 ORDER BY created_at', [u]),
    forum_messages: await q('SELECT id, topic_id, content, mood, created_at, updated_at FROM forum_posts WHERE LOWER(author_username) = $1 ORDER BY created_at', [u]),
    forum_suivis: await q('SELECT topic_id, created_at FROM forum_topic_follows WHERE LOWER(username) = $1', [u]),
    forum_reactions: await q('SELECT post_id, code, created_at FROM forum_reactions WHERE LOWER(username) = $1 ORDER BY created_at', [u]),
    tournois: await q('SELECT tournament_id, seed, qualif_score, status, created_at FROM tournament_players WHERE LOWER(username) = $1', [u]),
    swapou_ia: await q('SELECT score, data, created_at FROM swapou_ia_scores WHERE LOWER(username) = $1 ORDER BY created_at', [u]),
    swapou_parties: await q('SELECT id, graine, source, perso, cree_le, fini_le, score_declare, score_rejoue, verdict, raison, coups, nb_coups, duree_ms, duree_serveur_ms, rythme, classe, essai, combos FROM swapou_parties WHERE LOWER(username) = $1 ORDER BY cree_le', [u]),
    swapou_combos: await q('SELECT verifies, herites, herites_note, maj_le FROM swapou_combos WHERE LOWER(username) = $1', [u]),
    parties_verifiees: await q('SELECT id, jeu, graine, mode, source, cree_le, fini_le, score_declare, score_verifie, verdict, raison, indices, classe, duree_ms, temps_jeu_ms FROM parties_verifiees WHERE LOWER(username) = $1 ORDER BY cree_le', [u]),
    notes_championnat: await q('SELECT jeu, note, fiche, origine, maj FROM notes_championnat WHERE LOWER(username) = $1 ORDER BY jeu', [u]),
    connexions: await q('SELECT jour, ip, xff, socket_ip, appareil, navigateur, origine, premiere, derniere, n FROM connexions WHERE LOWER(username) = $1 ORDER BY premiere', [u]),
    historique_sauvegardes: await q('SELECT cree_le, jeu, slot, champ, avant, apres, ip, appareil, canal FROM historique_slots WHERE LOWER(username) = $1 ORDER BY cree_le', [u]),
    paris: await q('SELECT tournament_id, affiche, choix, mise, cote, statut, gain, cree_le, regle_le FROM tournament_paris WHERE LOWER(username) = $1 ORDER BY cree_le', [u]),
    paris_challenge: await q('SELECT jour, jeu, type, choix, mise, cote, statut, gain, cree_le, regle_le FROM challenge_paris WHERE LOWER(username) = $1 ORDER BY cree_le', [u]),
    pepins: await q('SELECT id, type, sujet, titre, texte, etat, versee, reponse, cree_le FROM pepins WHERE LOWER(auteur) = $1 ORDER BY cree_le', [u]),
    pepins_votes: await q('SELECT pepin_id, vote, vote_le FROM pepins_votes WHERE username = $1 ORDER BY vote_le', [u]),
    pepins_commentaires: await q('SELECT pepin_id, texte, cree_le, modifie_le FROM pepins_avis WHERE username = $1 ORDER BY cree_le', [u]),
    quetes: await q('SELECT semaine, quete_id, etat, fait_at, gain FROM quetes_progres WHERE username = $1 ORDER BY semaine, quete_id', [u]),
    quetes_visite: await q('SELECT semaine, vu_at FROM quetes_visites WHERE username = $1', [u]),
    quetes_contrats: await q('SELECT semaine, propositions, choix, signe_at FROM quetes_contrats WHERE username = $1 ORDER BY semaine', [u]),
    quetes_individuelles: await q('SELECT semaine, quetes, echange, cree_at FROM quetes_individuelles WHERE username = $1 ORDER BY semaine', [u]),
    quetes_primes: await q('SELECT semaine, ranking_id, score, gain, pris_at FROM quetes_primes WHERE username = $1 ORDER BY pris_at', [u]),
    sanctions: await q('SELECT moderator, action, detail, created_at FROM moderation_logs WHERE LOWER(target_username) = $1 ORDER BY created_at', [u]),
    notifications: await q('SELECT ua, created_at FROM push_subscriptions WHERE LOWER(username) = $1', [u]),
    sessions: await q('SELECT created_at FROM sessions WHERE user_id = $1 ORDER BY created_at', [id]),
  };
  const resets = await q('SELECT COUNT(*)::int AS n FROM password_resets WHERE user_id = $1', [id]);
  return Object.assign({ compte, reinitialisations_de_mot_de_passe: resets[0] ? resets[0].n : 0 }, tables);
}

// Rang d'un joueur au classement général par XP (1 = meilleur). On compte les
// joueurs ayant strictement plus d'XP et on ajoute 1 (rang « compétition »).
// Requête légère (COUNT sur la colonne xp) — utilisable à chaque chargement.
async function getXpRank(xp) {
  const { rows } = await pool.query(
    'SELECT COUNT(*)::int AS n FROM users WHERE xp > $1',
    [Number(xp) || 0]
  );
  return (rows[0] ? rows[0].n : 0) + 1;
}

/*
 * ══════════════════════════════════════════════════════════════════════════
 * RENOMMER UN JOUEUR — le balayage de la base, d'un seul tenant
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Presque tout ce qui appartient à un joueur est rangé sous son NUMÉRO
 * (`user_id`) : ses scores, ses accessoires, ses objets, ses contacts, ses
 * journaux, ses courriers reçus, sa fiche. Renommer ne les touche pas — c'est
 * ce qui rend l'opération possible.
 *
 * Reste ce qui le désigne par son PSEUDO, parce que la ligne ne lui appartient
 * pas : ce que les autres ont de lui (leur carnet, leur liste noire, l'auteur
 * d'un sujet, l'expéditeur d'un courrier), et les tables historiques qui
 * gardent une trace nominative (médailles, archives du challenge, achats,
 * dons, tournois, trombinoscope). Ce sont ces colonnes-là, et elles seules,
 * qu'on réécrit ici — dans UNE transaction : un renommage à moitié fait
 * laisserait un joueur propriétaire de la moitié de son passé.
 *
 * CE QU'ON NE TOUCHE PAS, et c'est délibéré : le TEXTE. Un message de forum
 * qui dit « merci bob », un courrier, une ligne d'historique (« 10 kikooz
 * obtenus par bob ») content ce qui s'est passé à l'époque où il s'appelait
 * ainsi. Les réécrire, ce serait réécrire l'histoire — et retrouver un pseudo
 * dans une phrase, sans se tromper de mot, n'est pas une opération sûre.
 */
const RENOMMAGE_COLONNES = [
  // [table, colonne] — comparaison insensible à la casse, comme partout ailleurs.
  ['challenge_medals', 'username'],
  ['challenge_score_archive', 'username'],
  ['shop_purchases', 'username'],
  ['shop_sales', 'username'],
  ['push_subscriptions', 'username'],
  ['tournaments', 'champion'],
  ['tournament_players', 'username'],
  ['tournament_matches', 'player1'],
  ['tournament_matches', 'player2'],
  ['tournament_matches', 'winner'],
  ['tournament_round_scores', 'username'],
  ['trombinoscope', 'pseudo'],
  ['forum_topics', 'author_username'],
  ['forum_topics', 'last_post_by'],
  ['forum_posts', 'author_username'],
  ['forum_topic_reads', 'username'],
  ['forum_topic_follows', 'username'],
  ['forum_reactions', 'username'],
  ['user_mails', 'from_user'],
  ['moderation_logs', 'target_username'],
  ['moderation_logs', 'moderator'],
  ['kikooz_gifts', 'giver'],
  ['kikooz_gifts', 'recipient'],
  ['swapou_ia_scores', 'username'],
  ['swapou_parties', 'username'],
  ['swapou_combos', 'username'],
  ['parties_verifiees', 'username'],
  ['notes_championnat', 'username'],
  ['connexions', 'username'],
  ['historique_slots', 'username'],
  ['alertes_triche', 'username'],
  ['triche_exclusions', 'username'],
  ['bans_jeu', 'username'],
  ['parties_tracees', 'username'],
  ['triche_pictos_retires', 'username'],
  ['tournament_paris', 'username'],
  ['tournament_paris', 'choix'],
  ['challenge_paris', 'username'],
  ['challenge_paris', 'choix'],
  ['pepins', 'auteur'],
  ['pepins', 'reponse_par'],
  ['pepins_votes', 'username'],
  ['pepins_avis', 'username'],
  ['challenge_medailles_xp', 'username'],
  ['quetes_progres', 'username'],
  ['quetes_visites', 'username'],
  ['quetes_contrats', 'username'],
  ['quetes_individuelles', 'username'],
  ['quetes_primes', 'username'],
  ['quetes_primes', 'ancien'],
  ['shop_packs', 'auteur'],
  ['users', 'referred_by'],
];
/*
 * Les colonnes qui portent une ADRESSE (« bob@frutiparc.com ») et non un
 * pseudo nu : le carnet de contacts et la liste noire des AUTRES joueurs, et
 * l'expéditeur d'un courrier. On n'y remplace que la partie gauche, et
 * seulement si elle vaut exactement l'ancien pseudo — « bob » ne renomme pas
 * « bobby ». Une entrée sans arobase (un pseudo nu, que d'anciennes versions
 * ont pu écrire) est remplacée entière.
 */
const RENOMMAGE_ADRESSES = [
  ['contacts', 'contact_name'],
  ['blacklist', 'blocked_name'],
  ['user_mails', 'from_addr'],
];

async function renommerJoueur(ancien, nouveau, affichage) {
  const a = String(ancien || '').toLowerCase().trim();
  const n = String(nouveau || '').toLowerCase().trim();
  const aff = String(affichage || nouveau || '').trim();
  if (!a || !n) throw new Error('pseudo manquant');
  const client = await pool.connect();
  const touche = {};
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT id FROM users WHERE LOWER(username) = $1', [a]);
    if (!rows.length) throw new Error('joueur introuvable');
    const pris = await client.query('SELECT 1 FROM users WHERE LOWER(username) = $1', [n]);
    if (pris.rows.length) throw new Error('pseudo déjà pris');

    for (const [table, col] of RENOMMAGE_COLONNES) {
      const r = await client.query(
        `UPDATE ${table} SET ${col} = $1 WHERE LOWER(${col}) = $2`, [n, a]);
      if (r.rowCount) touche[`${table}.${col}`] = r.rowCount;
    }
    for (const [table, col] of RENOMMAGE_ADRESSES) {
      const r = await client.query(
        `UPDATE ${table}
            SET ${col} = CASE WHEN POSITION('@' IN ${col}) > 0
                              THEN $1 || '@' || SPLIT_PART(${col}, '@', 2) ELSE $1 END
          WHERE LOWER(SPLIT_PART(${col}, '@', 1)) = $2`, [n, a]);
      if (r.rowCount) touche[`${table}.${col}`] = r.rowCount;
    }
    // Les DESTINATAIRES d'un courrier vivent en liste (« alice,bob ») : on ne
    // remplace que l'élément, jamais la sous-chaîne — « bob » ne doit pas
    // renommer « bobby ». Idem pour les adresses « pseudo@frutiparc.com ».
    const listes = await client.query(
      `UPDATE user_mails
          SET to_users = array_to_string(ARRAY(
                SELECT CASE WHEN LOWER(TRIM(t)) = $2 THEN $1 ELSE TRIM(t) END
                  FROM unnest(string_to_array(to_users, ',')) AS t), ','),
              to_addrs = array_to_string(ARRAY(
                SELECT CASE WHEN LOWER(SPLIT_PART(TRIM(t), '@', 1)) = $2
                            THEN $1 || '@' || SPLIT_PART(TRIM(t), '@', 2) ELSE TRIM(t) END
                  FROM unnest(string_to_array(to_addrs, ',')) AS t), ',')
        WHERE to_users ILIKE '%' || $2 || '%' OR to_addrs ILIKE '%' || $2 || '%'`,
      [n, a]);
    if (listes.rowCount) touche['user_mails.to_users'] = listes.rowCount;

    // Le compte lui-même en dernier : tant qu'il porte l'ancien nom, les
    // comparaisons ci-dessus restent lisibles.
    const maj = await client.query(
      'UPDATE users SET username = $1, display_name = $2, updated_at = now() WHERE id = $3',
      [n, aff, rows[0].id]);
    touche['users.username'] = maj.rowCount;
    await client.query('COMMIT');
    return { id: rows[0].id, touche };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Reserve a (now-deleted) username so it can never be re-registered.
async function reserveUsername(username, deletedBy = '') {
  const u = String(username || '').toLowerCase().trim();
  if (!u) return;
  await pool.query(
    `INSERT INTO deleted_usernames (username, deleted_by) VALUES ($1, $2)
     ON CONFLICT (username) DO NOTHING`,
    [u, String(deletedBy || '')]
  );
}

// True if the username belongs to a deleted account and is reserved.
async function isUsernameReserved(username) {
  const u = String(username || '').toLowerCase().trim();
  if (!u) return false;
  const { rows } = await pool.query(
    'SELECT 1 FROM deleted_usernames WHERE username = $1 LIMIT 1',
    [u]
  );
  return rows.length > 0;
}

// Free a previously reserved username (lets it be registered again).
async function unreserveUsername(username) {
  const u = String(username || '').toLowerCase().trim();
  if (!u) return;
  await pool.query('DELETE FROM deleted_usernames WHERE username = $1', [u]);
}

async function deleteScore(userId, rankingId) {
  await pool.query('DELETE FROM scores WHERE user_id = $1 AND ranking_id = $2', [userId, rankingId]);
}

// Vide un classement ENTIER (tous les joueurs) — le tableau du tournoi
// Frutisnake entre deux éditions. Renvoie le nombre de lignes retirées.
async function deleteScoresForRanking(rankingId) {
  const r = await pool.query('DELETE FROM scores WHERE ranking_id = $1', [rankingId]);
  return r.rowCount || 0;
}

// Supprime TOUTES les entrées archivées (tous les jours) d'un joueur pour un
// classement donné — nécessaire pour retirer un record mal mappé du livre des
// records du Club (qui lit scores ∪ archive). Renvoie le nombre de lignes.
async function deleteArchivedScore(username, rankingId) {
  const r = await pool.query(
    'DELETE FROM challenge_score_archive WHERE LOWER(username) = LOWER($1) AND ranking_id = $2',
    [String(username || ''), rankingId]
  );
  return r.rowCount || 0;
}

async function deleteAccessory(accRowId) {
  await pool.query('DELETE FROM user_accessories WHERE id = $1', [accRowId]);
}

async function deleteItem(userId, itemId) {
  await pool.query('DELETE FROM user_items WHERE user_id = $1 AND item_id = $2', [userId, itemId]);
}

async function addItem(userId, itemId) {
  await pool.query(
    'INSERT INTO user_items (user_id, item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [userId, itemId]
  );
}

async function getUserGameItems(userId) {
  const { rows } = await pool.query(
    'SELECT item_name FROM user_game_items WHERE user_id = $1 ORDER BY created_at',
    [userId]
  );
  return rows.map((r) => r.item_name);
}

async function addGameItem(userId, itemName) {
  await pool.query(
    'INSERT INTO user_game_items (user_id, item_name) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [userId, itemName]
  );
}

async function removeGameItem(userId, itemName) {
  await pool.query(
    'DELETE FROM user_game_items WHERE user_id = $1 AND item_name = $2',
    [userId, itemName]
  );
}

// ── Persistent user history (user_logs table) ──
// `cle` / `params` : la clé du gabarit et ses paramètres, quand l'entrée en a
// un (sinon NULL : l'entrée se lit telle quelle, en français).
async function addUserLogEntry(userId, logType, entryType, content, isNew, cle, params) {
  if (!userId) return;
  await pool.query(
    `INSERT INTO user_logs (user_id, log_type, entry_type, content, is_new, msg_key, msg_params)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [userId, logType, entryType || 1, String(content || ''), !!isNew,
      cle || null, cle && params ? JSON.stringify(params) : null]
  );
}

async function getUserLogEntries(userId, logType, limit = 200) {
  if (!userId) return [];
  const { rows } = await pool.query(
    `SELECT id, entry_type, content, is_new, created_at, msg_key, msg_params
     FROM user_logs
     WHERE user_id = $1 AND log_type = $2
     ORDER BY created_at DESC
     LIMIT $3`,
    [userId, logType, limit]
  );
  return rows;
}

async function clearUserLogNewFlag(userId, logType) {
  if (!userId) return;
  await pool.query(
    `UPDATE user_logs SET is_new = false WHERE user_id = $1 AND log_type = $2 AND is_new = true`,
    [userId, logType]
  );
}

async function pruneUserLog(userId, logType, keep = 200) {
  if (!userId) return;
  await pool.query(
    `DELETE FROM user_logs
     WHERE id IN (
       SELECT id FROM user_logs
       WHERE user_id = $1 AND log_type = $2
       ORDER BY created_at DESC
       OFFSET $3
     )`,
    [userId, logType, keep]
  );
}

async function deleteSiteLogByContent(content) {
  await pool.query(
    `DELETE FROM user_logs WHERE log_type = 'site' AND content = $1`,
    [String(content || '')]
  );
}

async function broadcastSiteLogToAllUsers(entryType, content, cle, params) {
  await pool.query(
    `INSERT INTO user_logs (user_id, log_type, entry_type, content, is_new, msg_key, msg_params)
     SELECT id, 'site', $1, $2, true, $3, $4::jsonb FROM users`,
    [entryType || 1, String(content || ''), cle || null, cle && params ? JSON.stringify(params) : null]
  );
}

/*
 * LES ANNIVERSAIRES DU JOUR.
 *
 * Le mois et le quantième, pas l'année : on cherche qui souffle ses bougies
 * aujourd'hui, pas qui est né en 1990. `exclues` porte les dates POSÉES PAR
 * DÉFAUT (celle de l'inscription, celle du profil jamais rempli) : sans ce
 * filtre, le site souhaiterait un bon anniversaire à des centaines de comptes
 * le même jour, ce qui n'est pas une fête mais un spam.
 */
async function anniversairesDuJour(mois, jour, exclues = []) {
  const { rows } = await pool.query(
    `SELECT username, display_name, birthday
       FROM users
      WHERE birthday IS NOT NULL
        AND EXTRACT(MONTH FROM birthday) = $1
        AND EXTRACT(DAY   FROM birthday) = $2
        AND (to_char(birthday, 'YYYY-MM-DD') <> ALL($3::text[]))
      ORDER BY username`,
    [Number(mois), Number(jour), exclues.length ? exclues : ['']]
  );
  return rows;
}

/*
 * UN ÉVÉNEMENT DU SITE A-T-IL DÉJÀ ÉTÉ DIFFUSÉ AUJOURD'HUI ?
 *
 * La preuve durable qu'une annonce quotidienne est faite : sa ligne dans les
 * journaux. La mémoire du serveur, elle, s'efface à chaque redémarrage — et
 * un déploiement à midi renverrait l'annonce du matin.
 */
async function evenementSiteDuJour(motif, jourParis) {
  const { rows } = await pool.query(
    `SELECT 1 FROM user_logs
      WHERE log_type = 'site' AND content LIKE $1
        AND (created_at AT TIME ZONE 'Europe/Paris')::date = $2::date
      LIMIT 1`,
    [String(motif || ''), String(jourParis)]
  );
  return rows.length > 0;
}

async function addModerationLog(targetUsername, moderator, action, detail) {
  await pool.query(
    `INSERT INTO moderation_logs (target_username, moderator, action, detail) VALUES ($1, $2, $3, $4)`,
    [targetUsername, moderator, action, detail || '']
  );
}

async function getModerationLogs(targetUsername, limit = 50) {
  const { rows } = await pool.query(
    `SELECT * FROM moderation_logs WHERE target_username = $1 ORDER BY created_at DESC LIMIT $2`,
    [targetUsername, limit]
  );
  return rows;
}

// ── Le registre des dons de kikooz ──

async function addKikoozGift(gift) {
  await pool.query(
    `INSERT INTO kikooz_gifts (giver, recipient, amount, reason, giver_role, source, week_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [gift.giver, gift.recipient, gift.amount, gift.reason || '',
      gift.giverRole || '', gift.source || 'personnel', gift.weekKey || '']
  );
}

/**
 * Les dons, du plus récent au plus ancien.
 *
 * @param {object} [f] filtres : giver, recipient, role, weekKey, since (Date)
 * @param {number} [limit]
 */
async function listKikoozGifts(f = {}, limit = 200) {
  const cond = [], args = [];
  const ajouter = (sql, v) => { args.push(v); cond.push(sql.replace('?', '$' + args.length)); };
  if (f.giver) ajouter('LOWER(giver) = LOWER(?)', String(f.giver));
  if (f.recipient) ajouter('LOWER(recipient) = LOWER(?)', String(f.recipient));
  if (f.role) ajouter('giver_role = ?', String(f.role));
  if (f.source) ajouter('source = ?', String(f.source));
  if (f.weekKey) ajouter('week_key = ?', String(f.weekKey));
  if (f.since) ajouter('created_at >= ?', f.since);
  args.push(Math.max(1, Math.min(Number(limit) || 200, 1000)));
  const { rows } = await pool.query(
    `SELECT id, giver, recipient, amount, reason, giver_role, source, week_key, created_at
     FROM kikooz_gifts
     ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
     ORDER BY created_at DESC LIMIT $${args.length}`,
    args
  );
  return rows;
}

// Ce qu'un donateur a déjà distribué sur une semaine donnée — la source de
// vérité du quota, relue au démarrage pour que le compteur survive au
// redémarrage (le fichier JSON, lui, se perdait avec le disque éphémère).
async function sumKikoozGiftsForWeek(weekKey) {
  const { rows } = await pool.query(
    `SELECT giver, SUM(amount)::int AS total FROM kikooz_gifts
     WHERE week_key = $1 AND source = 'enveloppe' GROUP BY giver`,
    [String(weekKey)]
  );
  const par = {};
  for (const r of rows) par[r.giver] = Number(r.total) || 0;
  return par;
}

// ── L'historique kikooz du joueur (box.KikoozLog, /ft/log, /api/light/kikooz) ──
//
// Une ligne par nœud d'époque : b (achat, label = le produit), c (kikooz reçus,
// label = qui les a donnés), g (le filleul), a (offerts par l'animation ou
// l'équipe). Relu à l'hydratation, du plus récent au plus ancien.
// `labelKey` / `labelParams` : le motif en code, quand il en a un.
async function addKikoozLogEntry(userId, entry) {
  if (!userId || !entry) return;
  await pool.query(
    `INSERT INTO kikooz_log (user_id, entry_type, amount, label, created_at, label_key, label_params)
     VALUES ($1, $2, $3, $4, COALESCE($5, now()), $6, $7)`,
    [userId, String(entry.type || 'c').slice(0, 1), Math.round(Number(entry.k) || 0),
      String(entry.label || '').slice(0, 120), entry.at || null,
      entry.labelKey || null, entry.labelKey && entry.labelParams ? JSON.stringify(entry.labelParams) : null]
  );
}
// La même chose pour un joueur HORS LIGNE, désigné par son pseudo.
async function addKikoozLogEntryByUsername(username, entry) {
  if (!username || !entry) return;
  await pool.query(
    `INSERT INTO kikooz_log (user_id, entry_type, amount, label, label_key, label_params)
     SELECT id, $2, $3, $4, $5, $6::jsonb FROM users WHERE LOWER(username) = LOWER($1)`,
    [String(username), String(entry.type || 'c').slice(0, 1),
      Math.round(Number(entry.k) || 0), String(entry.label || '').slice(0, 120),
      entry.labelKey || null, entry.labelKey && entry.labelParams ? JSON.stringify(entry.labelParams) : null]
  );
}
async function getKikoozLog(userId, limit = 200) {
  const { rows } = await pool.query(
    `SELECT entry_type, amount, label, created_at, label_key, label_params FROM kikooz_log
     WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
    [userId, Math.max(1, Math.min(Number(limit) || 200, 1000))]
  );
  return rows;
}

// ── Les scores de Swapou joués avec l'IA : rangés à part, jamais classés ──
async function addSwapouIaScore(username, score, data) {
  await pool.query(
    'INSERT INTO swapou_ia_scores (username, score, data) VALUES ($1, $2, $3)',
    [String(username || ''), Math.round(Number(score) || 0), String(data || '').slice(0, 200)]
  );
}
async function listSwapouIaScores(username, limit = 50) {
  const { rows } = await pool.query(
    `SELECT id, username, score, data, created_at FROM swapou_ia_scores
     WHERE LOWER(username) = LOWER($1) ORDER BY created_at DESC, id DESC LIMIT $2`,
    [String(username || ''), Math.max(1, Math.min(Number(limit) || 50, 500))]
  );
  return rows;
}

// ── Les profils de jeu de l'Arbre creux (antitricheLight.analyserArbre) ──
// Les parties conformes d'une période dont le profil manque (les parties
// d'avant l'analyse, ou d'une version plus ancienne) : à rattraper.
async function partiesArbreSansAnalyse(depuis, version, limit) {
  const { rows } = await pool.query(
    `SELECT id, graine, journal, mode FROM parties_verifiees
      WHERE jeu = 'minipixiz' AND verdict = 'conforme' AND source = 'serveur' AND journal <> ''
        AND cree_le >= $1
        AND (details IS NULL OR details->'analyse' IS NULL OR COALESCE((details->'analyse'->>'v')::int, 0) < $2)
      ORDER BY cree_le DESC LIMIT $3`,
    [depuis, version, Math.max(1, Math.min(Number(limit) || 20, 200))]);
  return rows;
}
async function noterAnalyseArbre(id, analyse) {
  await pool.query(
    `UPDATE parties_verifiees SET details = COALESCE(details, '{}'::jsonb) || jsonb_build_object('analyse', $2::jsonb) WHERE id = $1`,
    [String(id), JSON.stringify(analyse)]);
}
async function compterArbreSansAnalyse(depuis, version) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM parties_verifiees
      WHERE jeu = 'minipixiz' AND verdict = 'conforme' AND source = 'serveur' AND journal <> ''
        AND cree_le >= $1
        AND (details IS NULL OR details->'analyse' IS NULL OR COALESCE((details->'analyse'->>'v')::int, 0) < $2)`,
    [depuis, version]);
  return rows[0].n;
}
async function analysesArbre(depuis) {
  const { rows } = await pool.query(
    `SELECT id, username, cree_le, details->'analyse' AS analyse FROM parties_verifiees
      WHERE jeu = 'minipixiz' AND verdict = 'conforme' AND cree_le >= $1 AND details->'analyse' IS NOT NULL
      ORDER BY cree_le DESC`, [depuis]);
  return rows;
}

// ── Les parties de Swapou Challenge, vérifiées par rejeu (swapou_parties) ──
/**
 * Le meilleur score de Swapou Challenge de chacun, entre deux instants : sert
 * à rattraper un tour de tournoi qui se jouait déjà avant d'être ouvert sur le
 * site. Seules comptent les parties qui auraient été classées : classées
 * (par le rejeu ou par l'admin), ou — pour les lignes d'avant le rejeu
 * décisif — rejouées conformes, à graine du serveur, sans l'IA. Jamais une
 * partie d'essai.
 */
async function meilleursSwapouEntre(usernames, debut, fin) {
  const noms = (usernames || []).map((u) => String(u || '').toLowerCase()).filter(Boolean);
  if (!noms.length) return [];
  const { rows } = await pool.query(
    `SELECT LOWER(username) AS username, MAX(score_declare)::int AS score, COUNT(*)::int AS parties
       FROM swapou_parties
      WHERE LOWER(username) = ANY($1) AND fini_le IS NOT NULL AND score_declare IS NOT NULL
        AND fini_le >= $2 AND fini_le <= $3 AND NOT essai
        AND (classe OR (verdict = 'conforme' AND source = 'serveur' AND NOT ia_detenteur))
      GROUP BY LOWER(username)`,
    [noms, new Date(debut), new Date(fin)]);
  return rows;
}
async function creerPartieSwapou(id, username, graine, essai) {
  await pool.query(
    `INSERT INTO swapou_parties (id, username, graine, source, essai) VALUES ($1, $2, $3, 'serveur', $4)
     ON CONFLICT (id) DO NOTHING`,
    [String(id), String(username || '').toLowerCase(), Number(graine) >>> 0, !!essai]);
}
async function lirePartieSwapou(id) {
  const { rows } = await pool.query('SELECT * FROM swapou_parties WHERE id = $1', [String(id || '')]);
  return rows[0] || null;
}
// La partie rendue avec son score. Une partie à graine LOCALE n'a pas de
// ligne encore : elle naît ici.
const msBorne = (v) => (v == null || !Number.isFinite(Number(v)) ? null
  : Math.max(0, Math.min(Math.round(Number(v)), 2147483647)));
async function finirPartieSwapou(p) {
  await pool.query(
    `INSERT INTO swapou_parties (id, username, graine, source, perso, fini_le, score_declare,
                                 coups, nb_coups, duree_ms, rythme, ia_detenteur, tournoi, verdict,
                                 ranking_id, data, fd, essai, duree_serveur_ms)
     VALUES ($1, $2, $3, $4, $5, now(), $6, $7, $8, $9, $10, $11, $12, 'en_cours', $13, $14, $15, $16, $17)
     ON CONFLICT (id) DO UPDATE SET perso = $5, fini_le = now(), score_declare = $6, coups = $7,
       nb_coups = $8, duree_ms = $9, rythme = $10, ia_detenteur = $11, tournoi = $12,
       ranking_id = $13, data = $14, fd = $15, essai = $16, duree_serveur_ms = $17`,
    [String(p.id), String(p.username || '').toLowerCase(), Number(p.graine) >>> 0,
     p.source === 'locale' ? 'locale' : 'serveur',
     p.perso !== null && p.perso !== undefined && Number.isFinite(Number(p.perso)) ? Number(p.perso) : null,
     Math.round(Number(p.score) || 0), String(p.coups || ''), Number(p.nbCoups) || 0,
     msBorne(p.dureeMs) || 0,
     p.rythme ? JSON.stringify(p.rythme) : null, !!p.iaDetenteur, !!p.tournoi,
     String(p.rankingId || ''), String(p.data || '').slice(0, 200), p.fd !== false, !!p.essai,
     msBorne(p.dureeServeurMs)]);
}
// Le verdict du rejeu, et ce qu'il a mesuré. `classe` n'est posé que par
// l'appelant qui a vraiment écrit le score (cf. classerPartieSwapou).
async function verdictPartieSwapou(id, v) {
  await pool.query(
    `UPDATE swapou_parties SET verdict = $2, score_rejoue = $3, raison = $4,
            temps_jeu_ms = COALESCE($5, temps_jeu_ms), combos = COALESCE($6, combos),
            indices = COALESCE($7, indices)
      WHERE id = $1`,
    [String(id), String(v.verdict || 'non_verifiable'),
     v.scoreRejoue !== null && v.scoreRejoue !== undefined && Number.isFinite(Number(v.scoreRejoue))
       ? Math.round(Number(v.scoreRejoue)) : null,
     String(v.raison || '').slice(0, 200), msBorne(v.tempsJeuMs),
     Array.isArray(v.combos) ? JSON.stringify(v.combos) : null,
     Array.isArray(v.indices) ? JSON.stringify(v.indices) : null]);
}
// Le score de la partie est entré au classement : par le rejeu, ou par l'admin.
async function classerPartieSwapou(id, par) {
  await pool.query(`UPDATE swapou_parties SET classe = true, classe_par = $2 WHERE id = $1`,
    [String(id), String(par || '')]);
}
// Les combos de la partie passent au compteur du joueur — UNE fois : rend
// vrai si c'est cet appel qui les a pris (un rejeu relancé, ou un
// reclassement de l'admin après le rejeu, ne comptent pas deux fois).
async function prendreCombosPartieSwapou(id) {
  const r = await pool.query(
    `UPDATE swapou_parties SET combos_comptes = true WHERE id = $1 AND NOT combos_comptes RETURNING id`,
    [String(id)]);
  return r.rowCount > 0;
}

// ── Les combos de Swapou, comptés par le serveur (swapou_combos) ──────────
const tableau11 = (t) => {
  const a = Array.isArray(t) ? t : [];
  const r = [];
  for (let i = 0; i < 11; i++) r.push(Math.max(0, Math.floor(Number(a[i]) || 0)));
  return r;
};
async function lireCombosSwapou(username) {
  const { rows } = await pool.query('SELECT * FROM swapou_combos WHERE username = $1',
    [String(username || '').toLowerCase()]);
  return rows[0] || null;
}
async function tousCombosSwapou() {
  const { rows } = await pool.query('SELECT * FROM swapou_combos ORDER BY username');
  return rows;
}
// La première fois qu'on voit un joueur : ses compteurs hérités de la fiche.
// `ON CONFLICT DO NOTHING` — l'héritage ne se prend qu'une fois.
async function heriterCombosSwapou(username, herites) {
  await pool.query(
    `INSERT INTO swapou_combos (username, herites, verifies) VALUES ($1, $2, $3)
     ON CONFLICT (username) DO NOTHING`,
    [String(username || '').toLowerCase(), JSON.stringify(tableau11(herites)), JSON.stringify(tableau11([]))]);
}
// Les combos d'une partie vérifiée, ajoutés case à case. Rend la ligne à jour.
async function ajouterCombosSwapou(username, combos) {
  const u = String(username || '').toLowerCase();
  const { rows } = await pool.query(
    `INSERT INTO swapou_combos (username, verifies) VALUES ($1, $2)
     ON CONFLICT (username) DO UPDATE SET maj_le = now(), verifies = (
       SELECT jsonb_agg(COALESCE((swapou_combos.verifies->>(i - 1))::int, 0)
                        + COALESCE((EXCLUDED.verifies->>(i - 1))::int, 0) ORDER BY i)
         FROM generate_series(1, 11) AS i)
     RETURNING *`,
    [u, JSON.stringify(tableau11(combos))]);
  return rows[0] || null;
}
// La décision de l'admin sur l'héritage : `herites` remplacé, la note dit ce
// qui en a été fait (« remis à zéro », « couverts par les parties rejouées »…).
async function fixerHeritesCombosSwapou(username, herites, note) {
  await pool.query(
    `UPDATE swapou_combos SET herites = $2, herites_note = $3, maj_le = now() WHERE username = $1`,
    [String(username || '').toLowerCase(), JSON.stringify(tableau11(herites)), String(note || '').slice(0, 200)]);
}
// Les fiches Swapou de tous les joueurs (slot 0) : l'héritage à la mise en
// service.
async function fichesSwapouTous() {
  const { rows } = await pool.query(
    `SELECT LOWER(u.username) AS username, f.data FROM fruti_slots f JOIN users u ON u.id = f.user_id
      WHERE f.game = 'swapou2' AND f.slot_id = 0`);
  return rows;
}
// Les parties d'un joueur dont les combos se recomptent : rejouées
// conformes (celles d'avant le rejeu décisif ont gardé leurs coups), à
// graine du serveur, hors IA.
async function partiesRejouablesSwapou(username) {
  const { rows } = await pool.query(
    `SELECT id, graine, coups, perso, combos, combos_comptes, fini_le FROM swapou_parties
      WHERE LOWER(username) = $1 AND fini_le IS NOT NULL AND verdict = 'conforme'
        AND source = 'serveur' AND NOT ia_detenteur AND coups <> '' ORDER BY fini_le`,
    [String(username || '').toLowerCase()]);
  return rows;
}
async function accordPartieSwapou(id, accord) {
  await pool.query('UPDATE swapou_parties SET accord = $2 WHERE id = $1',
    [String(id), accord ? JSON.stringify(accord) : null]);
}
// La liste de l'admin : les parties rendues (les graines jamais jouées ne
// disent rien), les plus récentes d'abord. Le journal des coups n'y est pas —
// il est lourd ; on le relit partie par partie.
async function listerPartiesSwapou(opts = {}) {
  const cond = ['fini_le IS NOT NULL'];
  const params = [];
  if (opts.username) { params.push(String(opts.username).toLowerCase()); cond.push(`LOWER(username) = $${params.length}`); }
  if (opts.verdict) { params.push(String(opts.verdict)); cond.push(`verdict = $${params.length}`); }
  if (opts.depuis) { params.push(new Date(opts.depuis)); cond.push(`fini_le >= $${params.length}`); }
  params.push(Math.max(1, Math.min(Number(opts.limit) || 100, 1000)));
  const { rows } = await pool.query(
    `SELECT id, username, graine, source, perso, cree_le, fini_le, score_declare, score_rejoue,
            verdict, raison, nb_coups, duree_ms, rythme, accord, ia_detenteur, tournoi,
            classe, classe_par, ranking_id, fd, essai, duree_serveur_ms, temps_jeu_ms, combos,
            combos_comptes, indices
       FROM swapou_parties WHERE ${cond.join(' AND ')}
      ORDER BY fini_le DESC LIMIT $${params.length}`, params);
  return rows;
}
// Le bilan par joueur : combien de parties, combien conformes, le meilleur
// score vérifié, la régularité moyenne du rythme.
async function bilanPartiesSwapou(depuis) {
  const { rows } = await pool.query(
    `SELECT username,
            COUNT(*)::int AS parties,
            COUNT(*) FILTER (WHERE verdict = 'conforme')::int AS conformes,
            COUNT(*) FILTER (WHERE verdict = 'divergent')::int AS divergentes,
            COUNT(*) FILTER (WHERE verdict = 'refuse')::int AS refusees,
            COUNT(*) FILTER (WHERE classe)::int AS classees,
            COUNT(*) FILTER (WHERE source = 'locale')::int AS locales,
            MAX(score_rejoue) FILTER (WHERE verdict = 'conforme') AS meilleur_verifie,
            MAX(score_declare) AS meilleur_declare,
            SUM(COALESCE((rythme->>'parIa')::int, 0))::int AS coups_ia,
            AVG((rythme->>'variation')::float) AS variation_moy,
            AVG((rythme->>'medianeMs')::float) AS mediane_moy
       FROM swapou_parties
      WHERE fini_le IS NOT NULL AND fini_le >= $1
      GROUP BY username ORDER BY MAX(score_declare) DESC NULLS LAST`,
    [depuis ? new Date(depuis) : new Date(0)]);
  return rows;
}
// La rétention : une graine jamais jouée ne vit que deux jours ; une partie,
// le temps annoncé par la politique de confidentialité.
async function purgerPartiesSwapou(jours) {
  const orph = await pool.query(
    `DELETE FROM swapou_parties WHERE fini_le IS NULL AND cree_le < now() - interval '2 days'`);
  const vieilles = await pool.query(
    'DELETE FROM swapou_parties WHERE cree_le < now() - make_interval(days => $1)',
    [Math.max(1, Number(jours) || 0)]);
  return orph.rowCount + vieilles.rowCount;
}

// ── Les parties vérifiées de MiniPixiz et Mini-Fever (parties_verifiees) ──
// Le départ : la graine donnée. `ON CONFLICT DO NOTHING` — un même jeton ne
// naît qu'une fois.
async function creerPartieVerifiee(p) {
  await pool.query(
    `INSERT INTO parties_verifiees (id, jeu, username, graine, mode, source, jour)
     VALUES ($1, $2, $3, $4, $5, 'serveur', $6) ON CONFLICT (id) DO NOTHING`,
    [String(p.id), String(p.jeu), String(p.username || '').toLowerCase(), Number(p.graine) >>> 0,
     Math.trunc(Number(p.mode) || 0), String(p.jour || '')]);
}
/**
 * La fin : la partie rendue, son verdict. Rend false si ce jeton a DÉJÀ été
 * rendu une fois (le rejeu d'un même jeton est refusé, même après un
 * redémarrage du serveur qui aurait vidé la mémoire).
 */
async function finirPartieVerifiee(p) {
  const valeurs = [String(p.id), String(p.jeu), String(p.username || '').toLowerCase(),
    Number(p.graine) >>> 0, Math.trunc(Number(p.mode) || 0), String(p.source || 'serveur'),
    String(p.jour || ''),
    Number.isFinite(Number(p.scoreDeclare)) ? Math.round(Number(p.scoreDeclare)) : null,
    Number.isFinite(Number(p.scoreVerifie)) ? Math.round(Number(p.scoreVerifie)) : null,
    String(p.verdict || 'non_verifiable'), String(p.raison || '').slice(0, 300),
    p.indices ? JSON.stringify(p.indices) : null, p.details ? JSON.stringify(p.details) : null,
    !!p.classe,
    Math.max(0, Math.min(Math.round(Number(p.dureeMs) || 0), 2147483647)),
    Math.max(0, Math.min(Math.round(Number(p.tempsJeuMs) || 0), 2147483647)),
    String(p.journal || '')];
  // La ligne du départ existe d'ordinaire ; on ne la clôt que si elle est
  // encore ouverte.
  const maj = await pool.query(
    `UPDATE parties_verifiees SET fini_le = now(), source = $6, jour = CASE WHEN $7::text = '' THEN jour ELSE $7::text END,
       graine = CASE WHEN graine = 0 THEN $4::bigint ELSE graine END, mode = $5::int,
       score_declare = $8, score_verifie = $9, verdict = $10, raison = $11, indices = $12,
       details = $13, classe = $14, duree_ms = $15, temps_jeu_ms = $16, journal = $17
     WHERE id = $1 AND fini_le IS NULL AND jeu = $2 AND LOWER(username) = $3 RETURNING id`, valeurs);
  if (maj.rowCount) return true;
  // Pas de ligne ouverte : soit le départ n'a jamais été écrit (la base était
  // en retard), soit la partie a déjà été rendue.
  const ins = await pool.query(
    `INSERT INTO parties_verifiees (id, jeu, username, graine, mode, source, jour, fini_le,
       score_declare, score_verifie, verdict, raison, indices, details, classe, duree_ms,
       temps_jeu_ms, journal)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
     ON CONFLICT (id) DO NOTHING RETURNING id`, valeurs);
  return ins.rowCount > 0;
}
async function partieVerifieeDejaRendue(id) {
  const { rows } = await pool.query('SELECT fini_le FROM parties_verifiees WHERE id = $1', [String(id || '')]);
  return !!(rows[0] && rows[0].fini_le);
}
async function lirePartieVerifiee(id) {
  const { rows } = await pool.query('SELECT * FROM parties_verifiees WHERE id = $1', [String(id || '')]);
  return rows[0] || null;
}
async function majVerdictPartieVerifiee(id, v) {
  await pool.query(
    `UPDATE parties_verifiees SET verdict = $2, score_verifie = $3, raison = $4,
       indices = COALESCE($5, indices), details = COALESCE($6, details) WHERE id = $1`,
    [String(id), String(v.verdict || 'non_verifiable'),
     Number.isFinite(Number(v.scoreVerifie)) ? Math.round(Number(v.scoreVerifie)) : null,
     String(v.raison || '').slice(0, 300),
     v.indices ? JSON.stringify(v.indices) : null, v.details ? JSON.stringify(v.details) : null]);
}
async function classerPartieVerifiee(id, admin) {
  await pool.query('UPDATE parties_verifiees SET classe = true, valide_par = $2 WHERE id = $1',
    [String(id), String(admin || 'admin').slice(0, 60)]);
}
// La liste de l'admin, sans le journal (lourd : il se relit partie par partie).
async function listerPartiesVerifiees(opts = {}) {
  const cond = ['fini_le IS NOT NULL'];
  const params = [];
  if (opts.jeu) { params.push(String(opts.jeu)); cond.push(`jeu = $${params.length}`); }
  if (opts.username) { params.push(String(opts.username).toLowerCase()); cond.push(`LOWER(username) = $${params.length}`); }
  if (opts.verdict) { params.push(String(opts.verdict)); cond.push(`verdict = $${params.length}`); }
  if (opts.depuis) { params.push(new Date(opts.depuis)); cond.push(`fini_le >= $${params.length}`); }
  params.push(Math.max(1, Math.min(Number(opts.limit) || 200, 1000)));
  const { rows } = await pool.query(
    `SELECT id, jeu, username, graine, mode, source, cree_le, fini_le, jour, score_declare,
            score_verifie, verdict, raison, indices, details - 'battementsBruts' AS details, classe, duree_ms, temps_jeu_ms,
            valide_par, length(journal)::int AS taille_journal
       FROM parties_verifiees WHERE ${cond.join(' AND ')}
      ORDER BY fini_le DESC LIMIT $${params.length}`, params);
  return rows;
}
// Les dernières parties CONFORMES (ou à écart toléré) d'un joueur à un jeu, la
// plus récente d'abord — pour la tendance au ralenti
// (antitricheLight.tendanceRalenti) : leurs durées réelles et de jeu.
async function dernieresPartiesConformes(username, jeu, limit) {
  const { rows } = await pool.query(
    `SELECT id, jeu, duree_ms, temps_jeu_ms, (details->>'minimumMs')::int AS minimum_ms, fini_le
       FROM parties_verifiees
      WHERE LOWER(username) = $1 AND jeu = $2 AND fini_le IS NOT NULL AND verdict IN ('conforme', 'ecart')
      ORDER BY fini_le DESC LIMIT $3`,
    [String(username || '').toLowerCase(), String(jeu || ''), Math.max(1, Math.min(Number(limit) || 20, 200))]);
  return rows;
}
// Par joueur : combien de parties, combien écartées, le meilleur classé.
async function bilanPartiesVerifiees(jeu, depuis) {
  const { rows } = await pool.query(
    `SELECT username, jeu,
            COUNT(*)::int AS parties,
            COUNT(*) FILTER (WHERE verdict = 'conforme')::int AS conformes,
            COUNT(*) FILTER (WHERE verdict = 'ecart')::int AS ecarts,
            COUNT(*) FILTER (WHERE verdict IN ('divergent', 'refuse'))::int AS ecartees,
            COUNT(*) FILTER (WHERE verdict = 'non_verifiable')::int AS non_verifiables,
            COUNT(*) FILTER (WHERE indices IS NOT NULL AND jsonb_array_length(indices) > 0)::int AS signalees,
            MAX(score_verifie) FILTER (WHERE classe) AS meilleur_classe,
            MAX(score_declare) AS meilleur_declare,
            ROUND(MAX(score_verifie * 60000.0 / temps_jeu_ms)
              FILTER (WHERE verdict = 'conforme' AND temps_jeu_ms > 0 AND score_verifie > 0))::int AS rythme_max
       FROM parties_verifiees
      WHERE fini_le IS NOT NULL AND fini_le >= $1 AND ($2::text = '' OR jeu = $2::text)
      GROUP BY username, jeu
      ORDER BY COUNT(*) FILTER (WHERE verdict IN ('divergent', 'refuse')) DESC, MAX(score_declare) DESC NULLS LAST`,
    [depuis ? new Date(depuis) : new Date(0), String(jeu || '')]);
  return rows;
}
// Le RYTHME de référence (antitricheLight.rythmePartie) : le 9e décile des
// points par minute de jeu des parties CONFORMES depuis `depuis`, par jeu et
// par palier — tous joueurs confondus, quel que soit le filtre de l'admin.
async function rythmesDeReference(depuis) {
  const { rows } = await pool.query(
    `SELECT jeu, mode, COUNT(*)::int AS n,
            percentile_cont(0.9) WITHIN GROUP (ORDER BY score_verifie * 60000.0 / temps_jeu_ms) AS decile
       FROM parties_verifiees
      WHERE fini_le IS NOT NULL AND fini_le >= $1 AND verdict = 'conforme'
        AND temps_jeu_ms > 0 AND score_verifie > 0
      GROUP BY jeu, mode`,
    [depuis ? new Date(depuis) : new Date(0)]);
  return rows.map((r) => ({ jeu: r.jeu, mode: Number(r.mode), n: r.n, decile: Number(r.decile) || 0 }));
}
// Le nombre de parties classées par joueur et par jour (noterPartie : chaque
// score envoyé, record battu ou non) — pour l'audit des scores anciens, qui
// n'ont pas d'autre trace de leurs parties. Aucune heure : un compteur.
async function partiesJoueurJourDepuis(jeux, depuisJour) {
  const { rows } = await pool.query(
    `SELECT jour, username, jeu, n FROM parties_joueur_jour WHERE jeu = ANY($1) AND jour >= $2`,
    [jeux, String(depuisJour || '')]);
  return rows;
}
// Le meilleur score CLASSÉ par une partie vérifiée, par joueur et par jour —
// sert à l'audit : un score au classement sans partie vérifiée derrière lui.
async function meilleursVerifiesParJour(jeu, depuisJour) {
  const { rows } = await pool.query(
    `SELECT LOWER(username) AS username, jour, MAX(score_verifie)::int AS score
       FROM parties_verifiees
      WHERE jeu = $1 AND classe AND jour >= $2
      GROUP BY LOWER(username), jour`,
    [String(jeu), String(depuisJour || '')]);
  return rows;
}
// Les archives du challenge, pour l'audit (lecture seule).
async function archivesChallengeDepuis(rankingIds, depuisJour) {
  const { rows } = await pool.query(
    `SELECT day_key, ranking_id, username, score, data, updated_at
       FROM challenge_score_archive
      WHERE ranking_id = ANY($1) AND day_key >= $2
      ORDER BY day_key DESC, score DESC`,
    [rankingIds, String(depuisJour || '')]);
  return rows;
}
// La rétention, comme Swapou : un jeton jamais rendu vit deux jours ; une
// partie, le temps annoncé par la politique de confidentialité.
async function purgerPartiesVerifiees(jours) {
  const orph = await pool.query(
    `DELETE FROM parties_verifiees WHERE fini_le IS NULL AND cree_le < now() - interval '2 days'`);
  const vieilles = await pool.query(
    'DELETE FROM parties_verifiees WHERE cree_le < now() - make_interval(days => $1)',
    [Math.max(1, Number(jours) || 0)]);
  return orph.rowCount + vieilles.rowCount;
}

// ── Le journal des connexions (connexions) ──
async function noterConnexion(c) {
  await pool.query(
    `INSERT INTO connexions (username, jour, ip, xff, socket_ip, appareil, navigateur, origine)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (username, jour, ip, appareil) DO UPDATE
       SET derniere = now(), n = connexions.n + 1,
           xff = EXCLUDED.xff, socket_ip = EXCLUDED.socket_ip,
           navigateur = EXCLUDED.navigateur, origine = EXCLUDED.origine`,
    [String(c.username || '').toLowerCase(), String(c.jour || ''),
     String(c.ip || '').slice(0, 64), String(c.xff || '').slice(0, 300),
     String(c.socketIp || '').slice(0, 64), String(c.appareil || '').slice(0, 80),
     String(c.navigateur || '').slice(0, 300), String(c.origine || '').slice(0, 20)]);
}
async function connexionsDe(username, limit = 200) {
  const { rows } = await pool.query(
    `SELECT jour, ip, xff, socket_ip, appareil, navigateur, origine, premiere, derniere, n
       FROM connexions WHERE LOWER(username) = $1 ORDER BY derniere DESC LIMIT $2`,
    [String(username || '').toLowerCase(), Math.max(1, Math.min(Number(limit) || 200, 2000))]);
  return rows;
}
async function purgerConnexions(jours) {
  const r = await pool.query(
    'DELETE FROM connexions WHERE derniere < now() - make_interval(days => $1)',
    [Math.max(1, Number(jours) || 0)]);
  return r.rowCount;
}
/*
 * LES INDICES DE MULTI-COMPTES, en paires (a < b). Rien n'est décidé ici :
 * chaque requête rend un type d'indice, le serveur les regroupe.
 *   · appareil   — le même jeton d'appareil (localStorage) sur deux comptes :
 *                  le plus fort ; il faut le même navigateur, le même profil ;
 *   · ip_jour    — la même adresse le même jour : une famille, une école, un
 *                  opérateur mobile le produisent aussi — c'est un indice
 *                  faible, qui compte surtout quand il se répète ;
 *   · ip_inscr   — la même adresse d'inscription ;
 *   · dons       — des kikooz passés de l'un à l'autre.
 * Une adresse partagée par trop de comptes le même jour (un point d'accès
 * public) est écartée : elle relierait tout le monde à tout le monde.
 */
async function indicesMultiComptes(jours, maxParIp = 6) {
  const j = Math.max(1, Number(jours) || 0);
  const q = async (sql, params) => (await pool.query(sql, params)).rows;
  const appareil = await q(
    `SELECT a.username AS a, b.username AS b, COUNT(DISTINCT a.jour)::int AS jours,
            MAX(GREATEST(a.derniere, b.derniere)) AS dernier
       FROM connexions a JOIN connexions b
         ON a.appareil = b.appareil AND a.username < b.username
      WHERE a.appareil <> '' AND a.derniere >= now() - make_interval(days => $1)
      GROUP BY a.username, b.username`, [j]);
  const jeton = await q(
    `SELECT LOWER(a.username) AS a, LOWER(b.username) AS b
       FROM users a JOIN users b ON a.device_token = b.device_token AND LOWER(a.username) < LOWER(b.username)
      WHERE a.device_token <> ''`);
  const ipJour = await q(
    `WITH partagees AS (
       SELECT jour, ip FROM connexions
        WHERE ip <> '' AND derniere >= now() - make_interval(days => $1)
        GROUP BY jour, ip HAVING COUNT(DISTINCT username) BETWEEN 2 AND $2)
     SELECT a.username AS a, b.username AS b, COUNT(DISTINCT a.jour)::int AS jours,
            ARRAY_AGG(DISTINCT a.ip) AS ips
       FROM connexions a JOIN connexions b
         ON a.jour = b.jour AND a.ip = b.ip AND a.username < b.username
       JOIN partagees p ON p.jour = a.jour AND p.ip = a.ip
      GROUP BY a.username, b.username`, [j, Math.max(2, Number(maxParIp) || 6)]);
  const ipInscr = await q(
    `SELECT LOWER(a.username) AS a, LOWER(b.username) AS b, a.register_ip AS ip
       FROM users a JOIN users b ON a.register_ip = b.register_ip AND LOWER(a.username) < LOWER(b.username)
      WHERE a.register_ip <> '' AND a.register_ip <> 'unknown'`);
  const dons = await q(
    `SELECT LEAST(LOWER(giver), LOWER(recipient)) AS a, GREATEST(LOWER(giver), LOWER(recipient)) AS b,
            COUNT(*)::int AS n, SUM(amount)::int AS total
       FROM kikooz_gifts WHERE LOWER(giver) <> LOWER(recipient)
      GROUP BY 1, 2`);
  const emails = await q(
    `SELECT LOWER(username) AS username, email FROM users WHERE COALESCE(email, '') <> ''`);
  return { appareil, jeton, ipJour, ipInscr, dons, emails };
}
// La fiche courte des comptes d'un groupe, lue en base : la mémoire du serveur
// ne tient que les comptes venus depuis son démarrage.
async function fichesComptes(noms) {
  if (!noms.length) return [];
  const { rows } = await pool.query(
    `SELECT LOWER(username) AS username, display_name, created_at, last_login, xp, referred_by, banned_until
       FROM users WHERE LOWER(username) = ANY($1)`,
    [noms.map((n) => String(n).toLowerCase())]);
  return rows;
}

async function loadShopPacks() {
  const { rows } = await pool.query('SELECT * FROM shop_packs ORDER BY id');
  return rows.map(r => {
    const p = {
      id: r.id,
      name: r.name,
      category: r.category || 'Accessoires',
      price: r.price || 0,
      description: r.description || '',
      suffix9: r.suffix9,
      comment: r.comment || r.description || '',
    };
    if (r.wallpaper_id) p.wallpaperId = r.wallpaper_id;
    if (r.picto) p.picto = r.picto;
    if (r.disabled) p.disabled = true;
    if (r.auteur) p.auteur = r.auteur;
    if (r.prunelle) p.prunelle = r.prunelle;
    if (r.maquillage) p.maquillage = r.maquillage;
    if (r.incarnation) p.incarnation = r.incarnation;
    if (r.name_en) p.name_en = r.name_en;
    if (r.description_en) p.description_en = r.description_en;
    if (r.comment_en) p.comment_en = r.comment_en;
    return p;
  });
}

async function upsertShopPack(pack) {
  await pool.query(
    `INSERT INTO shop_packs (id, name, category, price, description, suffix9, comment, wallpaper_id, picto, disabled, auteur, prunelle, maquillage, incarnation,
                             name_en, description_en, comment_en)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
     ON CONFLICT (id) DO UPDATE SET
       name = $2, category = $3, price = $4, description = $5, suffix9 = $6, comment = $7, wallpaper_id = $8, picto = $9, disabled = $10, auteur = $11, prunelle = $12, maquillage = $13, incarnation = $14,
       name_en = $15, description_en = $16, comment_en = $17`,
    [pack.id, pack.name, pack.category || 'Accessoires', pack.price || 0, pack.description || '', pack.suffix9, pack.comment || '', pack.wallpaperId || null, pack.picto || null, !!pack.disabled, String(pack.auteur || ''), String(pack.prunelle || ''), String(pack.maquillage || ''), String(pack.incarnation || ''),
      String(pack.name_en || ''), String(pack.description_en || ''), String(pack.comment_en || '')]
  );
}

async function deleteShopPack(id) {
  await pool.query('DELETE FROM shop_packs WHERE id = $1', [id]);
}

// ── Historique des achats boutique ──
async function insertShopPurchase(p) {
  await pool.query(
    `INSERT INTO shop_purchases (username, pack_id, pack_name, category, price)
     VALUES ($1, $2, $3, $4, $5)`,
    [p.username, p.packId ?? null, p.packName || '', p.category || '', Number(p.price) || 0]
  );
}
// Nombre d'achats par joueur et par pack, pour une liste de packs donnée.
// Sert à RECONSTRUIRE les pass quotidiens d'après l'historique d'achats quand
// l'état FD d'un joueur a été perdu (les pass sont payés en kikooz : la vérité
// de ce qui est dû se trouve ici).
// ── Les reventes ──
async function insertShopSale(s) {
  await pool.query(
    `INSERT INTO shop_sales (username, pack_id, pack_name, price) VALUES ($1, $2, $3, $4)`,
    [s.username, s.packId ?? null, s.packName || '', Number(s.price) || 0]
  );
}
// Ce qu'un joueur a acheté et revendu d'un article, et le dernier prix payé :
// un exemplaire encore en poche a été ACHETÉ si les achats dépassent les
// reventes, OFFERT sinon (poussé par l'admin, gagné, accordé avec un rôle).
async function bilanAchatsRevente(username, packId) {
  const u = String(username || ''), id = Number(packId);
  const a = await pool.query(
    `SELECT COUNT(*)::int AS n, MAX(created_at) AS dernier FROM shop_purchases
      WHERE LOWER(username) = LOWER($1) AND pack_id = $2`, [u, id]);
  const v = await pool.query(
    `SELECT COUNT(*)::int AS n FROM shop_sales WHERE LOWER(username) = LOWER($1) AND pack_id = $2`, [u, id]);
  const p = await pool.query(
    `SELECT price FROM shop_purchases WHERE LOWER(username) = LOWER($1) AND pack_id = $2
      ORDER BY created_at DESC, id DESC LIMIT 1`, [u, id]);
  return {
    achats: a.rows[0] ? a.rows[0].n : 0,
    ventes: v.rows[0] ? v.rows[0].n : 0,
    dernierPrix: p.rows[0] ? (Number(p.rows[0].price) || 0) : 0,
  };
}
// Retire UN exemplaire d'un article de l'inventaire (le plus récent) : la
// ligne poussée à l'achat n'a pas encore sa clé en mémoire, on vise l'article.
async function deleteAccessoryByShopId(userId, shopId) {
  const r = await pool.query(
    `DELETE FROM user_accessories WHERE id = (
       SELECT id FROM user_accessories WHERE user_id = $1 AND shop_id = $2
        ORDER BY created_at DESC, id DESC LIMIT 1)`,
    [userId, Number(shopId)]);
  return r.rowCount || 0;
}

/*
 * LES EXEMPLAIRES ORPHELINS.
 *
 * Un article supprimé de la boutique laissait ses exemplaires dans les
 * inventaires : le joueur les voyait toujours, mais la revente comme la mise
 * au rebut passent par l'ARTICLE — introuvable — et refusaient donc de les
 * prendre. Ils restaient là, invendables et indéboulonnables.
 *
 * `shop_id IS NULL` n'est pas un orphelin : c'est un accessoire qui ne vient
 * pas de la boutique (cadeau, accessoire d'époque), il n'a aucun article à
 * retrouver.
 */
async function listerAccessoiresOrphelins(idsConnus) {
  const ids = (Array.isArray(idsConnus) ? idsConnus : []).map(Number).filter(Number.isFinite);
  const { rows } = await pool.query(
    `SELECT u.username, a.id, a.acc_id, a.shop_id, a.name
       FROM user_accessories a JOIN users u ON u.id = a.user_id
      WHERE a.shop_id IS NOT NULL AND NOT (a.shop_id = ANY($1::int[]))
      ORDER BY a.shop_id, LOWER(u.username)`,
    [ids]);
  return rows;
}
async function supprimerAccessoiresOrphelins(idsConnus) {
  const ids = (Array.isArray(idsConnus) ? idsConnus : []).map(Number).filter(Number.isFinite);
  const { rowCount } = await pool.query(
    `DELETE FROM user_accessories
      WHERE shop_id IS NOT NULL AND NOT (shop_id = ANY($1::int[]))`,
    [ids]);
  return rowCount || 0;
}
// TOUS les exemplaires d'un article, chez tout le monde — ce que la suppression
// d'un article de la boutique doit faire pour ne pas semer d'orphelins.
async function supprimerAccessoiresParArticle(shopId) {
  const { rowCount } = await pool.query(
    'DELETE FROM user_accessories WHERE shop_id = $1', [Number(shopId)]);
  return rowCount || 0;
}

async function countPurchasesByUserAndPack(packIds) {
  if (!Array.isArray(packIds) || !packIds.length) return [];
  const { rows } = await pool.query(
    `SELECT LOWER(username) AS username, pack_id, COUNT(*)::int AS n
       FROM shop_purchases
      WHERE pack_id = ANY($1::int[])
      GROUP BY LOWER(username), pack_id`,
    [packIds]
  );
  return rows;
}
// État FD brut d'une liste de joueurs (par pseudo minuscule) — lecture directe,
// sans charger les comptes en mémoire (la reconstruction touche surtout des
// joueurs hors-ligne).
async function getFdStatesFor(usernames) {
  if (!Array.isArray(usernames) || !usernames.length) return [];
  const { rows } = await pool.query(
    `SELECT LOWER(username) AS username, fd_state FROM users WHERE LOWER(username) = ANY($1::text[])`,
    [usernames]
  );
  return rows;
}
// Liste paginée, filtrable par catégorie (ex. 'Pass') et par joueur.
async function listShopPurchases({ category = null, username = null, limit = 100, offset = 0 } = {}) {  const conds = [];
  const params = [];
  if (category) { params.push(category); conds.push(`category = $${params.length}`); }
  if (username) { params.push(username.toLowerCase()); conds.push(`LOWER(username) = $${params.length}`); }
  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
  params.push(Math.min(1000, Math.max(1, Number(limit) || 100)));
  const limIdx = params.length;
  params.push(Math.max(0, Number(offset) || 0));
  const offIdx = params.length;
  const { rows } = await pool.query(
    `SELECT id, username, pack_id, pack_name, category, price, created_at
       FROM shop_purchases ${where}
      ORDER BY created_at DESC, id DESC
      LIMIT $${limIdx} OFFSET $${offIdx}`,
    params
  );
  return rows;
}
// Synthèse : nombre d'achats + total kikooz par produit (filtrable par catégorie).
async function shopPurchaseSummary(category = null) {
  const params = [];
  let where = '';
  if (category) { params.push(category); where = 'WHERE category = $1'; }
  const { rows } = await pool.query(
    `SELECT pack_name, category,
            COUNT(*)::int AS purchases,
            COUNT(DISTINCT LOWER(username))::int AS buyers,
            COALESCE(SUM(price), 0)::int AS total_kikooz
       FROM shop_purchases ${where}
      GROUP BY pack_name, category
      ORDER BY purchases DESC`,
    params
  );
  return rows;
}

// ── Custom wallpapers (fonds d'écran uploadés depuis l'admin) ──
// Metadata only (no bytes) — feeds the in-memory wallpaper registry at boot.
async function loadWallpapers() {
  const { rows } = await pool.query('SELECT id, name, color, ext FROM wallpapers ORDER BY created_at');
  return rows.map(r => ({ id: r.id, name: r.name, color: r.color, ext: r.ext || 'jpg' }));
}
async function getWallpaperImage(id) {
  const { rows } = await pool.query('SELECT mime, data FROM wallpapers WHERE id = $1', [id]);
  return rows[0] ? { mime: rows[0].mime, data: rows[0].data } : null;
}
async function upsertWallpaper(wp) {
  await pool.query(
    `INSERT INTO wallpapers (id, name, color, mime, ext, data)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET name = $2, color = $3, mime = $4, ext = $5, data = $6`,
    [wp.id, wp.name, wp.color, wp.mime, wp.ext, wp.data]
  );
}
// ── Images de boutique éditables (aperçu produit, ex. feutre spécial) ──
async function getShopAsset(key) {
  const { rows } = await pool.query('SELECT mime, data FROM shop_assets WHERE key = $1', [key]);
  return rows[0] ? { mime: rows[0].mime, data: rows[0].data } : null;
}
async function upsertShopAsset(key, mime, data) {
  await pool.query(
    `INSERT INTO shop_assets (key, mime, data, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (key) DO UPDATE SET mime = $2, data = $3, updated_at = now()`,
    [key, mime, data]
  );
}
async function listShopAssetKeys() {
  const { rows } = await pool.query('SELECT key, mime, updated_at FROM shop_assets ORDER BY key');
  return rows;
}
// ── Map challenge MotionBall 2 (mb2data.dat persisté : le disque est éphémère) ──
async function getMb2Map(slot) {
  const { rows } = await pool.query('SELECT day_key, seed, data, updated_at FROM mb2_maps WHERE slot = $1', [slot]);
  return rows[0] || null;
}
// Pose la map 'current' en décalant l'ancienne 'current' vers 'previous' (dans une
// transaction : jamais d'état à moitié décalé).
async function setMb2CurrentMap(dayKey, seed, data) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO mb2_maps (slot, day_key, seed, data, updated_at)
       SELECT 'previous', day_key, seed, data, now() FROM mb2_maps WHERE slot = 'current'
       ON CONFLICT (slot) DO UPDATE SET day_key = EXCLUDED.day_key, seed = EXCLUDED.seed, data = EXCLUDED.data, updated_at = now()`
    );
    await client.query(
      `INSERT INTO mb2_maps (slot, day_key, seed, data, updated_at)
       VALUES ('current', $1, $2, $3, now())
       ON CONFLICT (slot) DO UPDATE SET day_key = $1, seed = $2, data = $3, updated_at = now()`,
      [dayKey, String(seed || ''), data]
    );
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}
// Échange 'current' ↔ 'previous' (bouton admin « Rétablir la map précédente »).
// Renvoie la nouvelle 'current' (l'ex-previous), ou null s'il n'y a pas de previous.
async function swapMb2Maps() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT slot, day_key, seed, data FROM mb2_maps FOR UPDATE');
    const cur = rows.find((r) => r.slot === 'current');
    const prev = rows.find((r) => r.slot === 'previous');
    if (!prev) { await client.query('ROLLBACK'); return null; }
    const put = (slot, r) => client.query(
      `INSERT INTO mb2_maps (slot, day_key, seed, data, updated_at) VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (slot) DO UPDATE SET day_key = $2, seed = $3, data = $4, updated_at = now()`,
      [slot, r.day_key, r.seed, r.data]
    );
    await put('current', prev);
    if (cur) await put('previous', cur);
    await client.query('COMMIT');
    return { day_key: prev.day_key, seed: prev.seed, data: prev.data };
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}
// ── Map challenge Mini-Wave (les niveaux du jour, figés jusqu'à minuit Paris) ──
async function getMiniwaveMap() {
  const { rows } = await pool.query(
    "SELECT day_key, seed, data, updated_at FROM miniwave_maps WHERE slot = 'current'");
  return rows[0] || null;
}
async function setMiniwaveMap(dayKey, seed, data) {
  await pool.query(
    `INSERT INTO miniwave_maps (slot, day_key, seed, data, updated_at)
     VALUES ('current', $1, $2, $3, now())
     ON CONFLICT (slot) DO UPDATE SET day_key = $1, seed = $2, data = $3, updated_at = now()`,
    [dayKey, String(seed || ''), data]
  );
}

// ── Frutisnake : la carte du tournoi (graine, script, exigences, ouvert/fermé) ──
/*
 * BURNING KIWI — LES FANTÔMES.
 *
 * Un par joueur et par circuit, celui du meilleur temps. Le remplacement se
 * décide ICI, en une écriture : `DO UPDATE … WHERE race_time > $4` ne touche
 * la ligne que si le nouveau temps est meilleur, donc deux onglets qui
 * finissent leur course en même temps ne peuvent pas se voler la place.
 * La réponse dit si la ligne a bougé.
 */
async function getBkiwiGhost(userId, track) {
  const { rows } = await pool.query(
    'SELECT track, car, race_time, data FROM bkiwi_ghosts WHERE user_id = $1 AND track = $2',
    [userId, track]);
  return rows[0] || null;
}
async function upsertBkiwiGhost(userId, track, car, raceTime, data) {
  const { rows } = await pool.query(
    `INSERT INTO bkiwi_ghosts (user_id, track, car, race_time, data, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (user_id, track) DO UPDATE
       SET car = $3, race_time = $4, data = $5, updated_at = now()
       WHERE bkiwi_ghosts.race_time > $4
     RETURNING race_time`,
    [userId, track, car, raceTime, data]);
  return rows.length > 0;
}

/**
 * JamaJama — les niveaux du mode Édition (cf. jama_niveaux). Le serveur les
 * charge tous au démarrage (le tournoi et les statistiques les lisent sans
 * attendre) ; chaque écriture repasse ici.
 */
async function listJamaNiveaux() {
  const { rows } = await pool.query(
    `SELECT id, auteur, titre, contenu, valide, record,
            EXTRACT(EPOCH FROM valide_le) * 1000 AS valide_le,
            EXTRACT(EPOCH FROM created_at) * 1000 AS created_at
       FROM jama_niveaux ORDER BY id`);
  return rows;
}
async function insertJamaNiveau(userId, auteur, titre, contenu) {
  const { rows } = await pool.query(
    `INSERT INTO jama_niveaux (user_id, auteur, titre, contenu)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [userId || null, auteur, titre, contenu]);
  return rows[0].id;
}
// Un niveau validé ne bouge plus : la garde « NOT valide » vaut aussi en base,
// pour qu'une requête en retard ne réécrive pas un niveau du tournoi.
async function updateJamaNiveau(id, auteur, titre, contenu) {
  const { rowCount } = await pool.query(
    `UPDATE jama_niveaux SET titre = $3, contenu = $4, updated_at = now()
      WHERE id = $1 AND auteur = $2 AND NOT valide`,
    [id, auteur, titre, contenu]);
  return rowCount > 0;
}
async function validerJamaNiveau(id, auteur, titre, contenu, record) {
  const { rowCount } = await pool.query(
    `UPDATE jama_niveaux SET titre = $3, contenu = $4, record = $5, valide = TRUE,
            valide_le = now(), updated_at = now()
      WHERE id = $1 AND auteur = $2 AND NOT valide`,
    [id, auteur, titre, contenu, record]);
  return rowCount > 0;
}
async function deleteJamaNiveau(id, auteur) {
  const { rowCount } = await pool.query(
    'DELETE FROM jama_niveaux WHERE id = $1 AND auteur = $2', [id, auteur]);
  return rowCount > 0;
}

async function getSnake3Tournoi() {
  const { rows } = await pool.query(
    'SELECT graine, carte, exigences, ouvert, classement, organique, manuelle, updated_at '
    + "FROM snake3_tournoi WHERE slot = 'current'");
  return rows[0] || null;
}
async function setSnake3Tournoi(etat) {
  await pool.query(
    `INSERT INTO snake3_tournoi (slot, graine, carte, exigences, ouvert, classement, organique, manuelle, updated_at)
     VALUES ('current', $1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (slot) DO UPDATE SET graine = $1, carte = $2, exigences = $3, ouvert = $4,
       classement = $5, organique = $6, manuelle = $7, updated_at = now()`,
    [String(etat.graine || ''), String(etat.carte || '[]'), String(etat.exigences || '[]'),
      !!etat.ouvert, !!etat.classement, etat.organique !== false, !!etat.manuelle]
  );
}

// ── Quiz images (MikeHorny "image" quizzes, uploaded from the admin) ──
// Metadata only (no bytes) — feeds the in-memory quiz-image registry at boot.
async function loadQuizImages() {
  const { rows } = await pool.query('SELECT id, title, ext, mime, w, h FROM quiz_images ORDER BY created_at');
  return rows.map((r) => ({ id: r.id, title: r.title || '', ext: r.ext || 'jpg', mime: r.mime, w: r.w || 0, h: r.h || 0 }));
}
async function getQuizImage(id) {
  const { rows } = await pool.query('SELECT mime, data FROM quiz_images WHERE id = $1', [id]);
  return rows[0] ? { mime: rows[0].mime, data: rows[0].data } : null;
}
async function upsertQuizImage(img) {
  await pool.query(
    `INSERT INTO quiz_images (id, title, mime, ext, w, h, data)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET title = $2, mime = $3, ext = $4, w = $5, h = $6, data = $7`,
    [img.id, img.title || '', img.mime, img.ext, img.w || 0, img.h || 0, img.data]
  );
}
async function deleteQuizImage(id) {
  await pool.query('DELETE FROM quiz_images WHERE id = $1', [id]);
}

async function deleteWallpaper(id) {
  await pool.query('DELETE FROM wallpaper_images WHERE id = $1', [id]);
  await pool.query('DELETE FROM wallpaper_reglages WHERE id = $1', [id]);
  await pool.query('DELETE FROM wallpapers WHERE id = $1', [id]);
}

// ── Les réglages d'un fond (cf. reglerFond dans server.js) ──
async function loadReglagesFonds() {
  const f = await pool.query('SELECT id, name, color, color_nuit FROM wallpaper_reglages');
  const i = await pool.query('SELECT id, variante, ext, version FROM wallpaper_images');
  return {
    fonds: f.rows.map((r) => ({ id: r.id, name: r.name, color: r.color, colorNuit: r.color_nuit })),
    images: i.rows,
  };
}
// Seuls les champs présents dans `r` changent ; colorNuit: null l'efface.
async function reglerFond(id, r) {
  await pool.query(
    `INSERT INTO wallpaper_reglages (id, name, color, color_nuit)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET
       name = COALESCE($2, wallpaper_reglages.name),
       color = COALESCE($3, wallpaper_reglages.color),
       color_nuit = CASE WHEN $5::boolean THEN $4 ELSE wallpaper_reglages.color_nuit END,
       updated_at = now()`,
    [id, r.name || null, r.color || null, r.colorNuit || null, r.colorNuit !== undefined]
  );
}
async function poserImageFond(i) {
  await pool.query(
    `INSERT INTO wallpaper_images (id, variante, mime, ext, version, data)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id, variante) DO UPDATE SET mime = $3, ext = $4, version = $5, data = $6`,
    [i.id, i.variante, i.mime, i.ext, i.version, i.data]
  );
}
async function getImageFond(id, variante) {
  const { rows } = await pool.query('SELECT mime, data FROM wallpaper_images WHERE id = $1 AND variante = $2', [id, variante]);
  return rows[0] || null;
}
async function retirerImageFond(id, variante) {
  await pool.query('DELETE FROM wallpaper_images WHERE id = $1 AND variante = $2', [id, variante]);
}

// ── Images de posts du forum (adressées par contenu, durables en base) ──
async function upsertForumImage(hash, mime, ext, data) {
  await pool.query(
    `INSERT INTO forum_images (hash, mime, ext, data) VALUES ($1, $2, $3, $4)
     ON CONFLICT (hash) DO NOTHING`,
    [hash, mime, ext, data]
  );
}
async function getForumImage(hash) {
  const { rows } = await pool.query('SELECT mime, ext, data FROM forum_images WHERE hash = $1', [hash]);
  return rows[0] ? { mime: rows[0].mime, ext: rows[0].ext, data: rows[0].data } : null;
}
async function forumImageExists(hash) {
  const { rows } = await pool.query('SELECT 1 FROM forum_images WHERE hash = $1', [hash]);
  return rows.length > 0;
}

// ── Pictos inédits (admin) — métadonnées au boot, octets à la demande ──
async function loadCustomPictos() {
  const { rows } = await pool.query(
    'SELECT name, display_name, category, mime, octet_length(data) AS size, created_at FROM custom_pictos ORDER BY created_at'
  );
  return rows;
}
async function getCustomPictoImage(name) {
  const { rows } = await pool.query('SELECT mime, data FROM custom_pictos WHERE name = $1', [name]);
  return rows[0] ? { mime: rows[0].mime, data: rows[0].data } : null;
}
async function upsertCustomPicto(p) {
  await pool.query(
    `INSERT INTO custom_pictos (name, display_name, category, mime, data)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (name) DO UPDATE SET display_name = $2, category = $3, mime = $4, data = $5`,
    [p.name, p.displayName, p.category, p.mime, p.data]
  );
}
async function updateCustomPictoMeta(name, displayName, category) {
  const r = await pool.query(
    'UPDATE custom_pictos SET display_name = $2, category = $3 WHERE name = $1',
    [name, displayName, category]
  );
  return r.rowCount > 0;
}
async function deleteCustomPicto(name) {
  await pool.query('DELETE FROM custom_pictos WHERE name = $1', [name]);
}
// Nombre de possesseurs par picto (pour la liste admin).
async function countGameItemOwners(names) {
  if (!Array.isArray(names) || !names.length) return {};
  const { rows } = await pool.query(
    'SELECT item_name, COUNT(*)::int AS n FROM user_game_items WHERE item_name = ANY($1) GROUP BY item_name',
    [names]
  );
  const map = {};
  for (const r of rows) map[r.item_name] = r.n;
  return map;
}
// Comme addGameItem mais indique si la ligne a réellement été créée
// (false = le joueur possédait déjà le picto).
async function addGameItemIfNew(userId, itemName) {
  const { rows } = await pool.query(
    'INSERT INTO user_game_items (user_id, item_name) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING user_id',
    [userId, itemName]
  );
  return rows.length > 0;
}
// Donne un picto à TOUS les comptes en une requête ; renvoie id + username des
// comptes nouvellement servis (pour notifier et synchroniser la mémoire).
async function grantGameItemToAll(itemName) {
  const { rows } = await pool.query(
    `WITH ins AS (
       INSERT INTO user_game_items (user_id, item_name)
       SELECT id, $1 FROM users
       ON CONFLICT DO NOTHING
       RETURNING user_id
     )
     SELECT u.id, u.username FROM ins JOIN users u ON u.id = ins.user_id`,
    [itemName]
  );
  return rows;
}
// Retire un picto de tous les inventaires ; renvoie le nombre de lignes supprimées.
async function removeGameItemFromAll(itemName) {
  const r = await pool.query('DELETE FROM user_game_items WHERE item_name = $1', [itemName]);
  return r.rowCount || 0;
}
/*
 * Retire une liste de pictos de TOUS les inventaires (les anciens pictos de
 * Mini-Fever, 26 décembre 2026). Rien n'est perdu : chaque ligne retirée est
 * d'abord copiée dans `user_game_items_retires`, avec sa date d'origine — de
 * quoi les rendre si la décision changeait. Une seule transaction ; relancée,
 * elle ne trouve plus rien et ne fait rien. Rend le nombre de pictos retirés.
 */
async function retirerPictosDeTous(items) {
  const liste = (Array.isArray(items) ? items : []).map(String).filter(Boolean);
  if (!liste.length) return 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`CREATE TABLE IF NOT EXISTS user_game_items_retires (
      user_id INTEGER NOT NULL, item_name TEXT NOT NULL, created_at TIMESTAMPTZ, retire_le TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await client.query(
      `INSERT INTO user_game_items_retires (user_id, item_name, created_at)
       SELECT user_id, item_name, created_at FROM user_game_items WHERE item_name = ANY($1)`, [liste]);
    const r = await client.query('DELETE FROM user_game_items WHERE item_name = ANY($1)', [liste]);
    await client.query('COMMIT');
    return r.rowCount || 0;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}
// Recherche tolérante à la casse (listes de pseudos saisies dans l'admin).
async function findUserByUsernameInsensitive(username) {
  const { rows } = await pool.query(
    'SELECT * FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
    [String(username || '')]
  );
  return rows[0] || null;
}

// ── Les marques du serveur (app_state) ──
// Un drapeau durable, lu au démarrage. `getAppState` rend null quand la marque
// n'existe pas — c'est la question qu'on pose : « est-ce la première fois ? »
async function getAppState(key) {
  const { rows } = await pool.query('SELECT value FROM app_state WHERE key = $1', [key]);
  return rows.length ? rows[0].value : null;
}
async function setAppState(key, value) {
  await pool.query(
    `INSERT INTO app_state (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [key, String(value == null ? '' : value)]
  );
}

// ── LES QUÊTES DE GROMELIN ──
async function quetesChargerSemaine(semaine) {
  const { rows } = await pool.query(
    `SELECT username, quete_id, etat, fait_at, gain FROM quetes_progres WHERE semaine = $1`, [String(semaine)]);
  return rows;
}
async function quetesEnregistrer(semaine, username, queteId, etat) {
  await pool.query(
    `INSERT INTO quetes_progres (semaine, username, quete_id, etat, updated_at) VALUES ($1, $2, $3, $4::jsonb, now())
     ON CONFLICT (semaine, username, quete_id) DO UPDATE SET etat = $4::jsonb, updated_at = now()
      WHERE quetes_progres.fait_at IS NULL`,
    [String(semaine), String(username).toLowerCase(), String(queteId), JSON.stringify(etat || {})]);
}
// Pose `fait_at` et le gain — une seule fois : rend true si c'est cet appel
// qui l'a posé (c'est lui, et lui seul, qui paie).
async function quetesMarquerFaite(semaine, username, queteId, etat, gain) {
  const r = await pool.query(
    `INSERT INTO quetes_progres (semaine, username, quete_id, etat, fait_at, gain, updated_at)
     VALUES ($1, $2, $3, $4::jsonb, now(), $5, now())
     ON CONFLICT (semaine, username, quete_id) DO UPDATE SET etat = $4::jsonb, fait_at = now(), gain = $5, updated_at = now()
      WHERE quetes_progres.fait_at IS NULL
     RETURNING fait_at`,
    [String(semaine), String(username).toLowerCase(), String(queteId), JSON.stringify(etat || {}), Math.max(0, Math.floor(Number(gain) || 0))]);
  return r.rowCount > 0;
}
async function quetesChargerContrats(semaine) {
  const { rows } = await pool.query(
    'SELECT username, propositions, choix, signe_at FROM quetes_contrats WHERE semaine = $1', [String(semaine)]);
  return rows;
}
async function quetesEnregistrerContrat(semaine, username, propositions) {
  await pool.query(
    `INSERT INTO quetes_contrats (semaine, username, propositions) VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (semaine, username) DO NOTHING`,
    [String(semaine), String(username).toLowerCase(), JSON.stringify(propositions || [])]);
}
// La signature : une seule fois par semaine (rend true si c'est celle-ci).
async function quetesSignerContrat(semaine, username, choix) {
  const r = await pool.query(
    `UPDATE quetes_contrats SET choix = $3, signe_at = now()
      WHERE semaine = $1 AND username = $2 AND choix IS NULL RETURNING signe_at`,
    [String(semaine), String(username).toLowerCase(), Number(choix)]);
  return r.rowCount > 0;
}
// L'historique d'un joueur au Challenge : le meilleur de chaque jour, par
// classement, de `depuisJour` (inclus) à `avantJour` (exclu).
async function quetesHistoriqueJoueur(username, depuisJour, rankingIds, avantJour) {
  const { rows } = await pool.query(
    `SELECT ranking_id, day_key, score, data FROM challenge_score_archive
      WHERE LOWER(username) = $1 AND day_key >= $2 AND day_key < $4 AND ranking_id = ANY($3)`,
    [String(username).toLowerCase(), String(depuisJour), rankingIds, String(avantJour || '9999-12-31')]);
  return rows;
}
async function quetesChargerIndividuelles(semaine) {
  const { rows } = await pool.query('SELECT username, quetes, connu, reserve, echange, niveaux FROM quetes_individuelles WHERE semaine = $1', [String(semaine)]);
  return rows;
}
// La première préparation fait foi (deux visites simultanées : une seule liste).
async function quetesEnregistrerIndividuelles(semaine, username, quetes, connu, extra) {
  const x = extra || {};
  await pool.query(
    `INSERT INTO quetes_individuelles (semaine, username, quetes, connu, reserve, niveaux) VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6::jsonb)
     ON CONFLICT (semaine, username) DO NOTHING`,
    [String(semaine), String(username).toLowerCase(), JSON.stringify(quetes || []), !!connu,
      JSON.stringify(x.reserve || []), JSON.stringify(x.niveaux || {})]);
  const { rows } = await pool.query('SELECT quetes, connu, reserve, echange, niveaux FROM quetes_individuelles WHERE semaine = $1 AND username = $2',
    [String(semaine), String(username).toLowerCase()]);
  return rows[0] || null;
}
// L'échange de la semaine : une seule fois (rend true si c'est celui-ci).
// La liste retaillée par l'admin (les quêtes faites gardées) : on remplace tout sauf l'échange.
async function quetesRemplacerIndividuelles(semaine, username, quetes, reserve, niveaux) {
  const r = await pool.query(
    `UPDATE quetes_individuelles SET quetes = $3::jsonb, reserve = $4::jsonb, niveaux = $5::jsonb WHERE semaine = $1 AND username = $2`,
    [String(semaine), String(username).toLowerCase(), JSON.stringify(quetes || []), JSON.stringify(reserve || []), JSON.stringify(niveaux || {})]);
  return r.rowCount > 0;
}
async function quetesEchangerIndividuelle(semaine, username, quetes, reserve, echange) {
  const r = await pool.query(
    `UPDATE quetes_individuelles SET quetes = $3::jsonb, reserve = $4::jsonb, echange = $5::jsonb
      WHERE semaine = $1 AND username = $2 AND echange IS NULL`,
    [String(semaine), String(username).toLowerCase(), JSON.stringify(quetes), JSON.stringify(reserve || []), JSON.stringify(echange)]);
  return r.rowCount > 0;
}
async function quetesOublierProgres(semaine, username, queteId) {
  await pool.query('DELETE FROM quetes_progres WHERE semaine = $1 AND username = $2 AND quete_id = $3 AND fait_at IS NULL',
    [String(semaine), String(username).toLowerCase(), String(queteId)]);
}
// Les premiers pas déjà faits, toutes semaines confondues.
async function quetesPremiersPasFaits(username) {
  const { rows } = await pool.query(
    `SELECT DISTINCT quete_id FROM quetes_progres WHERE username = $1 AND fait_at IS NOT NULL AND quete_id LIKE 'pas-%'`,
    [String(username).toLowerCase()]);
  return rows.map((r) => r.quete_id);
}
// Le parc entier au Challenge, pour les paliers : les scores archivés de ces
// classements, de `depuisJour` (inclus) à `avantJour` (exclu).
async function quetesArchiveParc(rankingIds, depuisJour, avantJour) {
  const { rows } = await pool.query(
    `SELECT ranking_id, username, day_key, score, data FROM challenge_score_archive
      WHERE ranking_id = ANY($1) AND day_key >= $2 AND day_key < $3`,
    [rankingIds, String(depuisJour), String(avantJour)]);
  return rows;
}
async function quetesChargerPrimes(semaine) {
  const { rows } = await pool.query('SELECT ranking_id, username, score, ancien, ancien_score, gain, pris_at FROM quetes_primes WHERE semaine = $1', [String(semaine)]);
  return rows;
}
// Une prime prise : la première de la semaine sur ce classement (rend true si c'est celle-ci).
async function quetesPrendrePrime(semaine, rankingId, username, score, ancien, ancienScore, gain) {
  const r = await pool.query(
    `INSERT INTO quetes_primes (semaine, ranking_id, username, score, ancien, ancien_score, gain)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (semaine, ranking_id) DO NOTHING`,
    [String(semaine), String(rankingId), String(username).toLowerCase(), Number(score), ancien ? String(ancien).toLowerCase() : null,
      ancienScore == null ? null : Number(ancienScore), Math.max(0, Math.floor(Number(gain) || 0))]);
  return r.rowCount > 0;
}
async function quetesChargerVisites() {
  const { rows } = await pool.query('SELECT username, semaine, vu_at FROM quetes_visites');
  return rows;
}
async function quetesNoterVisite(username, semaine) {
  await pool.query(
    `INSERT INTO quetes_visites (username, semaine, vu_at) VALUES ($1, $2, now())
     ON CONFLICT (username) DO UPDATE SET semaine = $2, vu_at = now()`,
    [String(username).toLowerCase(), String(semaine)]);
}
// L'admin remet à zéro la semaine d'un joueur (pour tester) : l'avancement
// part, la visite aussi ; les kikooz déjà versés restent versés.
async function quetesReinitialiser(semaine, username) {
  const u = String(username).toLowerCase();
  const r = await pool.query('DELETE FROM quetes_progres WHERE semaine = $1 AND username = $2', [String(semaine), u]);
  await pool.query('DELETE FROM quetes_visites WHERE username = $1', [u]);
  await pool.query('DELETE FROM quetes_contrats WHERE semaine = $1 AND username = $2', [String(semaine), u]);
  await pool.query('DELETE FROM quetes_individuelles WHERE semaine = $1 AND username = $2', [String(semaine), u]);
  return r.rowCount;
}
async function quetesRetirerQuete(semaine, queteId) {
  const r = await pool.query('DELETE FROM quetes_progres WHERE semaine = $1 AND quete_id = $2 AND fait_at IS NULL',
    [String(semaine), String(queteId)]);
  return r.rowCount;
}
// Les semaines passées : combien de joueurs, de quêtes faites, de kikooz versés.
async function quetesHistorique(n) {
  const { rows } = await pool.query(
    `SELECT semaine, COUNT(DISTINCT username)::int AS joueurs,
            COUNT(*) FILTER (WHERE fait_at IS NOT NULL)::int AS faites,
            COALESCE(SUM(gain) FILTER (WHERE fait_at IS NOT NULL), 0)::int AS kikooz
       FROM quetes_progres WHERE quete_id <> 'bonus-semaine' GROUP BY semaine ORDER BY semaine DESC LIMIT $1`, [Math.max(1, Number(n) || 8)]);
  return rows;
}
// Les scores archivés d'un classement du jour depuis une date (calibrage des quêtes).
async function quetesArchive(rankingId, depuisJour) {
  const { rows } = await pool.query(
    `SELECT username, score, data FROM challenge_score_archive WHERE ranking_id = $1 AND day_key >= $2`,
    [String(rankingId), String(depuisJour)]);
  return rows;
}
// LE CALIBRAGE d'une quête au score : sur les jours archivés depuis `depuisJour`,
// combien de joueurs ont joué ce classement, et combien ont atteint le seuil au
// moins une fois ; et la même chose en journées (un joueur × un jour).
async function quetesCalibrageScore(rankingId, seuil, inverse, depuisJour) {
  const cmp = inverse ? 'score <= $2' : 'score >= $2';
  const { rows } = await pool.query(
    `SELECT COUNT(DISTINCT LOWER(username))::int AS joueurs,
            COUNT(DISTINCT LOWER(username)) FILTER (WHERE ${cmp})::int AS atteint,
            COUNT(*)::int AS journees,
            COUNT(*) FILTER (WHERE ${cmp})::int AS journees_atteintes
       FROM challenge_score_archive WHERE ranking_id = $1 AND day_key >= $3`,
    [String(rankingId), Number(seuil) || 0, String(depuisJour)]);
  return rows[0] || { joueurs: 0, atteint: 0, journees: 0, journees_atteintes: 0 };
}

// ── MikeHorny quiz questions ──
function parseAnswersField(s) {
  try { const v = JSON.parse(s); if (Array.isArray(v)) return v.map((x) => String(x)); } catch (e) { /* fall through */ }
  return String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
}
// La version anglaise d'une question : `en` = { q, a, r } (facultatif). En
// mémoire, elle se range à plat : qEn, aEn, rEn.
async function loadKilouteQuestions() {
  const { rows } = await pool.query('SELECT * FROM kiloute_questions ORDER BY sort_order, id');
  return rows.map((r) => ({ id: r.id, q: r.question, a: parseAnswersField(r.answers), r: r.reveal || '', image: r.image || null,
    qEn: r.question_en || '', aEn: parseAnswersField(r.answers_en || '[]'), rEn: r.reveal_en || '' }));
}
async function insertKilouteQuestion(question, answers, reveal, sortOrder, image, en) {
  const e = en || {};
  const { rows } = await pool.query(
    'INSERT INTO kiloute_questions (question, answers, reveal, sort_order, image, question_en, answers_en, reveal_en) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
    [question, JSON.stringify(answers || []), reveal || '', sortOrder || 0, image || null,
     e.q || '', JSON.stringify(e.a || []), e.r || '']
  );
  return rows[0].id;
}
// `en` absent : la version anglaise ne bouge pas.
async function updateKilouteQuestion(id, question, answers, reveal, image, en) {
  await pool.query(
    `UPDATE kiloute_questions SET question = $2, answers = $3, reveal = $4, image = $5,
       question_en = COALESCE($6, question_en), answers_en = COALESCE($7, answers_en), reveal_en = COALESCE($8, reveal_en)
     WHERE id = $1`,
    [id, question, JSON.stringify(answers || []), reveal || '', image || null,
     en ? (en.q || '') : null, en ? JSON.stringify(en.a || []) : null, en ? (en.r || '') : null]
  );
}
async function deleteKilouteQuestion(id) {
  await pool.query('DELETE FROM kiloute_questions WHERE id = $1', [id]);
}

// ── Quizz (événements multi-questions, distincts du backlog quotidien) ──
function parseQuizQuestions(s) {
  try { const v = JSON.parse(s); if (Array.isArray(v)) return v; } catch (e) { /* fall through */ }
  return [];
}
async function loadQuizzes() {
  const { rows } = await pool.query('SELECT * FROM quizzes ORDER BY sort_order, id');
  return rows.map((r) => ({ id: r.id, name: r.name, nameEn: r.name_en || '', reward: r.reward || 60, windowSec: r.window_sec || 90, time: r.schedule_time || null, questions: parseQuizQuestions(r.questions) }));
}
async function insertQuiz(name, reward, windowSec, questions, sortOrder, scheduleTime, nameEn) {
  const { rows } = await pool.query(
    'INSERT INTO quizzes (name, reward, window_sec, questions, sort_order, schedule_time, name_en) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
    [name, reward || 60, windowSec || 90, JSON.stringify(questions || []), sortOrder || 0, scheduleTime || null, nameEn || '']
  );
  return rows[0].id;
}
// `nameEn` absent : le nom anglais ne bouge pas.
async function updateQuiz(id, name, reward, windowSec, questions, scheduleTime, nameEn) {
  await pool.query(
    'UPDATE quizzes SET name = $2, reward = $3, window_sec = $4, questions = $5, schedule_time = $6, name_en = COALESCE($7, name_en) WHERE id = $1',
    [id, name, reward || 60, windowSec || 90, JSON.stringify(questions || []), scheduleTime || null, nameEn == null ? null : String(nameEn)]
  );
}
async function deleteQuiz(id) {
  await pool.query('DELETE FROM quizzes WHERE id = $1', [id]);
}

// ── Trombinoscope ──
// Le jeu de données est petit et change rarement (imports CSV ponctuels) : on le
// stocke en bloc. replaceTrombinoscope() réécrit toute la table dans une
// transaction (DELETE + insert en masse), comme setUserItems().
async function loadTrombinoscope() {
  const { rows } = await pool.query('SELECT * FROM trombinoscope ORDER BY sort_order, id');
  return rows.map((r) => ({ id: r.id, pseudo: r.pseudo, bouille: r.bouille }));
}
async function replaceTrombinoscope(entries) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM trombinoscope');
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i] || {};
      await client.query(
        'INSERT INTO trombinoscope (pseudo, bouille, sort_order) VALUES ($1, $2, $3)',
        [String(e.pseudo || ''), String(e.bouille || ''), i]
      );
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// ── Cache durable des images de bouilles (PNG/GIF) ──
async function getBouilleImage(key) {
  const { rows } = await pool.query('SELECT fmt, bytes FROM bouille_images WHERE key = $1', [key]);
  if (!rows.length) return null;
  return { fmt: rows[0].fmt, bytes: rows[0].bytes }; // bytes = Buffer (BYTEA)
}
async function bouilleImageExists(key) {
  const { rows } = await pool.query('SELECT 1 FROM bouille_images WHERE key = $1', [key]);
  return rows.length > 0;
}
async function upsertBouilleImage(key, fmt, bytes) {
  await pool.query(
    `INSERT INTO bouille_images (key, fmt, bytes, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (key) DO UPDATE SET fmt = EXCLUDED.fmt, bytes = EXCLUDED.bytes, updated_at = now()`,
    [key, fmt, bytes]);
}
async function countBouilleImages() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM bouille_images');
  return rows[0] ? rows[0].n : 0;
}
// Supprime les images « vides » (octets < maxBytes) : une capture trop précoce
// enregistre une PNG de fond (~1,3 ko) au lieu de la bouille. On les purge pour
// forcer leur re-génération au prochain réchauffage.
async function deleteSmallBouilleImages(maxBytes) {
  const { rowCount } = await pool.query('DELETE FROM bouille_images WHERE octet_length(bytes) < $1', [maxBytes]);
  return rowCount || 0;
}
async function countSmallBouilleImages(maxBytes) {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM bouille_images WHERE octet_length(bytes) < $1', [maxBytes]);
  return rows[0] ? rows[0].n : 0;
}
// Répartition des tailles des images en cache : aide à choisir le seuil de purge
// (vides ≈ < 11 ko, vraies bouilles ≈ ≥ 16 ko).
async function bouilleImageSizeHistogram() {
  const { rows } = await pool.query(`
    SELECT
      count(*) FILTER (WHERE octet_length(bytes) < 2000)::int                                      AS lt2k,
      count(*) FILTER (WHERE octet_length(bytes) >= 2000  AND octet_length(bytes) < 6000)::int      AS k2_6,
      count(*) FILTER (WHERE octet_length(bytes) >= 6000  AND octet_length(bytes) < 11000)::int     AS k6_11,
      count(*) FILTER (WHERE octet_length(bytes) >= 11000 AND octet_length(bytes) < 16000)::int     AS k11_16,
      count(*) FILTER (WHERE octet_length(bytes) >= 16000)::int                                     AS ge16k,
      count(*)::int                                                                                 AS total
    FROM bouille_images`);
  return rows[0] || { lt2k: 0, k2_6: 0, k6_11: 0, k11_16: 0, ge16k: 0, total: 0 };
}

// ── Chat banned words ──
async function loadChatBannedWords() {
  const { rows } = await pool.query('SELECT id, word FROM chat_banned_words ORDER BY id');
  return rows;
}
async function addChatBannedWord(word) {
  const { rows } = await pool.query(
    'INSERT INTO chat_banned_words (word) VALUES ($1) ON CONFLICT (word) DO NOTHING RETURNING id, word',
    [word],
  );
  return rows[0] || null;
}
async function updateChatBannedWord(id, word) {
  const { rows } = await pool.query(
    'UPDATE chat_banned_words SET word = $2 WHERE id = $1 RETURNING id, word',
    [id, word],
  );
  return rows[0] || null;
}
async function deleteChatBannedWord(id) {
  const r = await pool.query('DELETE FROM chat_banned_words WHERE id = $1', [id]);
  return r.rowCount > 0;
}

// ── Forum word replacements ──
async function loadForumWordReplacements() {
  const { rows } = await pool.query('SELECT id, word, replacement FROM forum_word_replacements ORDER BY id');
  return rows;
}
async function addForumWordReplacement(word, replacement) {
  const { rows } = await pool.query(
    'INSERT INTO forum_word_replacements (word, replacement) VALUES ($1, $2) ON CONFLICT (word) DO NOTHING RETURNING id, word, replacement',
    [word, replacement],
  );
  return rows[0] || null;
}
async function updateForumWordReplacement(id, word, replacement) {
  const { rows } = await pool.query(
    'UPDATE forum_word_replacements SET word = $2, replacement = $3 WHERE id = $1 RETURNING id, word, replacement',
    [id, word, replacement],
  );
  return rows[0] || null;
}
async function deleteForumWordReplacement(id) {
  const r = await pool.query('DELETE FROM forum_word_replacements WHERE id = $1', [id]);
  return r.rowCount > 0;
}

async function archiveChallengeScores(dayKey, rankingIds) {
  if (!Array.isArray(rankingIds) || rankingIds.length === 0) return;
  await pool.query(
    `INSERT INTO challenge_score_archive (day_key, ranking_id, username, score, data, updated_at)
     SELECT $1, s.ranking_id, u.username, s.score, s.data, s.updated_at
     FROM scores s
     JOIN users u ON u.id = s.user_id
     WHERE s.ranking_id = ANY($2::text[])
     ON CONFLICT (day_key, ranking_id, username) DO UPDATE
       SET score = EXCLUDED.score,
           data = EXCLUDED.data,
           updated_at = EXCLUDED.updated_at`,
    [dayKey, rankingIds]
  );
}

async function getArchivedScores(rankingId, dayKey) {
  const { rows } = await pool.query(
    `SELECT username, score, data, updated_at FROM challenge_score_archive
     WHERE ranking_id = $1 AND day_key = $2`,
    [rankingId, dayKey]
  );
  return rows;
}

async function getArchivedScoresForDay(dayKey) {
  const { rows } = await pool.query(
    'SELECT ranking_id, username, score, data FROM challenge_score_archive WHERE day_key = $1',
    [dayKey]
  );
  return rows;
}

async function deleteMedalsByDay(dayKey) {
  await pool.query('DELETE FROM challenge_medals WHERE awarded_day = $1', [dayKey]);
}

async function deleteWallpaperAccessories(wallpaperShopIds) {
  const ids = Array.isArray(wallpaperShopIds) ? wallpaperShopIds : [];
  const { rowCount } = await pool.query(
    `DELETE FROM user_accessories
     WHERE value LIKE 'wp:%' OR shop_id = ANY($1::int[])`,
    [ids]
  );
  return rowCount;
}

async function getAllMedals() {
  const { rows } = await pool.query(
    `SELECT username, ranking_id, game, rank, medal, awarded_day, created_at
     FROM challenge_medals ORDER BY awarded_day DESC, ranking_id ASC, rank ASC`
  );
  return rows;
}

async function getMedalDays() {
  const { rows } = await pool.query(
    'SELECT DISTINCT awarded_day FROM challenge_medals ORDER BY awarded_day DESC LIMIT 60'
  );
  return rows.map(r => r.awarded_day);
}

async function getArchiveDays() {
  const { rows } = await pool.query(
    'SELECT DISTINCT day_key FROM challenge_score_archive ORDER BY day_key DESC LIMIT 60'
  );
  return rows.map(r => r.day_key);
}

// Toutes les lignes d'archive d'un joueur (toutes journées confondues). Sert à
// l'import admin pour comparer un record importé au meilleur déjà connu.
async function getArchivedScoresForUser(username) {
  const { rows } = await pool.query(
    'SELECT ranking_id, score, data FROM challenge_score_archive WHERE LOWER(username) = LOWER($1)',
    [username]
  );
  return rows;
}

/*
 * LES RECORDS DE MINI-CORRIDOR (table corridor_records).
 *
 * corridorRecordsReprendre : le meilleur score de CHAQUE joueur dans un
 * classement (scores en place ∪ archive de tous les jours) devient son record
 * du mode donné. Une seule requête, pour tous les comptes — y compris ceux qui
 * ne sont pas revenus depuis des mois. Elle ne fait que MONTER un record : la
 * relancer ne change rien, et un record déjà meilleur n'est jamais écrasé.
 * `jusquau` (jour 'AAAA-MM-JJ') borne l'archive ; `userId` limite à un compte.
 * À égalité, le score le plus ancien donne sa date.
 */
/*
 * LE RETOUR DU MODE CLASSIQUE AU CHALLENGE (Mini-Corridor). Du 26 décembre 2026 à 13 h au
 * démarrage qui porte ce code, le classement `rankingId` a reçu des parties d'un AUTRE mode
 * (le challenge de la cartouche). Elles en sortent, du tableau en place comme de l'archive
 * (donc du livre des records du Club) ; et le meilleur score que chaque joueur avait fait
 * AVANT `depuis`, ce jour-là, y revient — on le relit dans les parties tracées (acceptées).
 * `jourBascule` : le jour de `depuis` ; `jourEnPlace` : le jour du tableau en place.
 * Une seule transaction. Rend le compte de ce qui a été retiré et rétabli.
 */
async function corridorRetourClassique(rankingId, depuis, jourBascule, jourEnPlace) {
  const client = await pool.connect();
  const AVANT = `SELECT DISTINCT ON (LOWER(t.username)) LOWER(t.username) AS username, t.score, t.data, t.fin
                   FROM parties_tracees t
                  WHERE t.ranking_id = $1::text AND t.jour = $3::text AND t.fin < $2::timestamptz AND t.score > 0
                    AND (t.reponse->>'ok') = 'true' AND (t.reponse->>'exclu') IS NULL
                  ORDER BY LOWER(t.username), t.score DESC, t.fin ASC`;
  try {
    await client.query('BEGIN');
    const enPlace = await client.query('DELETE FROM scores WHERE ranking_id = $1 AND updated_at >= $2::timestamptz RETURNING user_id', [rankingId, depuis]);
    let retablis = 0;
    if (jourEnPlace === jourBascule && enPlace.rowCount) {
      const r = await client.query(
        `INSERT INTO scores (user_id, ranking_id, score, data, updated_at)
         SELECT u.id, $1::text, a.score, a.data, a.fin FROM (${AVANT}) a JOIN users u ON LOWER(u.username) = a.username
          WHERE u.id = ANY($4::int[])
         ON CONFLICT (user_id, ranking_id) DO NOTHING`,
        [rankingId, depuis, jourBascule, enPlace.rows.map((x) => x.user_id)]);
      retablis += r.rowCount;
    }
    const archive = await client.query(
      'DELETE FROM challenge_score_archive WHERE ranking_id = $1 AND day_key >= $3 AND updated_at >= $2::timestamptz RETURNING day_key, LOWER(username) AS username',
      [rankingId, depuis, jourBascule]);
    const duJour = archive.rows.filter((x) => x.day_key === jourBascule).map((x) => x.username);
    if (duJour.length) {
      const r = await client.query(
        `INSERT INTO challenge_score_archive (day_key, ranking_id, username, score, data, updated_at)
         SELECT $3::text, $1::text, a.username, a.score, a.data, a.fin FROM (${AVANT}) a
          WHERE a.username = ANY($4::text[])
            AND NOT EXISTS (SELECT 1 FROM challenge_score_archive x WHERE x.day_key = $3::text AND x.ranking_id = $1::text AND LOWER(x.username) = a.username)`,
        [rankingId, depuis, jourBascule, duJour]);
      retablis += r.rowCount;
    }
    await client.query('COMMIT');
    return { enPlace: enPlace.rowCount, archive: archive.rowCount, retablis };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}
async function corridorRecordsReprendre(rankingId, mode, opts) {
  const o = opts || {};
  const { rows } = await pool.query(
    `INSERT INTO corridor_records (user_id, mode, score, data, record_at, source)
     SELECT DISTINCT ON (c.user_id) c.user_id, $2::text, c.score, COALESCE(c.data, ''), c.updated_at, 'reprise'
       FROM (
         SELECT s.user_id, s.score, s.data, s.updated_at
           FROM scores s WHERE s.ranking_id = $1 AND s.score > 0 AND NOT $5::boolean
         UNION ALL
         SELECT u.id AS user_id, a.score, a.data, a.updated_at
           FROM challenge_score_archive a JOIN users u ON LOWER(u.username) = LOWER(a.username)
          WHERE a.ranking_id = $1 AND a.score > 0 AND ($3::text IS NULL OR a.day_key <= $3)
       ) c
      WHERE ($4::int IS NULL OR c.user_id = $4)
      ORDER BY c.user_id, c.score DESC, c.updated_at ASC NULLS LAST
     ON CONFLICT (user_id, mode) DO UPDATE
       SET score = EXCLUDED.score, data = EXCLUDED.data, record_at = EXCLUDED.record_at,
           source = EXCLUDED.source, updated_at = now()
       WHERE EXCLUDED.score > corridor_records.score
     RETURNING user_id`,
    [rankingId, mode, o.jusquau || null, o.userId || null, !!o.sansEnPlace]
  );
  return rows.length;
}
// Un score de partie : il n'entre que s'il BAT le record du joueur dans ce mode.
async function corridorRecordNoter(userId, mode, score, data, source) {
  const n = Math.trunc(Number(score) || 0);
  if (!userId || !(n > 0)) return false;
  const { rows } = await pool.query(
    `INSERT INTO corridor_records (user_id, mode, score, data, record_at, source)
     VALUES ($1, $2, $3, $4, now(), $5)
     ON CONFLICT (user_id, mode) DO UPDATE
       SET score = EXCLUDED.score, data = EXCLUDED.data, record_at = EXCLUDED.record_at,
           source = EXCLUDED.source, updated_at = now()
       WHERE EXCLUDED.score > corridor_records.score
     RETURNING user_id`,
    [userId, mode, n, data || '', source || 'partie']
  );
  return rows.length > 0;
}
async function corridorRecordsDe(userId) {
  if (!userId) return [];
  const { rows } = await pool.query(
    'SELECT mode, score, data, record_at, source FROM corridor_records WHERE user_id = $1', [userId]);
  return rows;
}
/*
 * LA CARTE DE POULPI (table poulpi_cartes) : un objet par joueur.
 */
async function poulpiCarteDe(userId) {
  if (!userId) return null;
  const { rows } = await pool.query('SELECT data FROM poulpi_cartes WHERE user_id = $1', [userId]);
  return rows.length && rows[0].data && typeof rows[0].data === 'object' ? rows[0].data : null;
}
async function poulpiCarteEcrire(userId, data) {
  if (!userId) return false;
  await pool.query(
    `INSERT INTO poulpi_cartes (user_id, data, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [userId, JSON.stringify(data || {})]);
  return true;
}
/*
 * LA CARTE DE ZIBAL (table zibal_cartes) : un objet par joueur.
 */
async function zibalCarteDe(userId) {
  if (!userId) return null;
  const { rows } = await pool.query('SELECT data FROM zibal_cartes WHERE user_id = $1', [userId]);
  return rows.length && rows[0].data && typeof rows[0].data === 'object' ? rows[0].data : null;
}
// Toutes les cartes : pour classer les temps d'entraînement de chacun parmi ceux des autres.
async function zibalCartesToutes() {
  const { rows } = await pool.query('SELECT data FROM zibal_cartes');
  return rows.map((r) => r.data).filter((d) => d && typeof d === 'object');
}
async function zibalCarteEcrire(userId, data) {
  if (!userId) return false;
  await pool.query(
    `INSERT INTO zibal_cartes (user_id, data, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [userId, JSON.stringify(data || {})]);
  return true;
}
// Retire le record d'un joueur dans un mode (un score annulé par l'admin).
async function corridorRecordEffacer(userId, mode) {
  if (!userId) return 0;
  const r = await pool.query('DELETE FROM corridor_records WHERE user_id = $1 AND mode = $2', [userId, mode]);
  return r.rowCount || 0;
}
async function corridorRecordsCompter() {
  const { rows } = await pool.query('SELECT mode, COUNT(*)::int AS n FROM corridor_records GROUP BY mode');
  const out = {};
  for (const r of rows) out[r.mode] = r.n;
  return out;
}

// Écrit/écrase UNE ligne d'archive (import admin de records antidatés). Le
// day_key historique garantit que le score n'entre jamais dans le challenge
// du jour (qui ne lit que la table `scores` live) tout en figurant dans le
// livre des records (getAllTimeBestScores = scores ∪ archive).
async function upsertArchivedScore(dayKey, rankingId, username, score, data, updatedAt) {
  await pool.query(
    `INSERT INTO challenge_score_archive (day_key, ranking_id, username, score, data, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (day_key, ranking_id, username) DO UPDATE
       SET score = EXCLUDED.score, data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
    [dayKey, rankingId, username, Math.trunc(Number(score) || 0), data || '', updatedAt || null]
  );
}

// All-time best score per (ranking_id, username), combining the live scores
// table with historical entries from challenge_score_archive. Used by the
// "livre des records" view. `rankingId` : un seul classement (la vitrine des
// jeux, que chaque visiteur d'une publicité demande).
async function getAllTimeBestScores(rankingId) {
  const { rows } = await pool.query(
    `WITH combined AS (
       SELECT s.ranking_id, u.username, s.score, s.data, s.updated_at
         FROM scores s JOIN users u ON u.id = s.user_id
       UNION ALL
       SELECT a.ranking_id, a.username, a.score, a.data, a.updated_at
         FROM challenge_score_archive a
     )
     SELECT ranking_id, username, score, data, updated_at
       FROM combined` + (rankingId ? ' WHERE ranking_id = $1' : ''),
    rankingId ? [rankingId] : []
  );
  return rows;
}

// ── Forum ──

async function forumGetCategories() {
  const { rows } = await pool.query(
    'SELECT * FROM forum_categories ORDER BY sort_order, id'
  );
  return rows;
}

/**
 * Combien de sujets ont du NOUVEAU pour ce frutiz.
 *
 * Même règle que les dossiers du forum (`forumGetBoards` / `forumGetTopics`) :
 * un sujet compte tant que son dernier message est postérieur à la marque de
 * lecture — et un sujet jamais ouvert compte aussi, d'où le repli sur l'époque.
 *
 * Un seul ajout : on ne se compte pas soi-même. Poster un message y déposait un
 * `last_post_at` tout neuf sans marque de lecture en face, donc son propre sujet
 * s'allumait au visage de son auteur.
 *
 * Sert au voyant du raccourci Forum sur /light.
 *
 * `mode` est la préférence `forum_notify` (14) : 0 n'allume plus rien, 2 ne
 * compte que les sujets SUIVIS, et tout le reste — 1 compris, le défaut —
 * garde le décompte d'avant. Un appelant qui ne passe rien obtient donc
 * exactement le comportement historique.
 *
 * `caches` : les forums que ce frutiz ne voit pas (server.js, forumsCaches). Leurs
 * sujets allumaient un voyant qu'il ne pouvait pas éteindre en les lisant.
 */
const FORUM_NOTIFY_AUCUNE = 0;
const FORUM_NOTIFY_SUIVIS = 2;

const parametresCaches = (c) => [(c && c.categories) || [], (c && c.boards) || [], (c && c.sauf) || []];
async function forumCountUnread(username, mode, caches) {
  if (!username) return 0;
  if (mode === FORUM_NOTIFY_AUCUNE) return 0;
  const suivisSeuls = mode === FORUM_NOTIFY_SUIVIS;
  const { rows } = await pool.query(`
    SELECT COUNT(*)::int AS n
    FROM forum_topics t
    LEFT JOIN forum_topic_reads r
      ON r.topic_id = t.id AND r.username = $1
    ${suivisSeuls ? 'JOIN forum_topic_follows w ON w.topic_id = t.id AND w.username = $1' : ''}
    WHERE t.last_post_at > COALESCE(r.read_at, 'epoch'::timestamptz)
      AND LOWER(COALESCE(t.last_post_by, '')) <> LOWER($1)
      AND NOT EXISTS (SELECT 1 FROM forum_boards b JOIN forum_categories c ON c.id = b.category_id
                       WHERE b.id = t.board_id AND (b.name = ANY($3::text[])
                        OR (c.name = ANY($2::text[]) AND b.name <> ALL($4::text[]))))
  `, [username, ...parametresCaches(caches)]);
  return (rows[0] && rows[0].n) || 0;
}

/**
 * Poser ou retirer le ❤ sur un sujet.
 *
 * @returns {boolean} l'état APRÈS l'appel — suivi ou non
 */
async function forumSetTopicFollow(username, topicId, on) {
  if (!username || !topicId) return false;
  if (on) {
    await pool.query(
      `INSERT INTO forum_topic_follows (username, topic_id)
       VALUES ($1, $2) ON CONFLICT (username, topic_id) DO NOTHING`,
      [username, topicId]
    );
    return true;
  }
  await pool.query(
    'DELETE FROM forum_topic_follows WHERE username = $1 AND topic_id = $2',
    [username, topicId]
  );
  return false;
}

async function forumIsTopicFollowed(username, topicId) {
  if (!username || !topicId) return false;
  const { rows } = await pool.query(
    'SELECT 1 FROM forum_topic_follows WHERE username = $1 AND topic_id = $2',
    [username, topicId]
  );
  return rows.length > 0;
}

// Qui suit ce sujet — la liste que la notification de nouveau message
// parcourt. L'auteur du message n'est PAS écarté ici : c'est à l'appelant de
// le faire, comme il écarte déjà les joueurs présents devant leur écran.
async function forumTopicFollowers(topicId) {
  if (!topicId) return [];
  const { rows } = await pool.query(
    'SELECT username FROM forum_topic_follows WHERE topic_id = $1',
    [topicId]
  );
  return rows.map((r) => r.username);
}

async function forumGetBoards(username = null) {
  // unreadSubquery returns TRUE if any topic in the board has a
  // last_post_at newer than the user's last read mark (or no read mark
  // at all). Anonymous viewers always get FALSE so the UI keeps the
  // base folder_big.gif.
  const unreadSql = username
    ? `EXISTS (
         SELECT 1 FROM forum_topics t
         LEFT JOIN forum_topic_reads r
           ON r.topic_id = t.id AND r.username = $1
         WHERE t.board_id = b.id
           AND t.last_post_at > COALESCE(r.read_at, 'epoch'::timestamptz)
       )`
    : 'FALSE';
  const params = username ? [username] : [];
  const { rows } = await pool.query(`
    SELECT b.*,
      (SELECT c.name FROM forum_categories c WHERE c.id = b.category_id) AS category_name,
      ${unreadSql} AS unread,
      (SELECT COUNT(*) FROM forum_topics t WHERE t.board_id = b.id) AS topic_count,
      (SELECT COUNT(*) FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id WHERE t.board_id = b.id) AS post_count,
      (SELECT t2.last_post_at FROM forum_topics t2 WHERE t2.board_id = b.id ORDER BY t2.last_post_at DESC LIMIT 1) AS last_activity,
      (SELECT t2.last_post_by FROM forum_topics t2 WHERE t2.board_id = b.id ORDER BY t2.last_post_at DESC LIMIT 1) AS last_activity_by,
      (SELECT t2.id FROM forum_topics t2 WHERE t2.board_id = b.id ORDER BY t2.last_post_at DESC LIMIT 1) AS last_activity_topic
    FROM forum_boards b ORDER BY b.sort_order, b.id
  `, params);
  return rows;
}

async function forumGetTopics(boardId, page, perPage, username = null) {
  const offset = (page - 1) * perPage;
  // Same unread logic per row: TRUE when last_post_at > read_at, also TRUE
  // when there's no read row yet (user has never opened the topic).
  const unreadSelect = username
    ? `(t.last_post_at > COALESCE(r.read_at, 'epoch'::timestamptz)) AS unread`
    : 'FALSE AS unread';
  const unreadJoin = username
    ? `LEFT JOIN forum_topic_reads r ON r.topic_id = t.id AND r.username = $4
       LEFT JOIN forum_topic_follows w ON w.topic_id = t.id AND w.username = $4`
    : '';
  // Le ❤ de la liste : le sujet est-il suivi par celui qui regarde ? Un
  // visiteur anonyme n'en suit aucun.
  const followedSelect = username ? '(w.username IS NOT NULL) AS followed' : 'FALSE AS followed';
  const params = username
    ? [boardId, perPage, offset, username]
    : [boardId, perPage, offset];
  const { rows } = await pool.query(`
    SELECT t.*,
      ${unreadSelect},
      ${followedSelect},
      (SELECT COUNT(*) FROM forum_posts p WHERE p.topic_id = t.id) - 1 AS reply_count
    FROM forum_topics t
    ${unreadJoin}
    WHERE t.board_id = $1
    ORDER BY t.is_sticky DESC, t.last_post_at DESC
    LIMIT $2 OFFSET $3
  `, params);
  const { rows: countRows } = await pool.query(
    'SELECT COUNT(*) AS total FROM forum_topics WHERE board_id = $1', [boardId]
  );
  return { topics: rows, total: Number(countRows[0].total) };
}

/*
 * JUSQU'OÙ ce joueur a lu ce sujet. Posé à chaque ouverture d'une page.
 *
 * `jusquAPostId` est le DERNIER message effectivement affiché. C'est ce qui
 * rend la marque juste sur un sujet long : lire la page 1 d'un fil de trois
 * pages posait jusqu'ici `now()`, et déclarait donc lues les deux pages qu'on
 * n'avait pas ouvertes — le sujet s'éteignait dans les non-lus, et
 * `forumFirstUnreadPost` n'avait plus rien à trouver. Sans argument (« tout
 * marquer comme lu »), on garde `now()`.
 *
 * ON PASSE L'IDENTIFIANT, PAS LA DATE. `created_at` est un TIMESTAMPTZ, donc
 * précis à la microseconde ; une date qui fait l'aller-retour par JavaScript
 * revient arrondie à la MILLISECONDE, donc légèrement AVANT l'originale. La
 * marque tombait ainsi juste sous le dernier message lu, qui se retrouvait
 * « non lu » au rechargement — la page ne bougeait plus d'un cran. En laissant
 * SQL relire la date lui-même, elle garde toute sa précision.
 *
 * GREATEST : la marque n'avance jamais à reculons. Revenir à la page 1 d'un
 * sujet qu'on avait lu jusqu'au bout ne doit pas le rendre non lu.
 */
async function forumMarkTopicRead(username, topicId, jusquAPostId) {
  /*
   * LE DERNIER MESSAGE LU EST LE DERNIER DU SUJET → LE SUJET EST LU.
   *
   * Le voyant compare `forum_topics.last_post_at` à la marque. Or cette date
   * était posée par un `now()` À PART, juste après l'insertion du message :
   * quelques microsecondes de plus que le `created_at` du message lui-même.
   * Une marque à `created_at` restait donc TOUJOURS en deçà, et un sujet lu
   * jusqu'au bout restait « non lu » — seul « tout marquer comme lu » (qui
   * pose now()) l'éteignait. C'est ce que les joueurs décrivaient.
   *
   * Quand le message marqué est le dernier du sujet, la marque prend donc le
   * plus grand des deux : sa date, ou celle que le sujet porte — et le sujet
   * s'éteint. Un message marqué qui N'EST PAS le dernier laisse la marque à
   * sa date : ce qui suit reste à lire, et la page « nonlu » s'y ouvrira.
   */
  await pool.query(
    `INSERT INTO forum_topic_reads (username, topic_id, read_at)
     SELECT $1, $2, COALESCE(
       (SELECT CASE
                 WHEN NOT EXISTS (SELECT 1 FROM forum_posts p2
                                   WHERE p2.topic_id = $2
                                     AND (p2.created_at, p2.id) > (p.created_at, p.id))
                 THEN GREATEST(p.created_at, t.last_post_at)
                 ELSE p.created_at
               END
          FROM forum_posts p JOIN forum_topics t ON t.id = p.topic_id
         WHERE p.id = $3::int AND p.topic_id = $2),
       now())
     ON CONFLICT (username, topic_id) DO UPDATE
       SET read_at = GREATEST(forum_topic_reads.read_at, EXCLUDED.read_at)`,
    [username, topicId, jusquAPostId || null]
  );
}

/**
 * « Tout marquer comme lu » : pose la marque de lecture sur TOUS les sujets.
 *
 * Le voyant forum s'allume sur le moindre sujet ayant du nouveau, et un sujet
 * jamais ouvert compte AUSSI (COALESCE(read_at, 'epoch')). Un vieux fil qu'on
 * ne veut pas lire laissait donc le voyant allumé à vie : rien, dans le forum,
 * ne permettait de dire « j'ai vu, passe à autre chose ». C'est ce que fait
 * cette marque de masse — la même écriture que forumMarkTopicRead, sur tout.
 *
 * @returns {number} le nombre de sujets marqués
 */
async function forumMarkAllRead(username) {
  if (!username) return 0;
  const { rowCount } = await pool.query(
    `INSERT INTO forum_topic_reads (username, topic_id, read_at)
     SELECT $1, t.id, now() FROM forum_topics t
     ON CONFLICT (username, topic_id) DO UPDATE SET read_at = now()`,
    [username]
  );
  return rowCount || 0;
}

async function forumGetTopic(topicId) {
  const { rows } = await pool.query('SELECT * FROM forum_topics WHERE id = $1', [topicId]);
  return rows[0] || null;
}

/*
 * LE PLANNING DES ANIMATIONS (animations.js, /api/animations) : les dates d'un
 * sujet — vides pour les retirer —, et les sujets datés d'un forum, avec le
 * texte de leur PREMIER message (le résumé du panneau en est tiré).
 */
async function forumSetTopicAnimation(topicId, d) {
  const x = d || {};
  await pool.query('UPDATE forum_topics SET anim_debut = $2, anim_heure = $3, anim_fin = $4 WHERE id = $1',
    [topicId, String(x.debut || ''), String(x.heure || ''), String(x.fin || '')]);
}
async function forumAnimations(boardName) {
  const { rows } = await pool.query(`
    SELECT t.id, t.title, t.anim_debut, t.anim_heure, t.anim_fin, t.author_username,
      (SELECT p.content FROM forum_posts p WHERE p.topic_id = t.id ORDER BY p.created_at ASC, p.id ASC LIMIT 1) AS premier
    FROM forum_topics t JOIN forum_boards b ON b.id = t.board_id
    WHERE b.name = $1 AND COALESCE(t.anim_debut, '') <> ''`, [boardName]);
  return rows;
}
async function forumBoardParNom(nom) {
  const { rows } = await pool.query('SELECT * FROM forum_boards WHERE name = $1 ORDER BY id LIMIT 1', [nom]);
  return rows[0] || null;
}

/**
 * LE PREMIER MESSAGE QU'UN JOUEUR N'A PAS LU, et son rang dans le sujet.
 *
 * `forum_topic_reads` garde une date de lecture par sujet et par joueur. Un
 * sujet jamais ouvert n'y a pas de ligne : il vaut alors « lu à l'époque
 * zéro », et son premier message non lu est le premier message tout court —
 * ce qui est exactement ce qu'on veut, puisqu'ouvrir un sujet neuf sur sa
 * DERNIÈRE page fait commencer la lecture par la fin.
 *
 * Le rang est compté dans l'ordre d'affichage (cf. forumGetPosts juste en
 * dessous, même ORDER BY) : l'appelant en déduit la page.
 */
/*
 * LA RECHERCHE DU FORUM. Un message répond quand CHACUN des mots cherchés se
 * trouve dans son texte ou dans le titre de son sujet — sans tenir compte des
 * majuscules ni des accents (« quete » trouve « Quête »). Filtres : l'auteur
 * (pseudo exact, sans casse) et le forum. Les forums réservés au staff sont
 * exclus quand `exclusBoards` les nomme. Les plus récents d'abord.
 *
 * Chaque résultat porte aussi son RANG dans le sujet : c'est ce qui donne la
 * page où il vit (rang / messages par page), pour y mener directement.
 *
 * `mots` arrivent déjà normalisés (minuscules, sans accents) côté serveur.
 */
const SQL_SANS_ACCENTS = (col) => `translate(lower(${col}), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy')`;
async function forumSearch({ mots, auteur, boardId, exclusBoards, page, perPage }) {
  const params = [];
  const conds = [];
  const p = (v) => { params.push(v); return '$' + params.length; };
  for (const m of mots || []) {
    const motif = '%' + String(m).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    const pm = p(motif);
    conds.push(`(${SQL_SANS_ACCENTS('fp.content')} LIKE ${pm} OR ${SQL_SANS_ACCENTS('ft.title')} LIKE ${pm})`);
  }
  if (auteur) conds.push(`lower(fp.author_username) = ${p(String(auteur).toLowerCase())}`);
  if (boardId) conds.push(`ft.board_id = ${p(Number(boardId))}`);
  if (exclusBoards && exclusBoards.length) conds.push(`NOT (ft.board_id = ANY(${p(exclusBoards.map(Number))}))`);
  if (!conds.length) return { resultats: [], total: 0 };
  const where = conds.join(' AND ');
  const de = `FROM forum_posts fp JOIN forum_topics ft ON ft.id = fp.topic_id JOIN forum_boards fb ON fb.id = ft.board_id WHERE ${where}`;
  const { rows: compte } = await pool.query(`SELECT COUNT(*)::int AS n ${de}`, params);
  const lim = p(perPage), off = p((Math.max(1, page) - 1) * perPage);
  const { rows } = await pool.query(
    `SELECT fp.id, fp.topic_id, fp.author_username, fp.content, fp.created_at,
            ft.title AS topic_title, ft.board_id, fb.name AS board_name,
            (SELECT COUNT(*) FROM forum_posts x WHERE x.topic_id = fp.topic_id
               AND (x.created_at < fp.created_at OR (x.created_at = fp.created_at AND x.id <= fp.id)))::int AS rang,
            (SELECT MIN(y.id) FROM forum_posts y WHERE y.topic_id = fp.topic_id) = fp.id AS premier
       ${de}
      ORDER BY fp.created_at DESC, fp.id DESC
      LIMIT ${lim} OFFSET ${off}`, params);
  return { resultats: rows, total: compte[0].n };
}

async function forumFirstUnreadPost(username, topicId) {
  if (!username) return null;
  const { rows } = await pool.query(
    `WITH marque AS (
       SELECT COALESCE(MAX(read_at), TIMESTAMP 'epoch') AS lu
         FROM forum_topic_reads WHERE username = $1 AND topic_id = $2
     ), classes AS (
       SELECT id, created_at,
              ROW_NUMBER() OVER (ORDER BY created_at ASC, id ASC) AS rang
         FROM forum_posts WHERE topic_id = $2
     )
     SELECT c.id, c.rang FROM classes c, marque m
      WHERE c.created_at > m.lu
      ORDER BY c.rang ASC LIMIT 1`,
    [username, topicId]
  );
  return rows[0] ? { id: Number(rows[0].id), rang: Number(rows[0].rang) } : null;
}

// Le rang d'un message dans SON sujet (1 = le premier), ou null s'il n'y est
// pas (ou plus). Même ordre que forumGetPosts : c'est lui qui donne la page.
async function forumPostRang(topicId, postId) {
  const { rows } = await pool.query(
    `SELECT rang FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC, id ASC) AS rang
       FROM forum_posts WHERE topic_id = $1) c WHERE id = $2`,
    [topicId, postId]
  );
  return rows[0] ? Number(rows[0].rang) : null;
}
async function forumSetTopicTitle(topicId, title) {
  await pool.query('UPDATE forum_topics SET title = $2 WHERE id = $1', [topicId, title]);
}
async function forumMoveTopic(topicId, boardId) {
  await pool.query('UPDATE forum_topics SET board_id = $2 WHERE id = $1', [topicId, boardId]);
}

async function forumGetPosts(topicId, page, perPage) {
  const offset = (page - 1) * perPage;
  // `id` en second : deux messages à la même microseconde tomberaient sinon
  // dans un ordre libre, et le rang calculé par forumFirstUnreadPost ne
  // désignerait plus la même page que celle-ci.
  const { rows } = await pool.query(
    'SELECT * FROM forum_posts WHERE topic_id = $1 ORDER BY created_at ASC, id ASC LIMIT $2 OFFSET $3',
    [topicId, perPage, offset]
  );
  const { rows: countRows } = await pool.query(
    'SELECT COUNT(*) AS total FROM forum_posts WHERE topic_id = $1', [topicId]
  );
  return { posts: rows, total: Number(countRows[0].total) };
}

async function forumCreateTopic(boardId, username, title, content, bouille, mood) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: tRows } = await client.query(
      `INSERT INTO forum_topics (board_id, author_username, title, last_post_by)
       VALUES ($1, $2, $3, $2) RETURNING *`,
      [boardId, username, title]
    );
    const topic = tRows[0];
    await client.query(
      `INSERT INTO forum_posts (topic_id, author_username, content, bouille, mood)
       VALUES ($1, $2, $3, $4, $5)`,
      [topic.id, username, content, bouille || null, mood == null ? null : mood]
    );
    await client.query('COMMIT');
    return topic;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

async function forumCreatePost(topicId, username, content, bouille, mood) {
  const { rows } = await pool.query(
    `INSERT INTO forum_posts (topic_id, author_username, content, bouille, mood)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [topicId, username, content, bouille || null, mood == null ? null : mood]
  );
  // La date du sujet est CELLE DU MESSAGE, pas un second now() quelques
  // microsecondes plus tard : c'est elle que la marque de lecture doit
  // rejoindre pour éteindre le voyant (cf. forumMarkTopicRead).
  await pool.query(
    'UPDATE forum_topics SET last_post_at = $3, last_post_by = $2 WHERE id = $1',
    [topicId, username, rows[0].created_at]
  );
  return rows[0];
}

/**
 * Corriger un message — son texte, et la BOUILLE qui l'accompagne.
 *
 * `bouille` et `mood` sont facultatifs : `null` veut dire « n'y touche pas ».
 * C'est ce qui permet à un modérateur de corriger le texte d'un autre sans
 * lui changer la tête — le serveur ne les transmet que lorsque l'auteur
 * lui-même est à la manœuvre (cf. PUT /api/forum/post/:id).
 */
async function forumUpdatePost(postId, content, bouille = null, mood = null) {
  await pool.query(
    `UPDATE forum_posts
        SET content = $2,
            bouille = COALESCE($3, bouille),
            mood    = COALESCE($4, mood),
            updated_at = now()
      WHERE id = $1`,
    [postId, content, bouille, mood]
  );
}

/**
 * Supprimer un message — et RENDRE SA PLACE AU DERNIER RÉPONDANT.
 *
 * `forum_topics.last_post_by` sert à deux choses : dire qui a parlé en dernier
 * dans la liste des sujets, et interdire à quelqu'un de poster deux fois de
 * suite (le garde-fou anti-double-post de /api/forum/topic/:id/reply). La
 * suppression, elle, n'effaçait que la ligne du message : le sujet continuait
 * de nommer l'auteur du message disparu, qui se retrouvait donc MUET sur son
 * propre sujet — il avait beau supprimer, le forum le prenait toujours pour le
 * dernier à avoir parlé.
 *
 * On recalcule donc le dernier message à partir de ceux qui RESTENT, dans la
 * même transaction que la suppression. Un sujet vidé de tout message n'existe
 * pas (le premier message se supprime avec le sujet) ; si cela arrivait
 * quand même, on remet les deux colonnes à zéro plutôt que de laisser un nom
 * de fantôme.
 */
async function forumDeletePost(postId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'DELETE FROM forum_posts WHERE id = $1 RETURNING topic_id', [postId]
    );
    const topicId = rows[0] && rows[0].topic_id;
    if (topicId) {
      await client.query(
        `UPDATE forum_topics t
            SET last_post_at = d.created_at,
                last_post_by = d.author_username
           FROM (SELECT $1::bigint AS topic_id, created_at, author_username
                   FROM forum_posts
                  WHERE topic_id = $1
                  ORDER BY created_at DESC, id DESC
                  LIMIT 1) d
          WHERE t.id = d.topic_id`,
        [topicId]
      );
      await client.query(
        `UPDATE forum_topics SET last_post_by = ''
          WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM forum_posts WHERE topic_id = $1)`,
        [topicId]
      );
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * QUI A PARLÉ EN DERNIER SUR CE SUJET — lu sur les messages, pas sur la
 * colonne du sujet.
 *
 * `forum_topics.last_post_by` est une commodité d'affichage : elle est tenue à
 * jour à l'écriture et par `forumDeletePost`. Le garde-fou anti-double-post,
 * lui, décide de qui a le droit de parler — il ne peut pas se contenter d'une
 * copie. Les sujets d'avant le correctif portent encore le nom d'auteurs dont
 * le message a été supprimé, et ces joueurs-là resteraient muets sur leur
 * propre sujet tant que personne d'autre n'y répond. On relit donc la source.
 *
 * @returns {Promise<string>} le pseudo, ou '' si le sujet n'a plus de message
 */
// Un sujet par son titre, dans une rubrique (sans tenir compte de la casse) —
// le plus récent s'il y en a plusieurs, mais jamais un sujet verrouillé si un
// autre est ouvert : c'est ce que cherche un robot qui poste tous les jours au
// même endroit (VieuxPruneau et la map de Motion Ball).
// ── La présence et les statistiques du jour ──────────────────────────────────
// Le jour est une clé 'YYYY-MM-DD' à l'heure de Paris, calculée par le serveur.
const MINUIT_PARIS = `(date_trunc('day', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris')`;

async function presenceNoter(jour, username) {
  await pool.query(
    'INSERT INTO presence_jour (jour, username) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [jour, String(username).toLowerCase()]
  );
}
// Qui s'est montré ce jour-là. Pour AUJOURD'HUI, on y ajoute les comptes dont
// la dernière connexion date d'après minuit : c'est ce qui rend le compte juste
// dès le premier jour de la table, et après un redémarrage.
async function presenceDuJour(jour, aujourdhui) {
  const { rows } = await pool.query(
    aujourdhui
      ? `SELECT username FROM presence_jour WHERE jour = $1
         UNION SELECT lower(username) FROM users WHERE last_login >= ${MINUIT_PARIS}`
      : 'SELECT username FROM presence_jour WHERE jour = $1',
    [jour]
  );
  return rows.map((r) => String(r.username).toLowerCase());
}
async function statsPicDuJour(jour) {
  const { rows } = await pool.query('SELECT pic, pic_at FROM stats_jour WHERE jour = $1', [jour]);
  return rows[0] ? { pic: rows[0].pic, picAt: rows[0].pic_at } : null;
}
async function statsPicNoter(jour, pic) {
  await pool.query(
    `INSERT INTO stats_jour (jour, pic, pic_at) VALUES ($1, $2, now())
     ON CONFLICT (jour) DO UPDATE SET pic = EXCLUDED.pic, pic_at = EXCLUDED.pic_at
     WHERE stats_jour.pic < EXCLUDED.pic`,
    [jour, pic]
  );
}
async function statsPartieNoter(jour, jeu) {
  await pool.query(
    `INSERT INTO stats_jour (jour, parties) VALUES ($1, jsonb_build_object($2::text, 1))
     ON CONFLICT (jour) DO UPDATE SET parties = stats_jour.parties
       || jsonb_build_object($2::text, COALESCE((stats_jour.parties ->> $2)::int, 0) + 1)`,
    [jour, jeu]
  );
}
/*
 * Les chiffres de l'onglet Statistiques, en une passe : les totaux du parc, et
 * une ligne par jour sur les `jours` derniers jours (connectés distincts, pic,
 * inscriptions, messages du forum et du chat, parties par jeu). `jourDebut`
 * est la clé du premier jour de la fenêtre, calculée par le serveur.
 */
async function statsAdmin(jourDebut) {
  const totaux = (await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS comptes,
      (SELECT COUNT(*)::int FROM users WHERE created_at >= ${MINUIT_PARIS}) AS inscrits_jour,
      (SELECT COUNT(*)::int FROM users WHERE created_at >= now() - interval '7 days') AS inscrits_7,
      (SELECT COUNT(*)::int FROM users WHERE created_at >= now() - interval '30 days') AS inscrits_30,
      (SELECT COUNT(*)::int FROM users WHERE last_login >= now() - interval '7 days') AS actifs_7,
      (SELECT COUNT(*)::int FROM users WHERE last_login >= now() - interval '30 days') AS actifs_30,
      (SELECT COUNT(*)::int FROM forum_posts WHERE created_at >= now() - interval '7 days') AS forum_7,
      (SELECT COUNT(*)::int FROM forum_topics WHERE created_at >= now() - interval '7 days') AS sujets_7,
      (SELECT COALESCE(SUM(price), 0)::int FROM shop_purchases WHERE created_at >= now() - interval '30 days') AS boutique_30,
      (SELECT COUNT(*)::int FROM shop_purchases WHERE created_at >= now() - interval '30 days') AS achats_30
  `)).rows[0];
  const parJour = (sql) => pool.query(sql, [jourDebut]).then((r) => r.rows);
  const jourDe = (col) => `to_char(${col} AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD')`;
  const [presence, stats, inscrits, forum, chat] = await Promise.all([
    parJour('SELECT jour, COUNT(*)::int AS n FROM presence_jour WHERE jour >= $1 GROUP BY jour'),
    parJour('SELECT jour, pic, pic_at, parties FROM stats_jour WHERE jour >= $1'),
    parJour(`SELECT ${jourDe('created_at')} AS jour, COUNT(*)::int AS n FROM users
             WHERE ${jourDe('created_at')} >= $1 GROUP BY 1`),
    parJour(`SELECT ${jourDe('created_at')} AS jour, COUNT(*)::int AS n FROM forum_posts
             WHERE ${jourDe('created_at')} >= $1 GROUP BY 1`),
    parJour(`SELECT ${jourDe("to_timestamp(at_ms / 1000.0)")} AS jour, COUNT(*)::int AS n FROM chat_history
             WHERE ${jourDe("to_timestamp(at_ms / 1000.0)")} >= $1 GROUP BY 1`),
  ]);
  return { totaux, presence, stats, inscrits, forum, chat };
}

// ── L'activité de chacun (onglet Statistiques, section Communauté) ──
// Une minute active de plus pour chacun des pseudos, et `sessions` (0 ou 1) :
// une seule requête pour tous les présents de la minute.
async function activiteMinutes(jour, lignes) {
  if (!lignes.length) return;
  await pool.query(
    `INSERT INTO activite_jour (jour, username, minutes, sessions)
       SELECT $1, u, 1, s FROM unnest($2::text[], $3::int[]) AS t(u, s)
     ON CONFLICT (jour, username) DO UPDATE
       SET minutes = activite_jour.minutes + 1, sessions = activite_jour.sessions + EXCLUDED.sessions`,
    [jour, lignes.map((l) => l.u), lignes.map((l) => l.session ? 1 : 0)]);
}
async function activiteChat(jour, username) {
  await pool.query(
    `INSERT INTO activite_jour (jour, username, chat) VALUES ($1, $2, 1)
     ON CONFLICT (jour, username) DO UPDATE SET chat = activite_jour.chat + 1`,
    [jour, String(username).toLowerCase()]);
}
// La partie du jour qui a fait le meilleur score du jour d'un classement.
async function partieRecordNoter(jour, username, rankingId, partie) {
  await pool.query(
    `INSERT INTO partie_record_jour (jour, username, ranking_id, partie) VALUES ($1, $2, $3, $4)
     ON CONFLICT (jour, username, ranking_id) DO UPDATE SET partie = EXCLUDED.partie`,
    [jour, String(username).toLowerCase(), rankingId, Math.max(1, Math.trunc(Number(partie) || 1))]);
}
// Les parties d'un jour : combien par joueur et par jeu, et laquelle a fait
// chaque meilleur score du jour.
async function partiesDuJour(jour) {
  const [a, b] = await Promise.all([
    pool.query('SELECT username, jeu, n FROM parties_joueur_jour WHERE jour = $1', [jour]),
    pool.query('SELECT username, ranking_id, partie FROM partie_record_jour WHERE jour = $1', [jour]),
  ]);
  return { parties: a.rows, records: b.rows };
}
async function partieJoueurNoter(jour, username, jeu) {
  await pool.query(
    `INSERT INTO parties_joueur_jour (jour, username, jeu, n) VALUES ($1, $2, $3, 1)
     ON CONFLICT (jour, username, jeu) DO UPDATE SET n = parties_joueur_jour.n + 1`,
    [jour, String(username).toLowerCase(), jeu]);
}
/*
 * LES DONNÉES BRUTES DE LA SECTION COMMUNAUTÉ, depuis `jourDebut` (inclus) :
 * le calcul est fait à part (statsCommunaute.js), sur ces lignes, pour qu'il
 * se teste sans base. Rien que des pseudos en minuscules et des jours de Paris.
 *
 *   presence   (jour, u)            les jours où chacun s'est montré
 *   premierJour                     le premier jour relevé de presence_jour
 *   inscrits   (u, jour)            tous les comptes et leur jour d'inscription
 *   forum      (jour, u)            qui a écrit sur le forum, quel jour
 *   activite   (jour, u, minutes, sessions, chat)
 *   premiereActivite                le premier jour relevé de activite_jour
 *   parties    (jour, u, jeu|rk)    qui a joué : relevé par joueur, et, pour les
 *                                  jours d'avant, l'archive du Challenge et les
 *                                  records améliorés (rk, à traduire en jeu)
 *   actives    (u)                  les inscrits de la période qui ont fait
 *                                  quelque chose : une partie, un message
 */
async function statsCommunaute(jourDebut, jourFenetre) {
  const jourDe = (col) => `to_char(${col} AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD')`;
  const q = (sql, p) => pool.query(sql, p).then((r) => r.rows);
  const [presence, premier, inscrits, forum, activite, premiereAct, partiesJ, archive, records, actives] = await Promise.all([
    q('SELECT jour, username AS u FROM presence_jour WHERE jour >= $1', [jourDebut]),
    q('SELECT min(jour) AS j FROM presence_jour'),
    q(`SELECT lower(username) AS u, ${jourDe('created_at')} AS jour FROM users WHERE created_at IS NOT NULL`),
    q(`SELECT DISTINCT ${jourDe('created_at')} AS jour, lower(author_username) AS u FROM forum_posts
        WHERE ${jourDe('created_at')} >= $1`, [jourDebut]),
    q('SELECT jour, username AS u, minutes, sessions, chat FROM activite_jour WHERE jour >= $1', [jourDebut]),
    q('SELECT min(jour) AS j FROM activite_jour'),
    q('SELECT jour, username AS u, jeu FROM parties_joueur_jour WHERE jour >= $1', [jourDebut]),
    q('SELECT DISTINCT day_key AS jour, lower(username) AS u, ranking_id AS rk FROM challenge_score_archive WHERE day_key >= $1', [jourDebut]),
    q(`SELECT DISTINCT ${jourDe('s.updated_at')} AS jour, lower(u.username) AS u, s.ranking_id AS rk
         FROM scores s JOIN users u ON u.id = s.user_id WHERE ${jourDe('s.updated_at')} >= $1`, [jourDebut]),
    // L'ACTIVATION : une trace de jeu ou de parole, de quelque source que ce soit.
    q(`SELECT lower(u.username) AS u FROM users u
        WHERE ${jourDe('u.created_at')} >= $1 AND (
          EXISTS (SELECT 1 FROM scores s WHERE s.user_id = u.id)
          OR EXISTS (SELECT 1 FROM challenge_score_archive a WHERE lower(a.username) = lower(u.username))
          OR EXISTS (SELECT 1 FROM parties_joueur_jour p WHERE p.username = lower(u.username))
          OR EXISTS (SELECT 1 FROM forum_posts f WHERE lower(f.author_username) = lower(u.username))
          OR EXISTS (SELECT 1 FROM activite_jour c WHERE c.username = lower(u.username) AND c.chat > 0))`, [jourFenetre]),
  ]);
  return {
    presence, premierJour: (premier[0] && premier[0].j) || null,
    inscrits, forum, activite, premiereActivite: (premiereAct[0] && premiereAct[0].j) || null,
    parties: partiesJ.concat(archive, records), actives: actives.map((r) => r.u),
  };
}

/*
 * LE PALMARÈS — les chiffres « sympas » qu'on partage avec la communauté.
 *
 * `depuis` (Date ou null) borne ce qui est daté (totoches, achats, dons,
 * médailles, forum, parrainages, parties) ; le reste est « de tout temps »
 * (niveaux, fortunes, doyens, fruti-signes, anniversaires). `pnj` : les
 * pseudos (minuscules) à écarter partout. Chaque liste est déjà triée ; le
 * serveur met les pseudos à leur casse d'affichage.
 */
/*
 * LES MÉDAILLÉS D'UN MOIS : le compte des médailles du Challenge gagnées sur
 * les journées du mois `mois` (« AAAA-MM », jour de Paris — awarded_day est la
 * journée JOUÉE, pas celle de la remise). Rangés comme un tableau olympique :
 * l'or d'abord, puis l'argent, puis le bronze.
 */
async function medaillesDuMois(mois) {
  const r = await pool.query(
    `SELECT lower(username) AS u,
            COUNT(*) FILTER (WHERE medal = 'or')::int AS ors,
            COUNT(*) FILTER (WHERE medal = 'argent')::int AS argents,
            COUNT(*) FILTER (WHERE medal = 'bronze')::int AS bronzes
       FROM challenge_medals WHERE awarded_day LIKE $1
      GROUP BY 1 ORDER BY ors DESC, argents DESC, bronzes DESC, u`,
    [String(mois) + '-%']);
  return r.rows;
}

// Le premier mois (« AAAA-MM ») où une médaille a été remise — hors la journée
// synthétique des records importés (2000-01-01). null s'il n'y en a aucune.
async function premierMoisMedailles() {
  const r = await pool.query("SELECT MIN(awarded_day) AS j FROM challenge_medals WHERE awarded_day > '2015-01-01'");
  return r.rows[0] && r.rows[0].j ? String(r.rows[0].j).slice(0, 7) : null;
}

async function palmares(depuis, jourDebut, pnj, caches) {
  const d = depuis || null;
  const P = [d, pnj];
  const date = (col) => `($1::timestamptz IS NULL OR ${col} >= $1)`;
  const q = (sql, params) => pool.query(sql, params || P).then((r) => r.rows);
  const [
    totoches, accessoires, depensiers, genereux, gates, medailles, bavards, cites,
    sujets, parrains, niveaux, fortunes, doyens, signes, anniversaires, jeux,
  ] = await Promise.all([
    q(`SELECT lower(target_username) AS u, COUNT(*)::int AS n FROM moderation_logs
        WHERE action = 'totoche' AND ${date('created_at')} AND lower(target_username) <> ALL($2)
        GROUP BY 1 ORDER BY n DESC, u LIMIT 8`),
    // Les accessoires, et eux seuls : les pass et les packs, rachetés sans
    // cesse, prenaient toutes les places.
    q(`SELECT pack_name AS nom, max(category) AS categorie, COUNT(*)::int AS n FROM shop_purchases
        WHERE pack_name <> '' AND lower(category) LIKE 'accessoire%' AND ${date('created_at')} AND lower(username) <> ALL($2)
        GROUP BY pack_name ORDER BY n DESC, nom LIMIT 8`),
    q(`SELECT lower(username) AS u, SUM(price)::int AS n, COUNT(*)::int AS achats FROM shop_purchases
        WHERE ${date('created_at')} AND lower(username) <> ALL($2)
        GROUP BY 1 ORDER BY n DESC, u LIMIT 8`),
    // Les dons de SA poche (/donne), pas l'enveloppe d'animation.
    q(`SELECT lower(giver) AS u, SUM(amount)::int AS n, COUNT(*)::int AS dons FROM kikooz_gifts
        WHERE source = 'personnel' AND ${date('created_at')} AND lower(giver) <> ALL($2)
        GROUP BY 1 ORDER BY n DESC, u LIMIT 8`),
    q(`SELECT lower(recipient) AS u, SUM(amount)::int AS n, COUNT(*)::int AS dons FROM kikooz_gifts
        WHERE ${date('created_at')} AND lower(recipient) <> ALL($2)
        GROUP BY 1 ORDER BY n DESC, u LIMIT 8`),
    q(`SELECT lower(username) AS u,
              COUNT(*) FILTER (WHERE medal = 'or')::int AS ors,
              COUNT(*) FILTER (WHERE medal = 'argent')::int AS argents,
              COUNT(*) FILTER (WHERE medal = 'bronze')::int AS bronzes,
              COUNT(*)::int AS n
         FROM challenge_medals WHERE ${date('created_at')} AND lower(username) <> ALL($2)
        GROUP BY 1 ORDER BY ors DESC, argents DESC, bronzes DESC, u LIMIT 8`),
    q(`SELECT lower(author_username) AS u, COUNT(*)::int AS n FROM forum_posts
        WHERE ${date('created_at')} AND lower(author_username) <> ALL($2)
        GROUP BY 1 ORDER BY n DESC, u LIMIT 8`),
    // Les plus cités : le nom porté par [quote=…] / [citation=…].
    q(`SELECT lower(trim(m[1])) AS u, COUNT(*)::int AS n
         FROM forum_posts, regexp_matches(content, '\\[(?:quote|citation)=([^\\]]+)\\]', 'gi') AS m
        WHERE ${date('created_at')} AND lower(trim(m[1])) <> ALL($2)
        GROUP BY 1 ORDER BY n DESC, u LIMIT 8`),
    // Les sujets les plus animés — hors forums réservés, et hors sujets de PNJ (la map du jour, les
    // bienvenues de Natacha) qui gagneraient à tous les coups.
    q(`SELECT t.id, t.title AS titre, COUNT(p.id)::int AS n FROM forum_topics t
         JOIN forum_posts p ON p.topic_id = t.id
        WHERE ${date('p.created_at')} AND lower(t.author_username) <> ALL($2)
          AND NOT EXISTS (SELECT 1 FROM forum_boards b JOIN forum_categories c ON c.id = b.category_id
                           WHERE b.id = t.board_id AND (b.name = ANY($4::text[])
                            OR (c.name = ANY($3::text[]) AND b.name <> ALL($5::text[]))))
        GROUP BY t.id, t.title ORDER BY n DESC, t.id LIMIT 5`, [d, pnj, ...parametresCaches(caches)]),
    q(`SELECT lower(referred_by) AS u, COUNT(*)::int AS n FROM users
        WHERE referred_by IS NOT NULL AND referral_state = 'rewarded' AND ${date('created_at')}
          AND lower(referred_by) <> ALL($2)
        GROUP BY 1 ORDER BY n DESC, u LIMIT 8`),
    q(`SELECT lower(username) AS u, xp FROM users WHERE lower(username) <> ALL($1)
        ORDER BY xp DESC, created_at LIMIT 8`, [pnj]),
    q(`SELECT lower(username) AS u, kikooz AS n FROM users WHERE lower(username) <> ALL($1)
        ORDER BY kikooz DESC, created_at LIMIT 8`, [pnj]),
    q(`SELECT lower(username) AS u, created_at FROM users WHERE lower(username) <> ALL($1)
        ORDER BY created_at ASC LIMIT 5`, [pnj]),
    q(`SELECT fruti_sign AS signe, COUNT(*)::int AS n FROM users
        WHERE fruti_sign >= 0 AND lower(username) <> ALL($1) GROUP BY 1 ORDER BY n DESC`, [pnj]),
    // Le 15 mai 1990 est la date par défaut : ceux qui ne l'ont jamais réglée.
    q(`SELECT extract(month FROM birthday)::int AS mois, COUNT(*)::int AS n FROM users
        WHERE birthday IS NOT NULL AND birthday <> DATE '1990-05-15' AND lower(username) <> ALL($1)
        GROUP BY 1 ORDER BY n DESC, mois`, [pnj]),
    q(`SELECT e.key AS jeu, SUM(e.value::int)::int AS n FROM stats_jour, jsonb_each_text(parties) AS e
        WHERE jour >= $1 GROUP BY 1 ORDER BY n DESC`, [jourDebut]),
  ]);
  return {
    totoches, accessoires, depensiers, genereux, gates, medailles, bavards, cites,
    sujets, parrains, niveaux, fortunes, doyens, signes, anniversaires, jeux,
  };
}

// Les pseudos à leur casse d'affichage, lus en base : la mémoire du serveur
// ne garde que les comptes récemment actifs. Rend Map(minuscules → affiché),
// sans entrée pour un compte qui n'existe plus.
async function nomsAffiches(pseudos) {
  const liste = [...new Set((pseudos || []).map((u) => String(u || '').toLowerCase()).filter(Boolean))];
  if (!liste.length) return new Map();
  const { rows } = await pool.query(
    `SELECT lower(username) AS u, COALESCE(NULLIF(display_name, ''), username) AS d
       FROM users WHERE lower(username) = ANY($1)`,
    [liste]
  );
  return new Map(rows.map((r) => [r.u, r.d]));
}

// Le nombre de Frutiz inscrits — c'est le rang qu'annonce Natacha quand il
// est rond.
async function countUsers() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  return rows[0].n;
}

async function forumTrouverSujet(boardId, title) {
  const { rows } = await pool.query(
    `SELECT * FROM forum_topics
      WHERE board_id = $1 AND lower(title) = lower($2)
      ORDER BY is_locked ASC, created_at DESC LIMIT 1`,
    [boardId, title]
  );
  return rows[0] || null;
}

// Le dernier message d'UN auteur dans un sujet (null s'il n'y a rien écrit).
async function forumDernierMessageDe(topicId, username) {
  const { rows } = await pool.query(
    `SELECT * FROM forum_posts
      WHERE topic_id = $1 AND lower(author_username) = lower($2)
      ORDER BY created_at DESC, id DESC LIMIT 1`,
    [topicId, username]
  );
  return rows[0] || null;
}

// L'auteur du dernier message d'un sujet, et sa date (null : sujet vide).
async function forumLastPost(topicId) {
  const { rows } = await pool.query(
    `SELECT author_username, created_at FROM forum_posts
      WHERE topic_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
    [topicId]
  );
  return rows[0] ? { auteur: String(rows[0].author_username || ''), le: rows[0].created_at } : null;
}

async function forumIncrementViews(topicId) {
  await pool.query('UPDATE forum_topics SET view_count = view_count + 1 WHERE id = $1', [topicId]);
}

async function forumGetBoard(boardId) {
  const { rows } = await pool.query(`SELECT b.*, c.name AS category_name FROM forum_boards b
       LEFT JOIN forum_categories c ON c.id = b.category_id WHERE b.id = $1`, [boardId]);
  return rows[0] || null;
}

async function forumCreateBoard(categoryId, name, description, sortOrder) {
  const { rows } = await pool.query(
    `INSERT INTO forum_boards (category_id, name, description, sort_order)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [categoryId, name, description || '', sortOrder || 0]
  );
  return rows[0];
}

// Used by the startup layout-enforcement migration to move a board into its
// canonical category and slot it at the right sort_order without losing the
// topics that already live in it.
async function forumUpdateBoard(boardId, fields) {
  const sets = [];
  const params = [];
  if (fields.category_id !== undefined) {
    params.push(fields.category_id);
    sets.push(`category_id = $${params.length}`);
  }
  if (fields.sort_order !== undefined) {
    params.push(fields.sort_order);
    sets.push(`sort_order = $${params.length}`);
  }
  if (fields.description !== undefined) {
    params.push(fields.description);
    sets.push(`description = $${params.length}`);
  }
  if (sets.length === 0) return;
  params.push(boardId);
  await pool.query(
    `UPDATE forum_boards SET ${sets.join(', ')} WHERE id = $${params.length}`,
    params,
  );
}

// Reassign every topic of `fromBoardId` to `toBoardId`. The migration uses
// this when collapsing duplicate boards so no topic gets orphaned.
async function forumMoveTopicsBetweenBoards(fromBoardId, toBoardId) {
  await pool.query(
    'UPDATE forum_topics SET board_id = $1 WHERE board_id = $2',
    [toBoardId, fromBoardId],
  );
}

async function forumDeleteBoard(boardId) {
  await pool.query('DELETE FROM forum_boards WHERE id = $1', [boardId]);
}

async function forumCreateCategory(name, sortOrder) {
  const { rows } = await pool.query(
    'INSERT INTO forum_categories (name, sort_order) VALUES ($1, $2) RETURNING *',
    [name, sortOrder || 0]
  );
  return rows[0];
}

async function forumToggleSticky(topicId) {
  await pool.query('UPDATE forum_topics SET is_sticky = NOT is_sticky WHERE id = $1', [topicId]);
}

async function forumToggleLocked(topicId) {
  await pool.query('UPDATE forum_topics SET is_locked = NOT is_locked WHERE id = $1', [topicId]);
}

// Absolute setter, used when locking automatically (e.g. at the 500-post
// cap) rather than via the moderator's toggle.
async function forumSetLocked(topicId, locked) {
  await pool.query('UPDATE forum_topics SET is_locked = $2 WHERE id = $1', [topicId, !!locked]);
}

async function forumCountPosts(topicId) {
  const { rows } = await pool.query(
    'SELECT COUNT(*)::int AS total FROM forum_posts WHERE topic_id = $1', [topicId]
  );
  return rows[0] ? Number(rows[0].total) : 0;
}

async function forumDeleteTopic(topicId) {
  await pool.query('DELETE FROM forum_posts WHERE topic_id = $1', [topicId]);
  await pool.query('DELETE FROM forum_topics WHERE id = $1', [topicId]);
}

// ── Forum polls (sondages) ──

// Create a poll attached to `topicId`. `options` is an array of label strings
// (already trimmed/validated by the caller). Poll + options are written in a
// single transaction so a topic never ends up with a half-built poll.
async function forumCreatePoll(topicId, question, options) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'INSERT INTO forum_polls (topic_id, question) VALUES ($1, $2) RETURNING id',
      [topicId, question]
    );
    const pollId = rows[0].id;
    for (let i = 0; i < options.length; i++) {
      await client.query(
        'INSERT INTO forum_poll_options (poll_id, label, sort_order) VALUES ($1, $2, $3)',
        [pollId, options[i], i]
      );
    }
    await client.query('COMMIT');
    return pollId;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// Fetch the poll for a topic (or null). When `username` is given, the result
// includes `myOptionId` = the option that user voted for (or null). Each
// option carries its current vote count; `totalVotes` is the sum.
async function forumGetPollByTopic(topicId, username = null) {
  const { rows: pollRows } = await pool.query(
    'SELECT id, question, is_closed, created_at FROM forum_polls WHERE topic_id = $1',
    [topicId]
  );
  if (!pollRows.length) return null;
  const poll = pollRows[0];
  const { rows: optRows } = await pool.query(
    `SELECT o.id, o.label,
            (SELECT COUNT(*)::int FROM forum_poll_votes v WHERE v.option_id = o.id) AS votes
       FROM forum_poll_options o
      WHERE o.poll_id = $1
      ORDER BY o.sort_order, o.id`,
    [poll.id]
  );
  let myOptionId = null;
  if (username) {
    const { rows: myRows } = await pool.query(
      'SELECT option_id FROM forum_poll_votes WHERE poll_id = $1 AND voter_username = $2',
      [poll.id, username]
    );
    if (myRows.length) myOptionId = myRows[0].option_id;
  }
  const options = optRows.map((o) => ({ id: o.id, label: o.label, votes: Number(o.votes) }));
  const totalVotes = options.reduce((s, o) => s + o.votes, 0);
  return {
    id: poll.id,
    question: poll.question,
    isClosed: poll.is_closed,
    options,
    totalVotes,
    myOptionId,
  };
}

async function forumGetPoll(pollId) {
  const { rows } = await pool.query(
    'SELECT id, topic_id, question, is_closed FROM forum_polls WHERE id = $1',
    [pollId]
  );
  return rows[0] || null;
}

// Record a single vote. Validates that `optionId` belongs to `pollId`. Returns
// { ok, reason }. The (poll_id, voter_username) primary key + ON CONFLICT
// DO NOTHING means a user who already voted keeps their first choice (no
// changing votes), without raising an error.
async function forumVotePoll(pollId, optionId, username) {
  const { rows: optRows } = await pool.query(
    'SELECT 1 FROM forum_poll_options WHERE id = $1 AND poll_id = $2',
    [optionId, pollId]
  );
  if (!optRows.length) return { ok: false, reason: 'bad_option' };
  const r = await pool.query(
    `INSERT INTO forum_poll_votes (poll_id, option_id, voter_username)
     VALUES ($1, $2, $3)
     ON CONFLICT (poll_id, voter_username) DO NOTHING`,
    [pollId, optionId, username]
  );
  return { ok: true, counted: r.rowCount > 0 };
}

/*
 * LES RÉACTIONS d'un lot de messages → { postId: [{ code, joueurs: [pseudo…] }] }.
 * Les plus nombreuses d'abord ; à égalité, la première posée. Dans chacune, les
 * joueurs sont dans l'ordre où ils ont réagi.
 */
async function forumGetReactions(postIds) {
  if (!postIds.length) return {};
  const { rows } = await pool.query(
    `SELECT post_id, code, array_agg(username ORDER BY created_at, username) AS joueurs
       FROM forum_reactions WHERE post_id = ANY($1::int[])
      GROUP BY post_id, code
      ORDER BY post_id, COUNT(*) DESC, MIN(created_at), code`,
    [postIds]
  );
  const map = {};
  for (const r of rows) (map[r.post_id] = map[r.post_id] || []).push({ code: r.code, joueurs: r.joueurs });
  return map;
}

// Pose la réaction d'un joueur (elle REMPLACE la sienne), ou la retire si
// `code` est vide.
async function forumSetReaction(postId, username, code) {
  if (!code) {
    await pool.query('DELETE FROM forum_reactions WHERE post_id = $1 AND username = $2', [postId, username]);
    return;
  }
  await pool.query(
    `INSERT INTO forum_reactions (post_id, username, code) VALUES ($1, $2, $3)
     ON CONFLICT (post_id, username) DO UPDATE SET code = EXCLUDED.code, created_at = now()
     WHERE forum_reactions.code <> EXCLUDED.code`,
    [postId, username, code]
  );
}

async function forumSetPollClosed(pollId, closed) {
  await pool.query('UPDATE forum_polls SET is_closed = $2 WHERE id = $1', [pollId, !!closed]);
}

// ── Mail ──

async function saveMail(userId, mail) {
  await pool.query(
    `INSERT INTO user_mails (uid, user_id, from_user, from_addr, to_users, to_addrs,
                             subject, body, folder, is_read, date_str)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (uid) DO UPDATE SET
       folder = EXCLUDED.folder,
       is_read = EXCLUDED.is_read,
       subject = EXCLUDED.subject,
       body = EXCLUDED.body,
       to_users = EXCLUDED.to_users,
       to_addrs = EXCLUDED.to_addrs`,
    [
      mail.uid, userId,
      mail.from || '', mail.fromAddr || '',
      Array.isArray(mail.to) ? mail.to.join(',') : (mail.to || ''),
      Array.isArray(mail.toAddrs) ? mail.toAddrs.join(',') : (mail.toAddrs || ''),
      mail.subject || '', mail.body || '',
      mail.folder || 'inbox',
      !!mail.read,
      mail.date || '',
    ]
  );
}

async function getMailsForUser(userId) {
  const { rows } = await pool.query(
    `SELECT uid, from_user, from_addr, to_users, to_addrs, subject, body,
            folder, is_read, date_str
     FROM user_mails WHERE user_id = $1 ORDER BY date_str ASC`,
    [userId]
  );
  return rows.map((r) => ({
    uid: r.uid,
    from: r.from_user,
    fromAddr: r.from_addr,
    to: r.to_users ? r.to_users.split(',').filter(Boolean) : [],
    toAddrs: r.to_addrs ? r.to_addrs.split(',').filter(Boolean) : [],
    subject: r.subject || '',
    body: r.body || '',
    folder: r.folder || 'inbox',
    read: !!r.is_read,
    date: r.date_str || '',
  }));
}

async function updateMailFolder(uid, folder) {
  await pool.query('UPDATE user_mails SET folder = $2 WHERE uid = $1', [uid, folder]);
}

async function updateMailRead(uid, isRead) {
  await pool.query('UPDATE user_mails SET is_read = $2 WHERE uid = $1', [uid, !!isRead]);
}

async function deleteMails(uids) {
  if (!Array.isArray(uids) || uids.length === 0) return;
  await pool.query('DELETE FROM user_mails WHERE uid = ANY($1::text[])', [uids]);
}

async function forumGetPostCounts(usernames) {
  if (!usernames.length) return {};
  const { rows } = await pool.query(
    `SELECT author_username, COUNT(*)::int AS cnt FROM forum_posts WHERE author_username = ANY($1) GROUP BY author_username`,
    [usernames]
  );
  const map = {};
  for (const r of rows) map[r.author_username] = r.cnt;
  return map;
}

// Signatures de forum (BBCode) pour un lot d'auteurs → { username: signature }.
// Vide / absente → non incluse (le post n'affiche alors pas de signature).
async function forumGetSignatures(usernames) {
  if (!usernames.length) return {};
  const { rows } = await pool.query(
    `SELECT username, forum_signature FROM users WHERE username = ANY($1)`,
    [usernames]
  );
  const map = {};
  for (const r of rows) if (r.forum_signature) map[r.username] = r.forum_signature;
  return map;
}

// Les pictos que possèdent ces auteurs, PARMI ceux qu'on cherche : le forum
// n'affiche l'image d'un [picto=…] que si son auteur l'a débloqué.
async function forumPictosPossedes(usernames, pictos) {
  if (!usernames.length || !pictos.length) return {};
  const { rows } = await pool.query(
    `SELECT u.username, g.item_name FROM user_game_items g JOIN users u ON u.id = g.user_id
      WHERE u.username = ANY($1) AND g.item_name = ANY($2)`,
    [usernames, pictos]
  );
  const map = {};
  for (const r of rows) (map[r.username] || (map[r.username] = [])).push(r.item_name);
  return map;
}

// ── Historique des salons (fenêtre des logs staff, 24 heures) ──
async function insertChatHistory(channel, atMs, xml) {
  await pool.query(
    'INSERT INTO chat_history (channel, at_ms, xml) VALUES ($1, $2, $3)',
    [channel, atMs, xml]
  );
}
async function loadChatHistory(sinceMs) {
  const { rows } = await pool.query(
    'SELECT channel, at_ms, xml FROM chat_history WHERE at_ms >= $1 ORDER BY at_ms ASC',
    [sinceMs]
  );
  return rows;
}
async function pruneChatHistory(beforeMs) {
  const r = await pool.query('DELETE FROM chat_history WHERE at_ms < $1', [beforeMs]);
  return r.rowCount;
}

// ── Channels ──

async function loadChannels() {
  const { rows } = await pool.query('SELECT name, label, topic, bg_jour, bg_nuit, bg_opacite FROM channels');
  const result = {};
  for (const r of rows) {
    result[r.name] = { label: r.label || '', topic: r.topic || '', bgJour: r.bg_jour || '', bgNuit: r.bg_nuit || '', bgOpacite: r.bg_opacite == null ? 65 : Number(r.bg_opacite) };
  }
  return result;
}

// Le fond d'écran d'un salon (/bg) : ne touche ni au nom ni au sujet.
async function updateChannelBg(name, jour, nuit, opacite = 65) {
  await pool.query(
    `INSERT INTO channels (name, bg_jour, bg_nuit, bg_opacite, updated_at) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (name) DO UPDATE SET bg_jour = $2, bg_nuit = $3, bg_opacite = $4, updated_at = now()`,
    [name, jour || '', nuit || '', opacite]
  );
}

async function upsertChannel(name, label, topic) {
  await pool.query(
    `INSERT INTO channels (name, label, topic, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (name) DO UPDATE SET label = $2, topic = $3, updated_at = now()`,
    [name, label || '', topic || '']
  );
}

async function updateChannelTopic(name, topic) {
  await pool.query(
    `INSERT INTO channels (name, topic, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (name) DO UPDATE SET topic = $2, updated_at = now()`,
    [name, topic || '']
  );
}

// Gaspard help topics CRUD
async function listGaspardHelpTopics() {
  const r = await pool.query(
    `SELECT id, title, body, parent_id, sort_order, keywords, is_index,
            title_en, body_en, keywords_en, created_at, updated_at
     FROM gaspard_help_topics
     ORDER BY COALESCE(parent_id, 0), sort_order, id`
  );
  return r.rows;
}
async function getGaspardHelpTopic(id) {
  const r = await pool.query(
    `SELECT id, title, body, parent_id, sort_order, keywords, is_index, title_en, body_en, keywords_en
     FROM gaspard_help_topics WHERE id = $1`,
    [id]
  );
  return r.rows[0] || null;
}
async function getGaspardIndexTopic() {
  const r = await pool.query(
    `SELECT id, title, body, parent_id, sort_order, keywords, is_index, title_en, body_en, keywords_en
     FROM gaspard_help_topics WHERE is_index = TRUE LIMIT 1`,
  );
  return r.rows[0] || null;
}
async function createGaspardHelpTopic({ title, body, parent_id, sort_order, keywords, is_index, title_en, body_en, keywords_en }) {
  // Marking a new topic as the index automatically clears the flag on every
  // other row so the unique partial index never trips.
  if (is_index) {
    await pool.query('UPDATE gaspard_help_topics SET is_index = FALSE WHERE is_index');
  }
  const r = await pool.query(
    `INSERT INTO gaspard_help_topics (title, body, parent_id, sort_order, keywords, is_index, title_en, body_en, keywords_en)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, title, body, parent_id, sort_order, keywords, is_index, title_en, body_en, keywords_en`,
    [title, body || '', parent_id || null, sort_order || 0, keywords || '', !!is_index,
     title_en || '', body_en || '', keywords_en || '']
  );
  return r.rows[0];
}
async function updateGaspardHelpTopic(id, { title, body, parent_id, sort_order, keywords, is_index, title_en, body_en, keywords_en }) {
  if (is_index === true) {
    await pool.query(
      'UPDATE gaspard_help_topics SET is_index = FALSE WHERE is_index AND id <> $1',
      [id],
    );
  }
  const r = await pool.query(
    `UPDATE gaspard_help_topics
     SET title = COALESCE($2, title),
         body = COALESCE($3, body),
         parent_id = $4,
         sort_order = COALESCE($5, sort_order),
         keywords = COALESCE($6, keywords),
         is_index = COALESCE($7, is_index),
         title_en = COALESCE($8, title_en),
         body_en = COALESCE($9, body_en),
         keywords_en = COALESCE($10, keywords_en),
         updated_at = now()
     WHERE id = $1
     RETURNING id, title, body, parent_id, sort_order, keywords, is_index, title_en, body_en, keywords_en`,
    [id, title, body, parent_id === undefined ? null : parent_id,
     sort_order, keywords, is_index === undefined ? null : !!is_index,
     title_en == null ? null : title_en, body_en == null ? null : body_en, keywords_en == null ? null : keywords_en]
  );
  return r.rows[0] || null;
}
async function deleteGaspardHelpTopic(id) {
  const r = await pool.query(`DELETE FROM gaspard_help_topics WHERE id = $1`, [id]);
  return r.rowCount > 0;
}

// ── Tournois ───────────────────────────────────────────────────────────────
async function createTournament(t) {
  const { rows } = await pool.query(
    `INSERT INTO tournaments (name, game, ranking_id, bracket_size, round_hours, status,
                              format, win_by, poule_size, qualif_par_poule)
     VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9) RETURNING *`,
    [t.name, t.game, t.ranking_id, t.bracket_size ?? 8, t.round_hours ?? 72,
     t.format || 'score', t.win_by ?? 2, t.poule_size ?? 3, t.qualif_par_poule ?? 2]
  );
  return rows[0];
}
async function listTournaments() {
  const { rows } = await pool.query(
    `SELECT t.*, (SELECT COUNT(*) FROM tournament_players p WHERE p.tournament_id = t.id) AS players
       FROM tournaments t ORDER BY t.created_at DESC`);
  return rows;
}
async function getTournament(id) {
  const { rows } = await pool.query(`SELECT * FROM tournaments WHERE id = $1`, [id]);
  return rows[0] || null;
}
async function updateTournament(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  sets.push('updated_at = now()');
  await pool.query(`UPDATE tournaments SET ${sets.join(', ')} WHERE id = $1`, [id, ...keys.map((k) => fields[k])]);
}
async function deleteTournament(id) {
  await pool.query(`DELETE FROM tournament_round_scores WHERE tournament_id = $1`, [id]);
  await pool.query(`DELETE FROM tournament_matches WHERE tournament_id = $1`, [id]);
  await pool.query(`DELETE FROM tournament_players WHERE tournament_id = $1`, [id]);
  await pool.query(`DELETE FROM tournaments WHERE id = $1`, [id]);
}
async function getTournamentPlayers(id) {
  const { rows } = await pool.query(
    `SELECT * FROM tournament_players WHERE tournament_id = $1 ORDER BY seed ASC, qualif_score DESC`, [id]);
  return rows;
}
async function setTournamentPlayers(id, players) {
  await pool.query(`DELETE FROM tournament_players WHERE tournament_id = $1`, [id]);
  for (const p of players) {
    await pool.query(
      `INSERT INTO tournament_players (tournament_id, username, seed, qualif_score, status, poule)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, p.username, p.seed || 0, p.qualif_score || 0, p.status || 'qualified', p.poule || null]);
  }
}
async function getTournamentMatches(id) {
  const { rows } = await pool.query(
    `SELECT * FROM tournament_matches WHERE tournament_id = $1 ORDER BY round ASC, slot ASC`, [id]);
  return rows;
}
async function getTournamentMatch(matchId) {
  const { rows } = await pool.query(`SELECT * FROM tournament_matches WHERE id = $1`, [matchId]);
  return rows[0] || null;
}
// Remplace tout le bracket d'un tournoi (régénération depuis les seeds).
async function setTournamentMatches(tid, matches) {
  await pool.query(`DELETE FROM tournament_matches WHERE tournament_id = $1`, [tid]);
  for (const m of matches) {
    await pool.query(
      `INSERT INTO tournament_matches (tournament_id, round, slot, player1, player2, score1, score2, winner, status, poule)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [tid, m.round, m.slot, m.player1 || null, m.player2 || null,
       m.score1 == null ? null : m.score1, m.score2 == null ? null : m.score2,
       m.winner || null, m.status || 'pending', m.poule || null]);
  }
}
// AJOUTE des affiches sans toucher aux précédentes. Le format duel avance tour
// par tour (poules, puis quarts, demies, finale) : on empile, alors qu'un
// tournoi au score régénère tout son bracket d'un coup (setTournamentMatches).
async function addTournamentMatches(tid, matches) {
  for (const m of matches) {
    await pool.query(
      `INSERT INTO tournament_matches (tournament_id, round, slot, player1, player2, score1, score2, winner, status, poule)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [tid, m.round, m.slot, m.player1 || null, m.player2 || null,
       m.score1 == null ? 0 : m.score1, m.score2 == null ? 0 : m.score2,
       m.winner || null, m.status || 'pending', m.poule || null]);
  }
}
async function deleteTournamentRound(tid, round) {
  await pool.query(`DELETE FROM tournament_matches WHERE tournament_id = $1 AND round = $2`, [tid, round]);
}
async function updateTournamentMatch(matchId, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  await pool.query(`UPDATE tournament_matches SET ${sets.join(', ')} WHERE id = $1`, [matchId, ...keys.map((k) => fields[k])]);
}
// Écrasement direct : le serveur a déjà décidé que ce score est le meilleur du tour.
async function upsertRoundScore(tid, round, username, score, data) {
  await pool.query(
    `INSERT INTO tournament_round_scores (tournament_id, round, username, score, data, updated_at)
     VALUES ($1,$2,$3,$4,$5, now())
     ON CONFLICT (tournament_id, round, username)
     DO UPDATE SET score = EXCLUDED.score, data = EXCLUDED.data, updated_at = now()`,
    [tid, round, username, score, data || '']);
}
// Les scores d'un tour pris AVANT un instant (sa fenêtre a été reportée).
async function oublierRoundScoresAvant(tid, round, avant) {
  const r = await pool.query(`DELETE FROM tournament_round_scores WHERE tournament_id = $1 AND round = $2 AND updated_at < $3`,
    [tid, round, new Date(avant)]);
  return r.rowCount;
}
async function getRoundScores(tid, round) {
  // `updated_at` : à score égal, c'est le PREMIER arrivé qui reste devant
  // (scoreComparator, server.js) — la ligne doit donc porter sa date.
  const { rows } = await pool.query(
    `SELECT username, score, data, updated_at FROM tournament_round_scores WHERE tournament_id = $1 AND round = $2`, [tid, round]);
  return rows;
}
// ── Les paris des tournois (tournament_paris) ──
async function parisDuTournoi(tid, statut) {
  const { rows } = statut
    ? await pool.query(`SELECT * FROM tournament_paris WHERE tournament_id = $1 AND statut = $2 ORDER BY id`, [tid, statut])
    : await pool.query(`SELECT * FROM tournament_paris WHERE tournament_id = $1 ORDER BY id`, [tid]);
  return rows;
}
// Les tournois qui ont encore des paris ouverts (un tournoi supprimé compris :
// ses paris doivent être remboursés).
async function tournoisAvecParisOuverts() {
  const { rows } = await pool.query(`SELECT DISTINCT tournament_id FROM tournament_paris WHERE statut = 'ouvert'`);
  return rows.map((r) => r.tournament_id);
}
async function parisDeJoueur(username, limit = 100) {
  const { rows } = await pool.query(
    `SELECT p.*, t.name AS tournoi FROM tournament_paris p LEFT JOIN tournaments t ON t.id = p.tournament_id
      WHERE LOWER(p.username) = $1 ORDER BY p.cree_le DESC LIMIT $2`,
    [String(username || '').toLowerCase(), Math.max(1, Math.min(Number(limit) || 100, 500))]);
  return rows;
}
async function pariDe(matchId, username) {
  const { rows } = await pool.query(
    `SELECT * FROM tournament_paris WHERE match_id = $1 AND LOWER(username) = $2`,
    [matchId, String(username || '').toLowerCase()]);
  return rows[0] || null;
}
// Pose ou grossit un pari. Le camp ne se change pas : un pari existant sur
// l'autre joueur ne bouge pas, et rien n'est rendu (null).
async function poserPari(p) {
  const { rows } = await pool.query(
    `INSERT INTO tournament_paris (tournament_id, match_id, username, choix, mise, affiche, retour, cote)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (match_id, username) DO UPDATE SET
       mise = tournament_paris.mise + EXCLUDED.mise,
       retour = CASE WHEN tournament_paris.retour IS NULL THEN NULL ELSE tournament_paris.retour + EXCLUDED.retour END,
       cote = CASE WHEN tournament_paris.retour IS NULL THEN NULL
                   ELSE ROUND((tournament_paris.cote * tournament_paris.mise + EXCLUDED.cote * EXCLUDED.mise)
                              / (tournament_paris.mise + EXCLUDED.mise), 2) END
       WHERE tournament_paris.choix = EXCLUDED.choix AND tournament_paris.statut = 'ouvert'
     RETURNING *`,
    [p.tournamentId, p.matchId, String(p.username).toLowerCase(), String(p.choix).toLowerCase(),
     Math.trunc(Number(p.mise)), String(p.affiche || '').slice(0, 200),
     p.retour == null ? null : Math.trunc(Number(p.retour)), p.retour == null ? null : Number(p.cote)]);
  return rows[0] || null;
}
// Annule une mise qui vient d'être posée (le débit des kikooz a échoué).
async function retirerMise(id, mise, retour) {
  await pool.query(
    `UPDATE tournament_paris SET mise = mise - $2,
            retour = CASE WHEN retour IS NULL THEN NULL ELSE retour - $3 END
      WHERE id = $1 AND statut = 'ouvert'`, [id, Math.trunc(Number(mise)), Math.trunc(Number(retour) || 0)]);
  await pool.query(`DELETE FROM tournament_paris WHERE id = $1 AND mise <= 0`, [id]);
}
/*
 * Le règlement, d'un seul tenant : chaque pari ne passe de 'ouvert' à son
 * statut qu'UNE fois (la condition `statut = 'ouvert'` le garantit même si
 * deux règlements se croisent). On ne rend que les lignes réellement réglées
 * ici : ce sont elles, et elles seules, qu'on paie.
 */
// LA CAGNOTTE DES PRUNOSTICS (app_state `prunostics_cagnotte`) : les mises
// des pots sans gagnant. Elle grossit dans la transaction même du règlement
// (un pari ne se règle qu'une fois : sa mise n'y entre qu'une fois), et le
// Prunostiqueur du mois la vide d'un coup. `plafond` (null : aucun) : elle
// ne le dépasse jamais — ce qui déborde quitte le parc.
const CAGNOTTE_CLE = 'prunostics_cagnotte';
async function cagnotteAjouter(q, n, plafond) {
  const cap = plafond == null || !Number.isFinite(Number(plafond)) ? null : Math.max(0, Math.trunc(Number(plafond)));
  await q.query(
    `INSERT INTO app_state (key, value, updated_at) VALUES ($1, LEAST($2::bigint, COALESCE($3::bigint, $2::bigint))::text, now())
     ON CONFLICT (key) DO UPDATE
       SET value = LEAST((CASE WHEN app_state.value ~ '^[0-9]+$' THEN app_state.value::bigint ELSE 0 END) + $2::bigint,
                         COALESCE($3::bigint, 9223372036854775807))::text,
           updated_at = now()`,
    [CAGNOTTE_CLE, Math.trunc(Number(n) || 0), cap]);
}
async function prunosticsCagnotte() {
  const v = await getAppState(CAGNOTTE_CLE);
  return /^[0-9]+$/.test(String(v || '')) ? Number(v) : 0;
}
async function prunosticsCagnotteAjouter(n, plafond) { await cagnotteAjouter(pool, n, plafond); }
// Vide la cagnotte et rend ce qu'elle contenait — d'un seul geste : deux
// sacres qui se croiseraient ne la toucheraient pas deux fois.
async function prunosticsCagnotteVider() {
  const { rows } = await pool.query(
    `UPDATE app_state a SET value = '0', updated_at = now()
       FROM (SELECT key, value FROM app_state WHERE key = $1 FOR UPDATE) avant
      WHERE a.key = avant.key
      RETURNING avant.value`, [CAGNOTTE_CLE]);
  const v = rows[0] ? String(rows[0].value) : '0';
  return /^[0-9]+$/.test(v) ? Number(v) : 0;
}

async function reglerParis(decisions, opts) {
  const client = await pool.connect();
  const faits = [];
  try {
    await client.query('BEGIN');
    let versCagnotte = 0;
    for (const d of decisions) {
      const { rows } = await client.query(
        `UPDATE tournament_paris SET statut = $2, gain = $3, regle_le = now()
          WHERE id = $1 AND statut = 'ouvert' RETURNING id, username, mise, gain, statut, choix, affiche, tournament_id, match_id, cote`,
        [d.id, d.statut, Math.trunc(Number(d.gain) || 0)]);
      if (rows[0]) faits.push(rows[0]);
      if (rows[0] && d.cagnotte) versCagnotte += Number(rows[0].mise) || 0;
    }
    if (versCagnotte > 0) await cagnotteAjouter(client, versCagnotte, opts && opts.plafondCagnotte);
    await client.query('COMMIT');
    return faits;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
// ── La Pépinière (pepins, pepins_votes) ──
// Tout ce qui est ouvert, et ce qui a été clos depuis trois mois ; le vote de
// `moi` avec.
async function listerPepins(moi) {
  const { rows } = await pool.query(
    `SELECT p.*,
            COUNT(v.*) FILTER (WHERE v.vote = 1)::int AS pour,
            COUNT(v.*) FILTER (WHERE v.vote = -1)::int AS contre,
            COUNT(v.*) FILTER (WHERE v.vote = 2)::int AS neutre,
            COALESCE(MAX(v.vote) FILTER (WHERE v.username = $1), 0)::int AS mien
       FROM pepins p LEFT JOIN pepins_votes v ON v.pepin_id = p.id
      WHERE p.etat IN ('nouveau', 'vu', 'encours') OR p.maj_le > now() - INTERVAL '90 days'
      GROUP BY p.id ORDER BY p.id DESC LIMIT 1000`, [String(moi || '').toLowerCase()]);
  return rows;
}
// Les nouvelles de la Pépinière dans l'historique : voulues, sauf refus.
async function pepinsNotifs(username) {
  const { rows } = await pool.query('SELECT pepins_muet FROM users WHERE LOWER(username) = $1', [String(username || '').toLowerCase()]);
  return !(rows[0] && rows[0].pepins_muet);
}
async function reglerPepinsNotifs(username, actives) {
  await pool.query('UPDATE users SET pepins_muet = $2 WHERE LOWER(username) = $1', [String(username || '').toLowerCase(), !actives]);
}
async function lirePepin(id) {
  const { rows } = await pool.query('SELECT * FROM pepins WHERE id = $1', [id]);
  return rows[0] || null;
}
async function creerPepin(p) {
  const { rows } = await pool.query(
    `INSERT INTO pepins (auteur, staff, type, sujet, titre, texte) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [String(p.auteur).toLowerCase(), !!p.staff, p.type, p.sujet, p.titre, p.texte]);
  return rows[0];
}
// L'AUTEUR retouche son pépin, tant qu'il est ouvert : son type, son sujet,
// son titre, sa description. Les votes restent acquis.
// L'ancienne version part d'abord dans `pepins_versions` — si quelque chose
// change vraiment : enregistrer sans rien toucher ne laisse pas de trace.
async function modifierPepin(id, auteur, p) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [avant] } = await client.query(
      `SELECT * FROM pepins WHERE id = $1 AND auteur = $2 AND etat IN ('nouveau', 'vu', 'encours') FOR UPDATE`,
      [id, String(auteur).toLowerCase()]);
    if (!avant) { await client.query('ROLLBACK'); return null; }
    const change = ['type', 'sujet', 'titre', 'texte'].some((k) => String(avant[k] || '') !== String(p[k] || ''));
    if (!change) { await client.query('ROLLBACK'); return avant; }
    await client.query('INSERT INTO pepins_versions (pepin_id, type, sujet, titre, texte) VALUES ($1, $2, $3, $4, $5)',
      [id, avant.type, avant.sujet, avant.titre, avant.texte]);
    const { rows } = await client.query(
      `UPDATE pepins SET type = $2, sujet = $3, titre = $4, texte = $5, modifie_le = now(), maj_le = now()
        WHERE id = $1 RETURNING *`, [id, p.type, p.sujet, p.titre, p.texte]);
    await client.query('COMMIT');
    return rows[0];
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}
// Les versions remplacées de ces pépins, de la plus ancienne à la plus
// récente, chacune avec les votes (encore debout) donnés avant qu'elle soit
// remplacée : { id → [{ type, sujet, titre, texte, le, pour, contre }] }.
async function pepinsVersions(ids) {
  if (!ids.length) return {};
  const { rows } = await pool.query(
    `SELECT v.pepin_id, v.type, v.sujet, v.titre, v.texte, v.remplace_le,
            (SELECT COUNT(*) FROM pepins_votes x WHERE x.pepin_id = v.pepin_id AND x.vote = 1 AND x.vote_le <= v.remplace_le)::int AS pour,
            (SELECT COUNT(*) FROM pepins_votes x WHERE x.pepin_id = v.pepin_id AND x.vote = -1 AND x.vote_le <= v.remplace_le)::int AS contre
       FROM pepins_versions v WHERE v.pepin_id = ANY($1) ORDER BY v.pepin_id, v.id`, [ids]);
  const out = {};
  for (const r of rows) {
    (out[r.pepin_id] = out[r.pepin_id] || []).push({ type: r.type, sujet: r.sujet, titre: r.titre, texte: r.texte,
      le: r.remplace_le, pour: r.pour, contre: r.contre });
  }
  return out;
}
// Pose, change ou retire (0) un vote (1 oui, -1 non, 2 peu importe) — seulement tant que le pépin est ouvert.
async function voterPepin(id, username, vote) {
  const u = String(username).toLowerCase();
  if (!vote) {
    await pool.query('DELETE FROM pepins_votes WHERE pepin_id = $1 AND username = $2', [id, u]);
    return true;
  }
  const { rowCount } = await pool.query(
    `INSERT INTO pepins_votes (pepin_id, username, vote)
     SELECT id, $2, $3 FROM pepins WHERE id = $1 AND etat IN ('nouveau', 'vu', 'encours')
     ON CONFLICT (pepin_id, username) DO UPDATE SET vote = EXCLUDED.vote, vote_le = now()`, [id, u, vote]);
  return rowCount > 0;
}
// Les commentaires des pépins listés, du plus ancien au plus récent :
// { pepin_id: [{ username, texte, cree_le, modifie_le }] }.
async function pepinsAvis(ids) {
  if (!ids.length) return {};
  const { rows } = await pool.query(
    'SELECT pepin_id, username, texte, cree_le, modifie_le FROM pepins_avis WHERE pepin_id = ANY($1) ORDER BY pepin_id, cree_le', [ids]);
  const out = {};
  for (const r of rows) (out[r.pepin_id] = out[r.pepin_id] || []).push(r);
  return out;
}
// Écrit (ou réécrit) LE commentaire d'un frutiz — seulement tant que le pépin
// est ouvert. Rend faux s'il est clos.
async function avisPepin(id, username, texte) {
  const { rowCount } = await pool.query(
    `INSERT INTO pepins_avis (pepin_id, username, texte)
     SELECT id, $2, $3 FROM pepins WHERE id = $1 AND etat IN ('nouveau', 'vu', 'encours')
     ON CONFLICT (pepin_id, username) DO UPDATE SET texte = EXCLUDED.texte, modifie_le = now()
       WHERE pepins_avis.texte <> EXCLUDED.texte`, [id, String(username).toLowerCase(), texte]);
  return rowCount > 0 || !!(await pool.query(
    "SELECT 1 FROM pepins WHERE id = $1 AND etat IN ('nouveau', 'vu', 'encours')", [id])).rowCount;
}
async function retirerAvisPepin(id, username) {
  const { rowCount } = await pool.query('DELETE FROM pepins_avis WHERE pepin_id = $1 AND username = $2', [id, String(username).toLowerCase()]);
  return rowCount > 0;
}
async function majPepin(id, champs) {
  const permis = ['etat', 'prime', 'versee', 'double_de', 'reponse', 'reponse_par'];
  const cles = Object.keys(champs).filter((c) => permis.includes(c));
  if (!cles.length) return lirePepin(id);
  const { rows } = await pool.query(
    `UPDATE pepins SET ${cles.map((c, i) => `${c} = $${i + 2}`).join(', ')}, maj_le = now() WHERE id = $1 RETURNING *`,
    [id].concat(cles.map((c) => champs[c])));
  return rows[0] || null;
}
// LA PREMIÈRE RÉALISATION : rend la ligne une seule fois, quoi qu'il arrive
// ensuite (deux gardiens en même temps, un état défait puis refait).
async function pepinPremiereFois(id) {
  const { rows } = await pool.query('UPDATE pepins SET fait_le = now() WHERE id = $1 AND fait_le IS NULL RETURNING *', [id]);
  return rows[0] || null;
}
async function pepinSoutiens(id) {
  const { rows } = await pool.query('SELECT username FROM pepins_votes WHERE pepin_id = $1 AND vote = 1', [id]);
  return rows.map((r) => r.username);
}
// Un double : ses votes passent à l'original, sauf ceux qui y ont déjà voté
// et celui de l'auteur de l'original.
async function pepinVersOriginal(id, original) {
  await pool.query(
    `INSERT INTO pepins_votes (pepin_id, username, vote)
     SELECT o.id, v.username, v.vote FROM pepins_votes v JOIN pepins o ON o.id = $2
      WHERE v.pepin_id = $1 AND v.username <> LOWER(o.auteur)
     ON CONFLICT (pepin_id, username) DO NOTHING`, [id, original]);
}

// ── Les paris du Challenge (challenge_paris) ──
async function parisChallengeDuJour(jour) {
  const { rows } = await pool.query(`SELECT * FROM challenge_paris WHERE jour = $1 ORDER BY id`, [String(jour)]);
  return rows;
}
async function parisChallengeOuvertsAvant(jour) {
  const { rows } = await pool.query(
    `SELECT * FROM challenge_paris WHERE statut = 'ouvert' AND jour < $1 ORDER BY id`, [String(jour)]);
  return rows;
}
// Les podiums d'un jour, d'après les médailles enregistrées :
// { rankingId: [or, argent, bronze] } (pseudos en minuscules).
async function podiumsDuJour(jour) {
  const { rows } = await pool.query(
    `SELECT ranking_id, LOWER(username) AS username, rank FROM challenge_medals WHERE awarded_day = $1 ORDER BY ranking_id, rank`,
    [String(jour)]);
  const out = {};
  for (const r of rows) {
    const l = (out[r.ranking_id] = out[r.ranking_id] || []);
    l[Math.max(0, Math.min(2, Number(r.rank) - 1))] = r.username;
  }
  for (const k of Object.keys(out)) out[k] = Array.from(out[k], (u) => u || undefined).filter(Boolean);
  return out;
}
async function parisChallengeOuverts() {
  const { rows } = await pool.query(`SELECT * FROM challenge_paris WHERE statut = 'ouvert' ORDER BY id`);
  return rows;
}
async function miseChallengeDuJour(username, jour) {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(mise), 0)::int AS n FROM challenge_paris WHERE LOWER(username) = $1 AND jour = $2`,
    [String(username || '').toLowerCase(), String(jour)]);
  return rows[0].n;
}
async function parisChallengeDe(username, limit = 100) {
  const { rows } = await pool.query(
    `SELECT * FROM challenge_paris WHERE LOWER(username) = $1 ORDER BY cree_le DESC LIMIT $2`,
    [String(username || '').toLowerCase(), Math.max(1, Math.min(Number(limit) || 100, 500))]);
  return rows;
}
// Une mise de plus sur le même pari s'ajoute à la première. Pari mutuel (le
// cas d'aujourd'hui) : ni cote ni retour, ils restent vides. Pari à cote fixe
// (l'ancienne règle) : le retour promis est la somme des deux, chacune à sa
// cote, et la cote affichée leur moyenne.
async function poserPariChallenge(p) {
  const fixe = p.cote != null && p.retour != null;
  const { rows } = await pool.query(
    `INSERT INTO challenge_paris (jour, jeu, type, username, choix, mise, cote, retour)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (jour, jeu, type, username, choix) DO UPDATE SET
       mise = challenge_paris.mise + EXCLUDED.mise,
       retour = CASE WHEN EXCLUDED.retour IS NULL THEN challenge_paris.retour
                     ELSE COALESCE(challenge_paris.retour, challenge_paris.mise) + EXCLUDED.retour END,
       cote = CASE WHEN EXCLUDED.retour IS NULL THEN challenge_paris.cote
                   ELSE ROUND((COALESCE(challenge_paris.retour, challenge_paris.mise) + EXCLUDED.retour)::numeric
                              / (challenge_paris.mise + EXCLUDED.mise), 2) END
       WHERE challenge_paris.statut = 'ouvert'
     RETURNING *`,
    [String(p.jour), String(p.jeu), String(p.type), String(p.username).toLowerCase(),
     String(p.choix).toLowerCase(), Math.trunc(Number(p.mise)),
     fixe ? Number(p.cote) : null, fixe ? Math.trunc(Number(p.retour)) : null]);
  return rows[0] || null;
}
async function retirerMiseChallenge(id, mise, retour) {
  await pool.query(
    `UPDATE challenge_paris SET mise = mise - $2, retour = retour - $3,
            cote = CASE WHEN mise - $2 > 0 AND retour IS NOT NULL THEN ROUND((retour - $3)::numeric / (mise - $2), 2) ELSE cote END
      WHERE id = $1 AND statut = 'ouvert'`,
    [id, Math.trunc(Number(mise)), Math.trunc(Number(retour) || 0)]);
  await pool.query(`DELETE FROM challenge_paris WHERE id = $1 AND mise <= 0`, [id]);
}
// Même garantie que reglerParis : on ne rend que ce qui vient de passer
// d'« ouvert » à réglé.
async function reglerParisChallenge(decisions, opts) {
  const client = await pool.connect();
  const faits = [];
  try {
    await client.query('BEGIN');
    let versCagnotte = 0;
    for (const d of decisions) {
      const { rows } = await client.query(
        `UPDATE challenge_paris SET statut = $2, gain = $3, regle_le = now()
          WHERE id = $1 AND statut = 'ouvert' RETURNING id, jour, jeu, type, username, choix, mise, cote, gain, statut`,
        [d.id, d.statut, Math.trunc(Number(d.gain) || 0)]);
      if (rows[0]) faits.push(rows[0]);
      if (rows[0] && d.cagnotte) versCagnotte += Number(rows[0].mise) || 0;
    }
    if (versCagnotte > 0) await cagnotteAjouter(client, versCagnotte, opts && opts.plafondCagnotte);
    await client.query('COMMIT');
    return faits;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
// L'historique d'un jeu du Challenge entre deux jours (inclus) : qui y a un
// score archivé, chaque jour, et qui y a pris une médaille. De quoi tirer les
// cotes (coteChallenge.js).
// Les scores qui font les cotes d'un tournoi (coteTournoi.js) : les meilleurs
// scores du jour au Challenge du jeu depuis `depuisJour` (les `n` plus récents
// de chacun), et tous ceux du tournoi lui-même (qualif, tours). { pseudo: [scores] }.
async function scoresPourCotes(tournamentId, rankingId, usernames, depuisJour, n) {
  const qui = (usernames || []).map((u) => String(u).toLowerCase());
  const out = {};
  if (!qui.length) return out;
  const { rows: arch } = await pool.query(
    `SELECT username, score FROM (
       SELECT LOWER(username) AS username, score,
              ROW_NUMBER() OVER (PARTITION BY LOWER(username) ORDER BY day_key DESC) AS rang
         FROM challenge_score_archive
        WHERE ranking_id = $1 AND LOWER(username) = ANY($2) AND day_key >= $3) t
      WHERE rang <= $4`, [String(rankingId), qui, String(depuisJour), Math.max(1, Number(n) || 30)]);
  const { rows: tour } = await pool.query(
    `SELECT LOWER(username) AS username, score FROM tournament_round_scores
      WHERE tournament_id = $1 AND LOWER(username) = ANY($2) AND score > 0`, [Number(tournamentId), qui]);
  for (const r of arch.concat(tour)) (out[r.username] = out[r.username] || []).push(Number(r.score));
  return out;
}
async function historiqueChallenge(rankingIds, depuisJour, jusquaJour) {
  const a = [rankingIds, String(depuisJour), String(jusquaJour)];
  const joues = await pool.query(
    `SELECT DISTINCT LOWER(username) AS username, day_key AS jour FROM challenge_score_archive
      WHERE ranking_id = ANY($1) AND day_key >= $2 AND day_key <= $3`, a);
  const medailles = await pool.query(
    `SELECT LOWER(username) AS username, awarded_day AS jour, MIN(rank)::int AS rang FROM challenge_medals
      WHERE ranking_id = ANY($1) AND awarded_day >= $2 AND awarded_day <= $3
      GROUP BY LOWER(username), awarded_day`, a);
  return { joues: joues.rows, medailles: medailles.rows };
}
// Le bilan du parc, jour par jour : les mises réglées, et ce qu'il en a rendu.
async function bilanParisChallenge(depuisJour) {
  const { rows } = await pool.query(
    `SELECT jour, COALESCE(SUM(mise), 0)::int AS mises, COALESCE(SUM(gain), 0)::int AS gains, COUNT(*)::int AS paris,
            COUNT(*) FILTER (WHERE statut = 'gagne')::int AS gagnes
       FROM challenge_paris WHERE statut IN ('gagne', 'perdu') AND jour >= $1
      GROUP BY jour ORDER BY jour DESC`, [String(depuisJour)]);
  return rows;
}
// Le registre des paris d'un joueur : tournois et Challenge, du plus récent
// au plus ancien.
async function registreParis(username, limit = 200) {
  const u = String(username || '').toLowerCase();
  const n = Math.max(1, Math.min(Number(limit) || 200, 1000));
  const { rows } = await pool.query(
    `(SELECT 'tournoi' AS sorte, p.id, p.cree_le, p.regle_le, p.choix, p.mise, p.cote, p.statut, p.gain, p.retour, p.tournament_id, p.match_id,
             p.affiche, t.name AS tournoi, NULL AS jour, NULL AS jeu, NULL AS type
        FROM tournament_paris p LEFT JOIN tournaments t ON t.id = p.tournament_id WHERE LOWER(p.username) = $1)
     UNION ALL
     (SELECT 'challenge', c.id, c.cree_le, c.regle_le, c.choix, c.mise, c.cote, c.statut, c.gain, c.retour, NULL, NULL,
             NULL, NULL, c.jour, c.jeu, c.type
        FROM challenge_paris c WHERE LOWER(c.username) = $1)
     ORDER BY cree_le DESC LIMIT $2`, [u, n]);
  return rows;
}
// Le classement des parieurs entre deux jours (inclus, heure de Paris) : les
// paris RÉGLÉS (gagnés ou perdus) du Challenge — par le jour du Challenge — et
// des tournois — par le jour du règlement. Le bénéfice net d'abord.
async function classementParis(depuisJour, jusquaJour, minParis = 3) {
  const { rows } = await pool.query(
    `WITH tous AS (
       SELECT LOWER(username) AS username, mise, gain, statut FROM challenge_paris
        WHERE statut IN ('gagne', 'perdu') AND jour >= $1 AND jour <= $2
       UNION ALL
       SELECT LOWER(username), mise, gain, statut FROM tournament_paris
        WHERE statut IN ('gagne', 'perdu')
          AND to_char(regle_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD') BETWEEN $1 AND $2)
     SELECT username, COUNT(*)::int AS paris, COUNT(*) FILTER (WHERE statut = 'gagne')::int AS gagnes,
            SUM(mise)::int AS mises, SUM(gain)::int AS gains, (SUM(gain) - SUM(mise))::int AS net
       FROM tous GROUP BY username HAVING COUNT(*) >= $3
      ORDER BY net DESC, gains DESC, username`,
    [String(depuisJour), String(jusquaJour), Math.max(1, Number(minParis) || 1)]);
  return rows;
}
// Le premier mois (« 2026-10 ») où un pari s'est réglé : les classements des
// mois passés ne remontent pas plus loin. Null tant qu'il n'y en a pas.
async function premierMoisParis() {
  const { rows } = await pool.query(
    `SELECT MIN(j) AS jour FROM (
       SELECT MIN(jour) AS j FROM challenge_paris WHERE statut IN ('gagne', 'perdu')
       UNION ALL
       SELECT MIN(to_char(regle_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD')) FROM tournament_paris
        WHERE statut IN ('gagne', 'perdu')) x`);
  return rows[0] && rows[0].jour ? String(rows[0].jour).slice(0, 7) : null;
}
// ── Les parties en différé ──
// Toutes les parties d'un jeu (ou de tous), telles que differe.js les garde.
async function listerPartiesDifferees(jeu) {
  const { rows } = jeu
    ? await pool.query('SELECT donnees FROM parties_differees WHERE jeu = $1', [jeu])
    : await pool.query('SELECT donnees FROM parties_differees');
  return rows.map((r) => (typeof r.donnees === 'string' ? JSON.parse(r.donnees) : r.donnees));
}
async function sauverPartieDifferee(p) {
  await pool.query(
    `INSERT INTO parties_differees (id, jeu, statut, joueur_a, joueur_b, echeance, donnees, maj_le)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET statut = EXCLUDED.statut, echeance = EXCLUDED.echeance,
       donnees = EXCLUDED.donnees, maj_le = now()`,
    [p.id, p.jeu, p.statut, String(p.joueurs[0] || '').toLowerCase(), String(p.joueurs[1] || '').toLowerCase(),
      p.echeance ? new Date(p.echeance) : null, JSON.stringify(p)]);
}
async function supprimerPartieDifferee(id) {
  await pool.query('DELETE FROM parties_differees WHERE id = $1', [id]);
}

// Les gros coups du parc depuis une date : les paris gagnés dont le gain net
// atteint le seuil — ceux que Dimitri annonce.
// Les paris RÉGLÉS d'un jour, de tout le parc : ceux du Challenge de ce jour
// et ceux des tournois réglés ce jour-là (heure de Paris).
async function parisReglesDuJour(jour) {
  const { rows } = await pool.query(
    `(SELECT 'tournoi' AS sorte, p.id, p.regle_le, LOWER(p.username) AS username, p.choix, p.mise, p.cote, p.statut, p.gain,
             p.affiche, t.name AS tournoi, NULL AS jour, NULL AS jeu, NULL AS type
        FROM tournament_paris p LEFT JOIN tournaments t ON t.id = p.tournament_id
       WHERE p.statut IN ('gagne', 'perdu', 'rembourse')
         AND to_char(p.regle_le AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD') = $1)
     UNION ALL
     (SELECT 'challenge', c.id, c.regle_le, LOWER(c.username), c.choix, c.mise, c.cote, c.statut, c.gain,
             NULL, NULL, c.jour, c.jeu, c.type
        FROM challenge_paris c WHERE c.jour = $1 AND c.statut IN ('gagne', 'perdu', 'rembourse'))
     ORDER BY sorte, jeu, mise DESC, id`, [String(jour)]);
  return rows;
}
async function grosCoupsParis(depuis, seuil, limit = 30) {
  const { rows } = await pool.query(
    `(SELECT 'tournoi' AS sorte, p.id, p.regle_le, p.username, p.choix, p.mise, p.cote, p.gain,
             p.affiche, t.name AS tournoi, NULL AS jour, NULL AS jeu, NULL AS type
        FROM tournament_paris p LEFT JOIN tournaments t ON t.id = p.tournament_id
       WHERE p.statut = 'gagne' AND p.gain - p.mise >= $2 AND p.regle_le >= $1)
     UNION ALL
     (SELECT 'challenge', c.id, c.regle_le, c.username, c.choix, c.mise, c.cote, c.gain,
             NULL, NULL, c.jour, c.jeu, c.type
        FROM challenge_paris c WHERE c.statut = 'gagne' AND c.gain - c.mise >= $2 AND c.regle_le >= $1)
     ORDER BY regle_le DESC LIMIT $3`,
    [depuis, Math.max(1, Number(seuil) || 100), Math.max(1, Math.min(Number(limit) || 30, 200))]);
  return rows;
}
// Deux comptes ont-ils partagé un appareil (journal des connexions) ? Un
// parieur ne mise pas sur un match où joue un compte de son propre appareil.
async function memeAppareil(username, autres) {
  const { rows } = await pool.query(
    `SELECT DISTINCT b.username FROM connexions a JOIN connexions b ON a.appareil = b.appareil
      WHERE a.appareil <> '' AND LOWER(a.username) = $1 AND LOWER(b.username) = ANY($2)`,
    [String(username || '').toLowerCase(), autres.map((x) => String(x || '').toLowerCase())]);
  return rows.map((r) => r.username);
}

async function getActiveTournaments() {
  const { rows } = await pool.query(`SELECT * FROM tournaments WHERE status IN ('qualif','bracket')`);
  return rows;
}
async function getTournamentsByStatus(statuses) {
  const { rows } = await pool.query(`SELECT * FROM tournaments WHERE status = ANY($1)`, [statuses]);
  return rows;
}
// Un tournoi (autre que excludeId) occupe-t-il déjà ce ranking (programmé/en cours) ?
async function rankingHasActiveTournament(rankingId, excludeId) {
  const { rows } = await pool.query(
    `SELECT id FROM tournaments WHERE ranking_id = $1 AND status IN ('scheduled','qualif','seeded','bracket') AND id <> $2 LIMIT 1`,
    [rankingId, excludeId || 0]);
  return rows.length > 0;
}

// ── Notifications push (appli mobile) ──
async function loadVapidKeys() {
  const { rows } = await pool.query('SELECT public_key, private_key FROM push_vapid WHERE id = 1');
  return rows[0] ? { publicKey: rows[0].public_key, privateKey: rows[0].private_key } : null;
}
async function saveVapidKeys(publicKey, privateKey) {
  await pool.query(
    `INSERT INTO push_vapid (id, public_key, private_key) VALUES (1, $1, $2)
     ON CONFLICT (id) DO NOTHING`,
    [publicKey, privateKey]
  );
}
async function upsertPushSubscription(username, endpoint, p256dh, auth, ua, lang) {
  await pool.query(
    `INSERT INTO push_subscriptions (username, endpoint, p256dh, auth, ua, lang)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (endpoint) DO UPDATE SET username = $1, p256dh = $3, auth = $4, ua = $5, lang = $6`,
    [username, endpoint, p256dh, auth, ua || '', lang || null]
  );
}
// Le joueur change de langue : ses appareils abonnés suivent.
async function setPushSubscriptionsLang(username, lang) {
  await pool.query('UPDATE push_subscriptions SET lang = $2 WHERE LOWER(username) = LOWER($1)',
    [String(username || ''), lang || null]);
}
async function deletePushSubscription(endpoint) {
  await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}
async function loadAllPushSubscriptions() {
  // La langue de l'appareil ; à défaut (un abonnement d'avant la colonne),
  // celle du compte.
  const { rows } = await pool.query(
    `SELECT s.username, s.endpoint, s.p256dh, s.auth, COALESCE(s.lang, u.lang) AS lang
       FROM push_subscriptions s LEFT JOIN users u ON LOWER(u.username) = LOWER(s.username)`);
  return rows;
}

// ── VARIANTES D'ACCESSOIRE ────────────────────────────────────────────────
// Le catalogue vit en BASE, pas sur le disque : le conteneur est éphémère, et un
// joueur peut avoir ACHETÉ l'accessoire. Le rang conserve l'ordre de publication
// (les variantes d'avant l'index explicite s'empilent encore par cet ordre).
async function loadBouilleVariantes() {
  const { rows } = await pool.query(
    'SELECT * FROM bouille_variantes ORDER BY rang ASC, created_at ASC');
  return rows.map((r) => ({
    id: r.id, nom: r.nom, famille: r.famille, type: r.type,
    index: (r.idx == null ? undefined : r.idx),
    coiffureRef: r.coiffure, retire: !!r.retire, purge: !!r.purge, chauve: !!r.chauve,
    auteur: r.auteur || '',
    paths: (() => { try { return JSON.parse(r.paths); } catch (e) { return []; } })(),
    anim: (() => { try { return r.anim ? JSON.parse(r.anim) : null; } catch (e) { return null; } })(),
    createdAt: r.created_at,
  }));
}
// ── Accessoires maison : le catalogue et le port (cf. server.js) ──
async function chargerAccessoiresMaison() {
  const { rows } = await pool.query('SELECT id, donnees FROM accessoires_maison ORDER BY created_at ASC, id ASC');
  const out = [];
  for (const r of rows) {
    try { const a = JSON.parse(r.donnees); if (a && typeof a === 'object') out.push(Object.assign(a, { id: r.id })); }
    catch (e) { /* une ligne illisible n'empêche pas les autres */ }
  }
  return out;
}
async function enregistrerAccessoireMaison(a) {
  await pool.query(
    'INSERT INTO accessoires_maison (id, donnees) VALUES ($1, $2)' +
    ' ON CONFLICT (id) DO UPDATE SET donnees = EXCLUDED.donnees',
    [String(a.id), JSON.stringify(a)]);
}
async function supprimerAccessoireMaison(id) {
  await pool.query('DELETE FROM accessoires_maison WHERE id = $1', [String(id)]);
  await pool.query('DELETE FROM accessoires_maison_port WHERE acc_id = $1', [String(id)]);
}
async function chargerPortMaison() {
  const { rows } = await pool.query('SELECT username, acc_id FROM accessoires_maison_port');
  const out = {};
  for (const r of rows) out[String(r.username).toLowerCase()] = r.acc_id;
  return out;
}
// `accId` vide : le joueur ne porte plus d'accessoire maison.
async function definirPortMaison(username, accId) {
  const u = String(username || '').toLowerCase();
  if (!u) return;
  if (!accId) { await pool.query('DELETE FROM accessoires_maison_port WHERE username = $1', [u]); return; }
  await pool.query(
    'INSERT INTO accessoires_maison_port (username, acc_id, updated_at) VALUES ($1, $2, now())' +
    ' ON CONFLICT (username) DO UPDATE SET acc_id = EXCLUDED.acc_id, updated_at = now()',
    [u, String(accId)]);
}

async function upsertBouilleVariante(v, rang) {
  await pool.query(
    'INSERT INTO bouille_variantes (id, nom, famille, type, idx, coiffure, paths, retire, rang, auteur, purge, anim, chauve)' +
    ' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)' +
    ' ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom, idx = EXCLUDED.idx,' +
    ' paths = EXCLUDED.paths, retire = EXCLUDED.retire, rang = EXCLUDED.rang,' +
    ' auteur = EXCLUDED.auteur, purge = EXCLUDED.purge, anim = EXCLUDED.anim,' +
    ' chauve = EXCLUDED.chauve',
    [v.id, v.nom || '', v.famille || 0, v.type,
     (v.index == null ? null : v.index), v.coiffureRef || 8,
     JSON.stringify(v.paths || []), !!v.retire, rang || 0, String(v.auteur || ''), !!v.purge,
     v.anim ? JSON.stringify(v.anim) : null, !!v.chauve]);
}

module.exports = {
  partiesArbreSansAnalyse, compterArbreSansAnalyse, noterAnalyseArbre, analysesArbre,
  quetesChargerSemaine,
  quetesEnregistrer,
  quetesMarquerFaite,
  quetesChargerVisites,
  quetesChargerContrats,
  quetesEnregistrerContrat,
  quetesSignerContrat,
  quetesHistoriqueJoueur,
  quetesChargerIndividuelles,
  quetesEnregistrerIndividuelles,
  quetesEchangerIndividuelle,
  quetesRemplacerIndividuelles,
  meilleursSwapouEntre,
  parisReglesDuJour,
  oublierRoundScoresAvant,
  quetesOublierProgres,
  quetesPremiersPasFaits,
  quetesArchiveParc,
  quetesChargerPrimes,
  quetesPrendrePrime,
  quetesNoterVisite,
  quetesReinitialiser,
  quetesRetirerQuete,
  quetesHistorique,
  quetesCalibrageScore,
  quetesArchive,
  getBkiwiGhost,
  upsertBkiwiGhost,
  listJamaNiveaux,
  insertJamaNiveau,
  updateJamaNiveau,
  validerJamaNiveau,
  deleteJamaNiveau,
  loadBouilleVariantes,
  upsertBouilleVariante,
  chargerAccessoiresMaison,
  enregistrerAccessoireMaison,
  supprimerAccessoireMaison,
  chargerPortMaison,
  definirPortMaison,
  insertShopSale,
  bilanAchatsRevente,
  deleteAccessoryByShopId,
  listerAccessoiresOrphelins,
  supprimerAccessoiresOrphelins,
  supprimerAccessoiresParArticle,
  anniversairesDuJour,
  evenementSiteDuJour,
  renommerJoueur,
  RENOMMAGE_COLONNES,
  RENOMMAGE_ADRESSES,
  // Swapou vérifié, multi-comptes
  creerPartieSwapou,
  lirePartieSwapou,
  finirPartieSwapou,
  verdictPartieSwapou,
  classerPartieSwapou,
  prendreCombosPartieSwapou,
  lireCombosSwapou,
  tousCombosSwapou,
  heriterCombosSwapou,
  ajouterCombosSwapou,
  fixerHeritesCombosSwapou,
  fichesSwapouTous,
  partiesRejouablesSwapou,
  accordPartieSwapou,
  listerPartiesSwapou,
  bilanPartiesSwapou,
  purgerPartiesSwapou,
  // MiniPixiz et Mini-Fever vérifiés
  creerPartieVerifiee,
  finirPartieVerifiee,
  partieVerifieeDejaRendue,
  lirePartieVerifiee,
  majVerdictPartieVerifiee,
  classerPartieVerifiee,
  listerPartiesVerifiees,
  dernieresPartiesConformes,
  bilanPartiesVerifiees,
  meilleursVerifiesParJour,
  rythmesDeReference,
  partiesJoueurJourDepuis,
  archivesChallengeDepuis,
  purgerPartiesVerifiees,
  noterConnexion,
  connexionsDe,
  purgerConnexions,
  indicesMultiComptes,
  fichesComptes,
  // Paris des tournois
  parisDuTournoi,
  tournoisAvecParisOuverts,
  parisDeJoueur,
  pariDe,
  poserPari,
  retirerMise,
  reglerParis,
  memeAppareil,
  parisChallengeDuJour,
  parisChallengeOuvertsAvant,
  parisChallengeOuverts,
  podiumsDuJour,
  miseChallengeDuJour,
  parisChallengeDe,
  poserPariChallenge,
  retirerMiseChallenge,
  reglerParisChallenge,
  historiqueChallenge,
  scoresPourCotes,
  bilanParisChallenge,
  registreParis,
  grosCoupsParis,
  classementParis, premierMoisParis,
  listerPartiesDifferees,
  sauverPartieDifferee,
  supprimerPartieDifferee,
  // RGPD
  PSEUDO_SUPPRIME,
  deleteSessionsForUser,
  demanderSuppression,
  annulerSuppression,
  comptesASupprimer,
  comptesInactifs,
  marquerPreavisInactivite,
  leverPreavisInactivite,
  purgerIdentifiantsInscription,
  poserJetonAppareil,
  purgerJournauxModeration,
  purgerSessionsAnciennes,
  purgerJetonsReset,
  purgerChatDe,
  anonymiserJoueur,
  exporterDonnees,
  pool,
  initSchema,
  loadVapidKeys,
  saveVapidKeys,
  upsertPushSubscription,
  deletePushSubscription,
  setPushSubscriptionsLang,
  loadAllPushSubscriptions,
  createTournament,
  listTournaments,
  getTournament,
  updateTournament,
  deleteTournament,
  getTournamentPlayers,
  setTournamentPlayers,
  getTournamentMatches,
  getTournamentMatch,
  setTournamentMatches,
  addTournamentMatches,
  deleteTournamentRound,
  updateTournamentMatch,
  upsertRoundScore,
  getRoundScores,
  getActiveTournaments,
  getTournamentsByStatus,
  rankingHasActiveTournament,
  findUserByUsername,
  seriesSansArticle,
  searchUsernames,
  findUserByEmail,
  createPasswordReset,
  findValidPasswordReset,
  markPasswordResetUsed,
  invalidateUserPasswordResets,
  createUser,
  updateUser,
  incrementKikooz,
  listReferrals,
  countRewardedByIp,
  findUsernameByDeviceToken,
  recordLogin,
  createSession,
  getSessionUser,
  deleteSession,
  loadSessions,
  getUserItems,
  setUserItems,
  upsertScore,
  getScores,
  upsertFrutiSlot,
  deleteFrutiSlotsForGame,
  getFrutiSlots,
  getAllFrutiSlot0,
  getSlot0ForGame,
  getAllFrutiSlots,
  addAccessory,
  getUserAccessories,
  hasAccessoryByShopId,
  getContacts,
  getBlacklist,
  addContact,
  removeContact,
  addBlacklist,
  removeBlacklist,
  getContactFolders,
  addContactFolder,
  removeContactFolder,
  updateContactFolder,
  getXpRank,
  loadScoresForUser,
  loadAllScores,
  loadAllBouilles,
  clearDailyChallengeScores,
  clearAllChallengeData,
  listAllUsers,
  deleteUser,
  reserveUsername,
  isUsernameReserved,
  unreserveUsername,
  deleteScore,
  deleteScoresForRanking,
  deleteArchivedScore,
  deleteAccessory,
  deleteItem,
  addItem,
  getUserGameItems,
  addGameItem,
  removeGameItem,
  addUserLogEntry,
  getUserLogEntries,
  clearUserLogNewFlag,
  pruneUserLog,
  deleteSiteLogByContent,
  broadcastSiteLogToAllUsers,
  saveMedal,
  getMedalsForUser,
  getMedalsForUserByDay,
  getMedalsByDay,
  loadShopPacks,
  upsertShopPack,
  deleteShopPack,
  insertShopPurchase,
  listShopPurchases,
  countPurchasesByUserAndPack,
  getFdStatesFor,
  shopPurchaseSummary,
  loadWallpapers,
  getWallpaperImage,
  upsertWallpaper,
  getShopAsset,
  upsertShopAsset,
  listShopAssetKeys,
  getMb2Map,
  setMb2CurrentMap,
  swapMb2Maps,
  getMiniwaveMap,
  setMiniwaveMap,
  getSnake3Tournoi,
  setSnake3Tournoi,
  deleteWallpaper,
  loadReglagesFonds,
  reglerFond,
  poserImageFond,
  getImageFond,
  retirerImageFond,
  upsertForumImage,
  getForumImage,
  forumImageExists,
  loadCustomPictos,
  getCustomPictoImage,
  upsertCustomPicto,
  updateCustomPictoMeta,
  deleteCustomPicto,
  countGameItemOwners,
  addGameItemIfNew,
  grantGameItemToAll,
  removeGameItemFromAll,
  findUserByUsernameInsensitive,
  loadQuizImages,
  getQuizImage,
  upsertQuizImage,
  deleteQuizImage,
  getAppState,
  setAppState,
  incrementXp,
  marquerXpMedailles,
  ajouterAlerteTriche,
  listerAlertesTriche,
  traiterAlerteTriche,
  compterAlertesTriche,
  ajouterHistoriqueSlots,
  listerHistoriqueSlots,
  purgerHistoriqueSlots,
  partiesRecentesJoueur,
  listerExclusionsClassement,
  exclureDesClassements,
  leverExclusionClassement,
  listerBansJeu,
  ajouterBanJeu,
  leverBanJeu,
  tracerPartie,
  listerPartiesTracees,
  purgerPartiesTracees,
  listerPictosRetires,
  noterPictoRetire,
  oublierPictoRetire,
  archiveChallengeDe,
  supprimerScoreArchiveJour,
  listerNotesChampionnat,
  ecrireNoteChampionnat,
  prunosticsCagnotte,
  prunosticsCagnotteAjouter,
  prunosticsCagnotteVider,
  listerPepins, pepinsNotifs, reglerPepinsNotifs, lirePepin, creerPepin, modifierPepin, pepinsVersions, voterPepin, pepinsAvis, avisPepin, retirerAvisPepin, majPepin, pepinPremiereFois, pepinSoutiens, pepinVersOriginal,
  loadKilouteQuestions,
  insertKilouteQuestion,
  updateKilouteQuestion,
  deleteKilouteQuestion,
  loadQuizzes,
  insertQuiz,
  updateQuiz,
  deleteQuiz,
  loadTrombinoscope,
  replaceTrombinoscope,
  getBouilleImage,
  bouilleImageExists,
  upsertBouilleImage,
  countBouilleImages,
  deleteSmallBouilleImages,
  countSmallBouilleImages,
  bouilleImageSizeHistogram,
  loadChatBannedWords,
  addChatBannedWord,
  updateChatBannedWord,
  deleteChatBannedWord,
  loadForumWordReplacements,
  addForumWordReplacement,
  updateForumWordReplacement,
  deleteForumWordReplacement,
  archiveChallengeScores,
  getArchivedScores,
  getArchivedScoresForDay,
  getArchiveDays,
  getArchivedScoresForUser,
  upsertArchivedScore,
  getAllTimeBestScores,
  deleteMedalsByDay,
  getAllMedals,
  getMedalDays,
  deleteWallpaperAccessories,
  forumGetCategories,
  forumGetBoards,
  forumCountUnread,
  forumGetTopics,
  forumGetTopic,
  forumSetTopicAnimation,
  forumAnimations,
  forumBoardParNom,
  forumGetPosts,
  forumCreateTopic,
  forumCreatePost,
  forumUpdatePost,
  forumDeletePost,
  forumLastPost,
  forumTrouverSujet,
  countUsers,
  presenceNoter,
  presenceDuJour,
  statsPicDuJour,
  statsPicNoter,
  statsPartieNoter,
  statsAdmin,
  statsCommunaute,
  activiteMinutes,
  activiteChat,
  partieJoueurNoter,
  partieRecordNoter,
  partiesDuJour,
  medaillesDuMois, premierMoisMedailles, palmares,
  nomsAffiches,
  forumDernierMessageDe,
  forumIncrementViews,
  forumMarkTopicRead,
  forumFirstUnreadPost,
  forumMarkAllRead,
  forumSetTopicFollow,
  forumIsTopicFollowed,
  forumTopicFollowers,
  accessoiresIncomplets,
  corrigerValeurAccessoire,
  forumGetBoard,
  forumCreateBoard,
  forumUpdateBoard,
  forumMoveTopicsBetweenBoards,
  forumDeleteBoard,
  forumCreateCategory,
  forumToggleSticky,
  forumToggleLocked,
  forumPostRang,
  forumSetTopicTitle,
  forumMoveTopic,
  forumSetLocked,
  forumCountPosts,
  forumDeleteTopic,
  forumGetPostCounts,
  forumGetSignatures,
  forumPictosPossedes,
  forumCreatePoll,
  forumGetPollByTopic,
  forumGetPoll,
  forumVotePoll,
  forumGetReactions,
  forumSetReaction,
  forumSetPollClosed,
  saveMail,
  getMailsForUser,
  updateMailFolder,
  updateMailRead,
  deleteMails,
  loadChannels,
  insertChatHistory,
  loadChatHistory,
  pruneChatHistory,
  upsertChannel,
  updateChannelTopic,
  updateChannelBg,
  addModerationLog,
  addKikoozGift,
  listKikoozGifts,
  sumKikoozGiftsForWeek,
  addKikoozLogEntry,
  addKikoozLogEntryByUsername,
  getKikoozLog,
  addSwapouIaScore,
  listSwapouIaScores,
  getModerationLogs,
  forumSearch,
  listGaspardHelpTopics,
  getGaspardHelpTopic,
  getGaspardIndexTopic,
  createGaspardHelpTopic,
  updateGaspardHelpTopic,
  deleteGaspardHelpTopic,
  corridorRecordsReprendre,
  corridorRetourClassique,
  corridorRecordNoter,
  corridorRecordsDe,
  corridorRecordEffacer,
  corridorRecordsCompter,
  poulpiCarteDe,
  poulpiCarteEcrire,
  zibalCarteDe,
  zibalCarteEcrire,
  zibalCartesToutes,
  retirerPictosDeTous,
};

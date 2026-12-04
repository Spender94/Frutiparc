/**
 * Équivalent de `asml.SoundManager` sur Web Audio.
 *
 * Les jeux Motion Twin raisonnent en canaux numérotés (0 = bruitages, 1 et 2 = musiques)
 * avec un volume 0..100 par canal, et font des fondus enchaînés entre deux canaux
 * de musique (menu ↔ jeu).
 *
 * Les navigateurs bloquent le son avant toute interaction : le contexte audio est
 * « débloqué » au premier clic ou à la première touche.
 */
interface Channel {
  gain: GainNode;
  volume: number;
  enabled: boolean;
  sources: Set<AudioBufferSourceNode>;
  /** Nom du son joué par chaque source (pour limiter les superpositions, et stopSound). */
  names: Map<AudioBufferSourceNode, string>;
  /** Nom du son en boucle sur ce canal (pour isPlaying). */
  looping: string | null;
}

export class SoundManager {
  private readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly channels = new Map<number, Channel>();

  constructor(
    /** Canal utilisé par `play()` (les bruitages). */
    private readonly soundChannel = 0,
  ) {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    const unlock = () => {
      void this.ctx.resume();
      if (this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  private mutedFlag = false;
  private masterLevel = 1;

  /** Coupe ou rétablit tout le son (musiques et bruitages), sans arrêter les lectures. */
  setMuted(muted: boolean): void {
    this.mutedFlag = muted;
    this.applyMaster();
  }

  get muted(): boolean {
    return this.mutedFlag;
  }

  /** Volume général 0..1, appliqué par-dessus les volumes de canaux. */
  setMasterVolume(volume: number): void {
    this.masterLevel = Math.min(1, Math.max(0, volume));
    this.applyMaster();
  }

  get masterVolume(): number {
    return this.masterLevel;
  }

  private applyMaster(): void {
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    // Courbe quadratique : la moitié du curseur sonne comme la moitié du volume.
    this.master.gain.setValueAtTime(this.mutedFlag ? 0 : this.masterLevel ** 2, now);
  }

  async load(name: string, url: string): Promise<void> {
    const res = await fetch(url);
    const data = await res.arrayBuffer();
    this.buffers.set(name, await this.ctx.decodeAudioData(data));
  }

  private channel(id: number): Channel {
    let c = this.channels.get(id);
    if (!c) {
      const gain = this.ctx.createGain();
      gain.connect(this.master);
      c = { gain, volume: 100, enabled: true, sources: new Set(), names: new Map(), looping: null };
      this.channels.set(id, c);
    }
    return c;
  }

  private applyGain(c: Channel, seconds = 0): void {
    const target = c.enabled ? c.volume / 100 : 0;
    const now = this.ctx.currentTime;
    c.gain.gain.cancelScheduledValues(now);
    if (seconds > 0) {
      c.gain.gain.setValueAtTime(c.gain.gain.value, now);
      c.gain.gain.linearRampToValueAtTime(target, now + seconds);
    } else c.gain.gain.setValueAtTime(target, now);
  }

  /**
   * Nombre maximal de lectures simultanées d'un même bruitage (`play`). Ajout Frutiback : quand
   * beaucoup de fruits disparaissent d'un coup, leurs sons s'empilaient en un bruit désagréable.
   * Au-delà, la nouvelle lecture est ignorée. 0 = pas de limite.
   */
  maxOverlap = 2;

  private start(name: string, channelId: number, loop: boolean, limit = 0): void {
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const c = this.channel(channelId);
    if (limit > 0) {
      let n = 0;
      for (const v of c.names.values()) if (v === name) n++;
      if (n >= limit) return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    src.connect(c.gain);
    src.onended = () => {
      c.sources.delete(src);
      c.names.delete(src);
    };
    c.sources.add(src);
    c.names.set(src, name);
    src.start();
  }

  /** Bruitage ponctuel sur le canal des sons. */
  play(name: string): void {
    this.start(name, this.soundChannel, false, this.maxOverlap);
  }

  /** `stopSound(nom, canal)` d'asml : coupe les lectures de ce son sur ce canal. */
  stopSound(name: string, channel: number): void {
    const c = this.channels.get(channel);
    if (!c) return;
    for (const [src, n] of c.names) {
      if (n !== name) continue;
      src.stop();
      c.sources.delete(src);
      c.names.delete(src);
    }
  }

  playSound(name: string, channel: number): void {
    this.stop(channel);
    this.start(name, channel, false);
  }

  loop(name: string, channel: number): void {
    this.stop(channel);
    this.channel(channel).looping = name;
    this.start(name, channel, true);
  }

  isPlaying(name: string, channel: number): boolean {
    const c = this.channels.get(channel);
    return !!c && c.looping === name && c.sources.size > 0;
  }

  stop(channel: number): void {
    const c = this.channels.get(channel);
    if (!c) return;
    for (const s of c.sources) s.stop();
    c.sources.clear();
    c.names.clear();
    c.looping = null;
  }

  setVolume(channel: number, volume: number): void {
    const c = this.channel(channel);
    c.volume = volume;
    this.applyGain(c);
  }

  /**
   * `fade(from, to, durée)` : le canal `from` s'éteint pendant que `to` monte à 50 %
   * (le volume des musiques fixé au démarrage des jeux), puis `from` est coupé.
   */
  fade(from: number, to: number, seconds: number): void {
    const a = this.channel(from);
    const b = this.channel(to);
    a.volume = 0;
    b.volume = 50;
    this.applyGain(a, seconds);
    this.applyGain(b, seconds);
    window.setTimeout(() => {
      if (a.volume === 0) this.stop(from);
    }, seconds * 1000);
  }

  enable(channel: number, flag: boolean): void {
    const c = this.channel(channel);
    c.enabled = flag;
    this.applyGain(c);
  }
}

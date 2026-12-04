/** Message réseau illisible (tronqué, inconnu, mal encodé) : le serveur le refuse sans planter. */
export class ProtocolError extends Error {}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** Écrit des valeurs binaires (petit-boutiste) dans un tampon qui s'agrandit. */
export class ByteWriter {
  private buf = new Uint8Array(256);
  private view = new DataView(this.buf.buffer);
  private n = 0;

  private need(k: number): void {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + k) size *= 2;
    const b = new Uint8Array(size);
    b.set(this.buf);
    this.buf = b;
    this.view = new DataView(b.buffer);
  }

  u8(v: number): void {
    this.need(1);
    this.view.setUint8(this.n, v);
    this.n += 1;
  }

  u16(v: number): void {
    this.need(2);
    this.view.setUint16(this.n, v, true);
    this.n += 2;
  }

  u32(v: number): void {
    this.need(4);
    this.view.setUint32(this.n, v, true);
    this.n += 4;
  }

  f32(v: number): void {
    this.need(4);
    this.view.setFloat32(this.n, v, true);
    this.n += 4;
  }

  f64(v: number): void {
    this.need(8);
    this.view.setFloat64(this.n, v, true);
    this.n += 8;
  }

  bool(v: boolean): void {
    this.u8(v ? 1 : 0);
  }

  /** Chaîne UTF-8 de 255 octets au plus, précédée de sa longueur. */
  str(s: string): void {
    const b = encoder.encode(s);
    if (b.length > 255) throw new ProtocolError('chaîne trop longue');
    this.u8(b.length);
    this.need(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
  }

  /** Liste de 65 535 éléments au plus, précédée de sa longueur. */
  list<T>(items: readonly T[], write: (item: T) => void): void {
    if (items.length > 0xffff) throw new ProtocolError('liste trop longue');
    this.u16(items.length);
    for (const it of items) write(it);
  }

  bytes(): Uint8Array<ArrayBuffer> {
    return this.buf.slice(0, this.n);
  }
}

/** Relit ce qu'a écrit un ByteWriter ; toute lecture au-delà de la fin lève ProtocolError. */
export class ByteReader {
  private readonly view: DataView;
  private n = 0;

  constructor(private readonly buf: Uint8Array) {
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  private take(k: number): number {
    if (this.n + k > this.buf.length) throw new ProtocolError('message tronqué');
    const at = this.n;
    this.n += k;
    return at;
  }

  u8(): number {
    return this.view.getUint8(this.take(1));
  }

  u16(): number {
    return this.view.getUint16(this.take(2), true);
  }

  u32(): number {
    return this.view.getUint32(this.take(4), true);
  }

  f32(): number {
    return this.view.getFloat32(this.take(4), true);
  }

  f64(): number {
    return this.view.getFloat64(this.take(8), true);
  }

  bool(): boolean {
    return this.u8() !== 0;
  }

  str(): string {
    const len = this.u8();
    const at = this.take(len);
    try {
      return decoder.decode(this.buf.subarray(at, at + len));
    } catch {
      throw new ProtocolError('chaîne mal encodée');
    }
  }

  list<T>(read: () => T): T[] {
    const count = this.u16();
    const out: T[] = [];
    for (let i = 0; i < count; i++) out.push(read());
    return out;
  }

  /** Vérifie qu'il ne reste rien à lire. */
  end(): void {
    if (this.n !== this.buf.length) throw new ProtocolError('octets en trop');
  }
}

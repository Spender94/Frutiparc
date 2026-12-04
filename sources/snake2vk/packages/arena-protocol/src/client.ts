import { ByteReader, ByteWriter, ProtocolError } from './bytes';
import { type ClientMessage, CODE } from './messages';

export function encodeClient(m: ClientMessage): Uint8Array<ArrayBuffer> {
  const w = new ByteWriter();
  switch (m.t) {
    case 'hello':
      w.u8(CODE.HELLO);
      w.u16(m.version);
      w.str(m.pseudo);
      break;
    case 'input':
      w.u8(CODE.INPUT);
      w.u32(m.seq);
      // Un octet : virage (0..2) sur les bits 0-1, accélérer bit 2, poser la bombe bit 3.
      w.u8(m.turn + 1 + (m.boost ? 4 : 0) + (m.drop ? 8 : 0));
      break;
    case 'respawn':
      w.u8(CODE.RESPAWN);
      break;
  }
  return w.bytes();
}

export function decodeClient(b: Uint8Array): ClientMessage {
  const r = new ByteReader(b);
  let m: ClientMessage;
  switch (r.u8()) {
    case CODE.HELLO:
      m = { t: 'hello', version: r.u16(), pseudo: r.str() };
      break;
    case CODE.INPUT: {
      const seq = r.u32();
      const bits = r.u8();
      const turn = (bits & 3) - 1;
      if (turn > 1 || bits > 15) throw new ProtocolError('touches invalides');
      m = { t: 'input', seq, turn: turn as -1 | 0 | 1, boost: (bits & 4) !== 0, drop: (bits & 8) !== 0 };
      break;
    }
    case CODE.RESPAWN:
      m = { t: 'respawn' };
      break;
    default:
      throw new ProtocolError('type inconnu');
  }
  r.end();
  return m;
}

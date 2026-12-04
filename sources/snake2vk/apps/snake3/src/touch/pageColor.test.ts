import { describe, expect, it } from 'vitest';
import { cssColor, inkFor, pageColor } from './pageColor';

describe('pageColor', () => {
  it('vert d’origine sans événement', () => {
    expect(pageColor(null)).toBe(0x83ca22);
  });

  it('couleur de page de l’événement, sinon celle de son cadre', () => {
    expect(pageColor({ page: 0x2c1e4c, frame: 0x111111 })).toBe(0x2c1e4c);
    expect(pageColor({ page: null, frame: 0x2c1e4c })).toBe(0x2c1e4c);
    expect(pageColor({ page: null, frame: null })).toBe(0x83ca22);
  });

  it('texte clair sur fond sombre, foncé sur fond clair', () => {
    expect(inkFor(0x2c1e4c)).toBe('#f4ecff');
    expect(inkFor(0x83ca22)).toBe('#1f3a05');
  });

  it('format CSS', () => {
    expect(cssColor(0x2c1e4c)).toBe('#2c1e4c');
    expect(cssColor(0x0000ff)).toBe('#0000ff');
  });
});

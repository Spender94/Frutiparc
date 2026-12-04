import { afterEach, describe, expect, it, vi } from 'vitest';
import { arenaHelp, CREDITS, touchHelp } from './arenaHelp';

describe('arenaHelp', () => {
  it('explique commandes, règles et bonus, sans section d’événement en jeu normal', () => {
    const h = arenaHelp(null);
    expect(h.left.map((s) => s.title)).toEqual(['Commandes', 'Bonus']);
    expect(h.right.map((s) => s.title)).toEqual(['Règles']);
    expect(h.left[1]!.items).toHaveLength(10);
  });

  it('retour au menu par Q : M est réservée au son', () => {
    for (const online of [false, true]) {
      const commands = arenaHelp(null, online).left[0]!.items.join(' ');
      expect(commands).toContain('Q : retour au menu');
      expect(commands).not.toMatch(/\bM\b/);
    }
  });

  it('ajoute ce que l’événement change dans l’arène', () => {
    const h = arenaHelp({ name: 'Halloween', help: { intro: '', common: [], easy: [], hard: [], arena: ['Orage.'] } });
    expect(h.right.at(-1)).toEqual({ title: 'Halloween', items: ['Orage.'] });
  });
});

describe('aide tactile', () => {
  it('Arène : décrit le joystick et les boutons, plus les touches', () => {
    const items = arenaHelp(null, true, true).left[0]!.items.join(' ');
    expect(items).toContain('Joystick');
    expect(items).not.toContain('←');
    expect(items).not.toContain('Échap');
  });

  it('Challenge : commandes tactiles et mentions', () => {
    const page = touchHelp();
    expect(page.left[0]!.items.join(' ')).toContain('Joystick');
    expect(page.right.at(-1)!.items).toEqual(CREDITS);
  });

  describe('hébergé par une plateforme', () => {
    afterEach(() => vi.unstubAllGlobals());
    it('aucune mention dans l’aide tactile', () => {
      vi.stubGlobal('document', { documentElement: { classList: { contains: (c: string) => c === 'embed' } } });
      const page = touchHelp();
      expect(page.right.some((s) => s.title === 'À propos')).toBe(false);
      expect(JSON.stringify(page)).not.toContain('Kobbs');
    });
  });
});

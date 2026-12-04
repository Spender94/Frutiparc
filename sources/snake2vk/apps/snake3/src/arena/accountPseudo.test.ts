import { describe, expect, it } from 'vitest';
import { accountPseudo } from './accountPseudo';

describe('accountPseudo', () => {
  it('un nom de compte valide devient le pseudo tel quel', () => {
    expect(accountPseudo('Kobbs')).toBe('Kobbs');
    expect(accountPseudo('  Léa_9 ')).toBe('Léa_9');
  });
  it('retire les caractères que l’Arène refuse (point, @, etc.)', () => {
    expect(accountPseudo('jean.dupont')).toBe('jeandupont');
    expect(accountPseudo('kobbs@frutiparc')).toBe('kobbsfrutiparc');
  });
  it('coupe à 16 caractères', () => {
    expect(accountPseudo('a-tres-long-nom-de-compte')).toBe('a-tres-long-nom-');
    expect([...(accountPseudo('é'.repeat(30)) ?? '')]).toHaveLength(16);
  });
  it('renvoie null quand il ne reste pas de quoi faire un pseudo (le jeu le demandera alors)', () => {
    expect(accountPseudo('ab')).toBeNull();
    expect(accountPseudo('!!!')).toBeNull();
    expect(accountPseudo('')).toBeNull();
    expect(accountPseudo(null)).toBeNull();
    expect(accountPseudo(undefined)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { centeredLayout, OFFLINE_NOTICE } from './offlineNotice';

describe('OFFLINE_NOTICE', () => {
  it('dit qu’on joue contre des bots dans cette partie', () => {
    expect(OFFLINE_NOTICE).toContain('Vous allez jouer contre des bots dans cette partie');
  });
  it('annonce que le mode sera bientôt en ligne, sans parler de déploiement', () => {
    expect(OFFLINE_NOTICE).toMatch(/bientôt\sen\sligne/);
    expect(OFFLINE_NOTICE).not.toMatch(/déploy/);
  });
});

describe('centeredLayout', () => {
  it('centre le bloc texte + espace + bouton sur le centre du panneau', () => {
    const { textY, buttonY } = centeredLayout(60, 20, 38);
    const top = textY - 60 / 2;
    const bottom = buttonY + 38 / 2;
    expect(top + bottom).toBeCloseTo(0);
    expect(buttonY - 38 / 2 - (textY + 60 / 2)).toBeCloseTo(20);
  });
  it('un texte plus haut descend le bouton, sans bouger le centre du bloc', () => {
    const a = centeredLayout(40, 20, 38);
    const b = centeredLayout(100, 20, 38);
    expect(b.buttonY).toBeGreaterThan(a.buttonY);
    const centre = (l: { textY: number; buttonY: number }, h: number) => (l.textY - h / 2 + l.buttonY + 19) / 2;
    expect(centre(a, 40)).toBeCloseTo(0);
    expect(centre(b, 100)).toBeCloseTo(0);
  });
  it('suit le centre du panneau quand il est décalé', () => {
    const { textY } = centeredLayout(60, 20, 38, -8);
    expect(textY).toBeCloseTo(centeredLayout(60, 20, 38).textY - 8);
  });
});

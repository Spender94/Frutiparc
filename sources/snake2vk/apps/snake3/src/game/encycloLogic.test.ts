import { describe, expect, it } from 'vitest';
import { COLLECTION, encycloStats, FLIP_START, fruitIdOfPage, fruitPage, pageImage, stepFlip, summaryText } from './encycloLogic';

const never = () => 5;

describe('pages', () => {
  it('couverture, dos, sommaire, puis gabarits gauche et droit', () => {
    expect([0, 1, 2].map((c) => pageImage(c, 'left'))).toEqual([3, 5, 4]);
    expect(pageImage(3, 'left')).toBe(1);
    expect(pageImage(4, 'right')).toBe(2);
  });

  it('un fruit par page, et les pourris sautent 20 numéros', () => {
    expect(fruitIdOfPage(3)).toBe(1);
    expect(fruitIdOfPage(302)).toBe(300);
    expect(fruitIdOfPage(303)).toBe(321);
    expect(fruitIdOfPage(3 + COLLECTION - 1)).toBe(342);
  });

  it('un fruit jamais ramassé : silhouette, nom inconnu, valeur cachée', () => {
    const p = fruitPage(3, {}, never);
    expect(p).toMatchObject({ silhouette: true, name: ' Inconnu ', count: 'Aucun ', value: '? ', folio: 1 });
  });

  it('une fois sur mille, la valeur cachée devient « Devine »', () => {
    expect(fruitPage(3, {}, () => 0).value).toBe('Devine ');
  });

  it('le nom se révèle au dixième exemplaire, la valeur et le compte dès le premier', () => {
    expect(fruitPage(3, { 1: 1 }, never)).toMatchObject({ silhouette: false, name: 'Analyse en cours...', count: '1', value: '5' });
    expect(fruitPage(3, { 1: 9 }, never).name).toBe('Analyse en cours...');
    const connu = fruitPage(3, { 1: 10 }, never);
    expect(connu.name).not.toMatch(/Analyse|Inconnu/);
    expect(connu.count).toBe('10');
  });
});

describe('sommaire', () => {
  it('compte fruits, espèces, noms connus et plus gros gain', () => {
    const s = encycloStats({ 1: 10, 2: 3, 40: 1, 5: 0 });
    expect(s).toEqual({ totalFruits: 14, species: 3, names: 1, bestPoints: 200 });
    const t = summaryText(s);
    expect(t).toContain('Vous avez rammassé 14 fruits.');
    expect(t).toContain(`Vous avez 3 fruits sur une collection\nde ${COLLECTION} au total.`);
    expect(t).toContain('de 1 fruits (0% découverts).');
    expect(t).toContain('rapporté 200 points.');
  });
});

describe('feuilletage', () => {
  const droite = { left: false, right: true };
  const gauche = { left: true, right: false };
  const rien = { left: false, right: false };

  it('au repos, la page retombe à gauche', () => {
    let s = FLIP_START;
    for (let i = 0; i < 200; i++) s = stepFlip(s, rien, 1).state;
    expect(s).toEqual({ page: 0, rotation: 90, speed: 0 });
  });

  it('droite : la page se soulève et le son de page ne joue qu’au départ', () => {
    const a = stepFlip(FLIP_START, droite, 1);
    expect(a.pageSound).toBe(true);
    expect(a.state.rotation).toBeLessThan(90);
    expect(stepFlip(a.state, droite, 1).pageSound).toBe(false);
  });

  it('assez longtemps vers la droite : on passe aux deux pages suivantes', () => {
    let s = FLIP_START;
    for (let i = 0; i < 80 && s.page === 0; i++) s = stepFlip(s, droite, 1).state;
    expect(s.page).toBe(2);
    expect(s.rotation).toBeGreaterThan(0);
  });

  it('on ne recule pas avant la couverture', () => {
    let s = FLIP_START;
    for (let i = 0; i < 40; i++) s = stepFlip(s, gauche, 1).state;
    expect(s).toEqual({ page: 0, rotation: 90, speed: 0 });
    expect(stepFlip(FLIP_START, gauche, 1).pageSound).toBe(false);
  });

  it('on ne dépasse pas la dernière page', () => {
    let s = { page: COLLECTION, rotation: 5, speed: 0 };
    for (let i = 0; i < 40; i++) s = stepFlip(s, droite, 1).state;
    expect(s.page).toBe(COLLECTION);
    expect(s.rotation).toBe(0);
  });
});

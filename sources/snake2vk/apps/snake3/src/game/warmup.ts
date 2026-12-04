import { ColorMatrixFilter, Container, RenderTexture, Sprite, Texture, type Renderer, type TextureSource, type Ticker } from 'pixi.js';

/**
 * Envoi des images à la carte graphique pendant le menu (ajout Frutiback).
 *
 * Une image n'y part qu'à son premier affichage : à l'ouverture d'une partie ou de l'Arène,
 * toutes les nouvelles (fruits, bonus, terrain… l'atlas des fruits pèse 64 Mo une fois décodé)
 * partaient dans la même image, avec la compilation des effets : un à-coup de 70 à 300 ms,
 * plus sur un petit PC ou un téléphone. On les dessine ici, une par image, hors écran, tant
 * qu'on est sur le menu.
 */
export function warmUp(renderer: Renderer, ticker: Ticker, sources: TextureSource[]): void {
  const target = RenderTexture.create({ width: 4, height: 4 });
  const probe = new Sprite(Texture.EMPTY);
  probe.setSize(4, 4);
  const stage = new Container();
  stage.addChild(probe);
  const queue = sources.filter((s) => !s.destroyed);
  let filtered = false;
  const step = () => {
    const source = queue.shift();
    if (source) {
      if (!source.destroyed) {
        probe.texture = new Texture({ source });
        probe.setSize(4, 4);
        renderer.render({ container: stage, target, clear: true });
      }
      return;
    }
    if (!filtered) {
      // Les teintes (têtes de l'Arène, panneaux, nuit) : leur programme est compilé ici.
      filtered = true;
      probe.filters = [new ColorMatrixFilter()];
      renderer.render({ container: stage, target, clear: true });
      return;
    }
    ticker.remove(step);
    stage.destroy({ children: true });
    target.destroy(true);
  };
  ticker.add(step);
}

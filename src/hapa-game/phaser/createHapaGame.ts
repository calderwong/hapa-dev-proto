import Phaser from 'phaser';
import { overworldSize } from '../simulation/state';
import type { HapaSceneBridge } from './scenes/OverworldScene';
import { OverworldScene } from './scenes/OverworldScene';

export const createHapaPhaserGame = (parent: HTMLElement, bridge: HapaSceneBridge) => {
  parent.replaceChildren();
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: overworldSize.width * overworldSize.tile,
    height: overworldSize.height * overworldSize.tile,
    backgroundColor: '#07111f',
    pixelArt: false,
    antialias: true,
    scene: [],
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    dom: {
      createContainer: false,
    },
    callbacks: {
      postBoot: (game) => {
        game.scene.add('hapa-overworld', OverworldScene, true, { bridge });
      },
    },
  });
};

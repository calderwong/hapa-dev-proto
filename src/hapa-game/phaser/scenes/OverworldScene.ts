import Phaser from 'phaser';
import { cardPower, getDuelOpponentCard, overworldSize } from '../../simulation/state';
import type { HapaGameAction, HapaGameCard, HapaGameState } from '../../simulation/types';

export interface HapaSceneBridge {
  getState: () => HapaGameState;
  dispatch: (action: HapaGameAction) => void;
}

const TILE = overworldSize.tile;

export class OverworldScene extends Phaser.Scene {
  private bridge!: HapaSceneBridge;
  private terrain?: Phaser.GameObjects.Graphics;
  private actors?: Phaser.GameObjects.Container;
  private cards?: Phaser.GameObjects.Container;
  private keys?: Record<string, Phaser.Input.Keyboard.Key>;
  private lastMoveAt = 0;
  private loadingTextures = new Set<string>();

  constructor() {
    super('hapa-overworld');
  }

  init(data: { bridge: HapaSceneBridge }) {
    this.bridge = data.bridge;
  }

  create() {
    this.cameras.main.setBackgroundColor('#07111f');
    this.cameras.main.setBounds(0, 0, overworldSize.width * TILE, overworldSize.height * TILE);
    this.keys = this.input.keyboard?.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,L') as Record<string, Phaser.Input.Keyboard.Key>;
    this.game.events.on('hapa-state', this.renderState, this);
    this.preloadCardTextures(this.bridge.getState());
    this.renderState(this.bridge.getState());
    this.input.on('pointerdown', this.handlePointer, this);
  }

  update(time: number) {
    if (!this.keys || time - this.lastMoveAt < 145) return;
    const left = this.keys.A?.isDown || this.keys.LEFT?.isDown;
    const right = this.keys.D?.isDown || this.keys.RIGHT?.isDown;
    const up = this.keys.W?.isDown || this.keys.UP?.isDown;
    const down = this.keys.S?.isDown || this.keys.DOWN?.isDown;
    if (left || right || up || down) {
      this.lastMoveAt = time;
      this.bridge.dispatch({ type: 'MOVE_PLAYER', dx: left ? -1 : right ? 1 : 0, dy: up ? -1 : down ? 1 : 0 });
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) {
      const state = this.bridge.getState();
      if (state.activeNpcId) this.bridge.dispatch({ type: 'START_DUEL', npcId: state.activeNpcId });
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.L)) {
      this.bridge.dispatch({ type: 'SET_MODE', mode: 'library' });
    }
  }

  shutdown() {
    this.game.events.off('hapa-state', this.renderState, this);
    this.input.off('pointerdown', this.handlePointer, this);
  }

  private preloadCardTextures(state: HapaGameState) {
    const cards = state.cards.filter((card) => card.imageUrl && !this.textures.exists(card.textureKey) && !this.loadingTextures.has(card.textureKey)).slice(0, 28);
    if (cards.length === 0) return;
    for (const card of cards) {
      this.loadingTextures.add(card.textureKey);
      this.load.image(card.textureKey, card.imageUrl);
    }
    this.load.once('complete', () => {
      for (const card of cards) this.loadingTextures.delete(card.textureKey);
      this.renderState(this.bridge.getState());
    });
    if (!this.load.isLoading()) this.load.start();
  }

  private renderState(state: HapaGameState) {
    this.preloadCardTextures(state);
    this.terrain?.destroy();
    this.actors?.destroy();
    this.cards?.destroy();
    this.terrain = this.add.graphics();
    this.actors = this.add.container(0, 0);
    this.cards = this.add.container(0, 0);
    this.drawTerrain();
    this.drawMapLabels(state);
    this.drawNpcs(state);
    this.drawPlayer(state);
    this.drawDuelBackdrop(state);
  }

  private drawTerrain() {
    const g = this.terrain!;
    const width = overworldSize.width * TILE;
    const height = overworldSize.height * TILE;
    g.fillStyle(0x0d1b2a, 1).fillRect(0, 0, width, height);

    for (let y = 0; y < overworldSize.height; y += 1) {
      for (let x = 0; x < overworldSize.width; x += 1) {
        const px = x * TILE;
        const py = y * TILE;
        const edge = x === 0 || y === 0 || x === overworldSize.width - 1 || y === overworldSize.height - 1;
        const road = y === 5 || x === 8 || (x > 11 && y === 9);
        g.fillStyle(edge ? 0x12223a : road ? 0x273a43 : 0x123321, 1).fillRect(px, py, TILE - 1, TILE - 1);
        if (!edge && !road && (x + y) % 4 === 0) {
          g.fillStyle(0x1f6f4a, 0.42).fillCircle(px + 34, py + 18, 4);
        }
      }
    }

    g.lineStyle(2, 0x1da1a8, 0.35).strokeRoundedRect(TILE, TILE, width - TILE * 2, height - TILE * 2, 14);
    g.fillStyle(0x102b42, 0.88).fillRoundedRect(TILE * 11, TILE * 1.25, TILE * 5.2, TILE * 2.3, 16);
    g.lineStyle(1, 0x67e8f9, 0.45).strokeRoundedRect(TILE * 11, TILE * 1.25, TILE * 5.2, TILE * 2.3, 16);
    g.fillStyle(0x1d4ed8, 0.35).fillRoundedRect(TILE * 2, TILE * 8.9, TILE * 4, TILE * 1.5, 10);
  }

  private drawMapLabels(state: HapaGameState) {
    const board = this.add.container(TILE * 1.3, TILE * 1.25);
    const bg = this.add.rectangle(0, 0, 210, 74, 0x020617, 0.7).setOrigin(0, 0).setStrokeStyle(1, 0x38bdf8, 0.35);
    const title = this.add.text(12, 10, 'Crossroads League', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#e0f2fe',
    });
    const progress = this.add.text(12, 34, `${state.collection.length}/${state.cards.length} cards  ${state.badges.length}/${state.npcs.length} badges`, {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#94a3b8',
    });
    board.add([bg, title, progress]);
    this.actors?.add(board);
  }

  private drawNpcs(state: HapaGameState) {
    for (const npc of state.npcs) {
      const x = npc.x * TILE + TILE / 2;
      const y = npc.y * TILE + TILE / 2;
      const active = state.activeNpcId === npc.id;
      const ring = this.add.circle(x, y, active ? 27 : 21, active ? 0xffffff : npc.tint, active ? 0.22 : 0.12);
      const range = this.add.circle(x, y, TILE * 1.06, npc.tint, active ? 0.08 : 0.035).setStrokeStyle(1, npc.tint, active ? 0.42 : 0.18);
      const body = this.add.circle(x, y, npc.defeated ? 10 : 14, npc.defeated ? 0x334155 : npc.tint, npc.defeated ? 0.9 : 1);
      const badge = this.add.rectangle(x + 17, y - 15, 16, 10, npc.defeated ? 0x22c55e : 0x020617, 0.95).setStrokeStyle(1, npc.tint, 0.75);
      const label = this.add.text(x, y + 24, npc.name.split(' ')[0], {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: active ? '#e0f2fe' : npc.defeated ? '#64748b' : '#9ca3af',
      }).setOrigin(0.5, 0);
      const rank = this.add.text(x + 17, y - 19, String(npc.rank), {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#f8fafc',
      }).setOrigin(0.5, 0);
      this.actors?.add([range, ring, body, badge, rank, label]);
    }
  }

  private drawPlayer(state: HapaGameState) {
    const x = state.player.x * TILE + TILE / 2;
    const y = state.player.y * TILE + TILE / 2;
    const shadow = this.add.ellipse(x, y + 16, 30, 10, 0x000000, 0.3);
    const body = this.add.circle(x, y, 14, 0x38bdf8, 1);
    const core = this.add.circle(x, y - 3, 7, 0xffffff, 0.9);
    const pointer = this.add.triangle(
      x + (state.player.facing === 'right' ? 20 : state.player.facing === 'left' ? -20 : 0),
      y + (state.player.facing === 'down' ? 22 : state.player.facing === 'up' ? -22 : 0),
      0,
      -6,
      10,
      8,
      -10,
      8,
      0x7dd3fc,
      0.9,
    );
    pointer.rotation = state.player.facing === 'right' ? Math.PI / 2 : state.player.facing === 'left' ? -Math.PI / 2 : state.player.facing === 'up' ? Math.PI : 0;
    this.actors?.add([shadow, body, core, pointer]);
    this.cameras.main.centerOn(x, y);
  }

  private drawDuelBackdrop(state: HapaGameState) {
    if (state.mode !== 'duel' || !state.duel) return;
    const opponentCard = getDuelOpponentCard(state);
    const playerCard = state.cards.find((card) => card.id === state.duel?.selectedCardId);
    const g = this.add.graphics();
    g.fillStyle(0x020617, 0.88).fillRoundedRect(TILE * 2, TILE * 1.65, TILE * 14, TILE * 8.7, 24);
    g.lineStyle(2, 0xfacc15, 0.58).strokeRoundedRect(TILE * 2, TILE * 1.65, TILE * 14, TILE * 8.7, 24);
    this.cards?.add(g);

    const header = this.add.text(TILE * 9, TILE * 2.05, `${state.duel.opponentName}  ${state.duel.playerScore}-${state.duel.opponentScore}`, {
      fontFamily: 'monospace',
      fontSize: '15px',
      color: '#f8fafc',
      align: 'center',
    }).setOrigin(0.5, 0);
    this.cards?.add(header);

    const lastRound = state.duel.rounds[state.duel.rounds.length - 1];
    if (lastRound) {
      const recap = this.add.text(TILE * 9, TILE * 2.55, lastRound.message, {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: lastRound.winner === 'player' ? '#67e8f9' : lastRound.winner === 'opponent' ? '#fb7185' : '#e5e7eb',
        align: 'center',
      }).setOrigin(0.5, 0);
      this.cards?.add(recap);
    }

    if (playerCard) this.drawCardToken(playerCard, TILE * 6.6, TILE * 6.85, 0x38bdf8, true);
    if (opponentCard) this.drawCardToken(opponentCard, TILE * 11.4, TILE * 4.15, 0xf97316, true);

    const lane = this.add.line(TILE * 9, TILE * 5.5, -120, 0, 120, 0, 0xfacc15, 0.6).setLineWidth(3, 3);
    const vs = this.add.text(TILE * 9, TILE * 5.25, 'VS', {
      fontFamily: 'monospace',
      fontSize: '18px',
      color: '#facc15',
    }).setOrigin(0.5, 0.5);
    this.cards?.add([lane, vs]);

    const displayCards = [
      ...state.duel.playerHand.slice(0, 3),
      ...state.duel.opponentHand.slice(0, 3),
    ].map((id) => state.cards.find((card) => card.id === id)).filter((card): card is HapaGameCard => Boolean(card));

    displayCards.forEach((card, index) => {
      const x = TILE * (3.7 + index * 1.15);
      const y = index < 3 ? TILE * 8.75 : TILE * 3.45;
      this.drawCardToken(card, x, y, index < 3 ? 0x38bdf8 : 0xf97316, false);
    });
  }

  private drawCardToken(card: HapaGameCard, x: number, y: number, tint: number, large: boolean) {
    const holder = this.add.container(x, y);
    const width = large ? 108 : 62;
    const height = large ? 144 : 86;
    const imageSize = large ? 92 : 50;
    const bg = this.add.rectangle(0, 0, width, height, 0x111827, 0.94).setStrokeStyle(2, tint, 0.8);
    holder.add(bg);
    if (this.textures.exists(card.textureKey)) {
      const sprite = this.add.image(0, large ? -20 : -10, card.textureKey).setDisplaySize(imageSize, imageSize);
      holder.add(sprite);
    } else {
      holder.add(this.add.rectangle(0, large ? -20 : -10, imageSize, imageSize, tint, 0.18).setStrokeStyle(1, tint, 0.55));
    }
    holder.add(this.add.text(0, large ? 48 : 27, card.name.slice(0, large ? 18 : 11), {
      fontFamily: 'monospace',
      fontSize: large ? '10px' : '8px',
      color: '#e5e7eb',
      align: 'center',
      wordWrap: { width: width - 14 },
    }).setOrigin(0.5, 0));
    holder.add(this.add.text(0, -height / 2 + 11, `${card.attack}/${card.guard}/${card.spark}`, {
      fontFamily: 'monospace',
      fontSize: large ? '11px' : '9px',
      color: '#f8fafc',
    }).setOrigin(0.5));
    holder.add(this.add.text(0, height / 2 - 14, `PWR ${cardPower(card)}`, {
      fontFamily: 'monospace',
      fontSize: large ? '10px' : '8px',
      color: '#94a3b8',
    }).setOrigin(0.5));
    this.cards?.add(holder);
  }

  private handlePointer(pointer: Phaser.Input.Pointer) {
    const state = this.bridge.getState();
    const tx = Math.floor(pointer.worldX / TILE);
    const ty = Math.floor(pointer.worldY / TILE);
    const npc = state.npcs.find((item) => item.x === tx && item.y === ty);
    if (npc) this.bridge.dispatch({ type: 'START_DUEL', npcId: npc.id });
  }
}

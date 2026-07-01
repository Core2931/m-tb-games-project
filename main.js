// 8-bit Turn-Based Battle — Phaser 3 prototype
// Flow: enter stage -> pick action -> enemy retaliates -> stage clear -> next stage

const W = 480;
const H = 400;

// ---- Player state (persists across stages via localStorage) ----
const SAVE_KEY = 'turn_battle_save';

function loadSave() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) {
    try { return JSON.parse(raw); } catch (e) { /* corrupt save -> reset */ }
  }
  return { stage: 1, maxHp: 30, atk: 8, level: 1 };
}

function writeSave(save) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
}

// ---- Colors (retro palette) ----
const C = {
  bg: 0x0d0d1a,
  player: 0x4fc3f7,
  enemy: 0xef5350,
  hpBack: 0x333344,
  hpFill: 0x66bb6a,
  hpFillLow: 0xef5350,
  panel: 0x1a1a2e,
  panelHi: 0x2d2d44,
};

class BattleScene extends Phaser.Scene {
  constructor() { super('battle'); }

  create() {
    this.save = loadSave();

    // Player runtime stats
    this.pMaxHp = this.save.maxHp;
    this.pHp = this.pMaxHp;
    this.pAtk = this.save.atk;
    this.defending = false;
    this.skillCd = 0; // stages between skill uses handled per-turn

    this.stage = this.save.stage;
    this.busy = false;

    this.buildStage();
    this.drawUI();
    this.setState('player');
  }

  // ---- Stage setup: enemy scales with stage number ----
  buildStage() {
    this.eMaxHp = 20 + (this.stage - 1) * 12;
    this.eHp = this.eMaxHp;
    this.eAtk = 5 + (this.stage - 1) * 3;
  }

  drawUI() {
    this.cameras.main.setBackgroundColor(C.bg);

    // Stage title
    this.stageText = this.add.text(W / 2, 16, `STAGE ${this.stage}`, {
      fontFamily: 'monospace', fontSize: '20px', color: '#ffd54f',
    }).setOrigin(0.5);

    // Player sprite (blocky 8-bit avatar)
    this.playerRect = this.add.rectangle(110, 170, 56, 56, C.player);
    this.add.text(110, 210, 'YOU', { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff' }).setOrigin(0.5);

    // Enemy sprite
    this.enemyRect = this.add.rectangle(370, 170, 56, 56, C.enemy);
    this.add.text(370, 210, 'FOE', { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff' }).setOrigin(0.5);

    // HP bars
    this.makeHpBar('player', 60, 240);
    this.makeHpBar('enemy', 320, 240);
    this.refreshHp();

    // Message log
    this.msg = this.add.text(W / 2, 285, '', {
      fontFamily: 'monospace', fontSize: '13px', color: '#e0e0e0', align: 'center',
    }).setOrigin(0.5);

    // Action buttons
    this.buttons = [];
    this.makeButton('ATTACK', 90, 340, () => this.playerAttack());
    this.makeButton('DEFEND', 240, 340, () => this.playerDefend());
    this.makeButton('SKILL', 390, 340, () => this.playerSkill());
  }

  makeHpBar(who, x, y) {
    const back = this.add.rectangle(x, y, 100, 12, C.hpBack).setOrigin(0, 0.5);
    const fill = this.add.rectangle(x, y, 100, 12, C.hpFill).setOrigin(0, 0.5);
    const txt = this.add.text(x, y - 18, '', { fontFamily: 'monospace', fontSize: '11px', color: '#ffffff' });
    if (who === 'player') { this.pBar = fill; this.pBarTxt = txt; }
    else { this.eBar = fill; this.eBarTxt = txt; }
  }

  refreshHp() {
    const pPct = Math.max(0, this.pHp) / this.pMaxHp;
    const ePct = Math.max(0, this.eHp) / this.eMaxHp;
    this.pBar.width = 100 * pPct;
    this.eBar.width = 100 * ePct;
    this.pBar.fillColor = pPct < 0.3 ? C.hpFillLow : C.hpFill;
    this.eBar.fillColor = ePct < 0.3 ? C.hpFillLow : C.hpFill;
    this.pBarTxt.setText(`HP ${Math.max(0, this.pHp)}/${this.pMaxHp}`);
    this.eBarTxt.setText(`HP ${Math.max(0, this.eHp)}/${this.eMaxHp}`);
  }

  makeButton(label, x, y, cb) {
    const bg = this.add.rectangle(x, y, 130, 34, C.panelHi)
      .setStrokeStyle(2, 0x555577)
      .setInteractive({ useHandCursor: true });
    const txt = this.add.text(x, y, label, {
      fontFamily: 'monospace', fontSize: '14px', color: '#ffffff',
    }).setOrigin(0.5);
    bg.on('pointerover', () => bg.setFillStyle(0x3d3d5c));
    bg.on('pointerout', () => bg.setFillStyle(C.panelHi));
    bg.on('pointerdown', () => { if (!this.busy && this.state === 'player') cb(); });
    this.buttons.push({ bg, txt });
  }

  setState(s) {
    this.state = s;
    const active = s === 'player';
    this.buttons.forEach(b => {
      b.bg.setAlpha(active ? 1 : 0.4);
    });
    if (active) this.setMsg('Your turn — pick an action');
  }

  setMsg(t) { this.msg.setText(t); }

  // ---- Floating damage number ----
  popDamage(target, amount, color) {
    const rect = target === 'enemy' ? this.enemyRect : this.playerRect;
    const t = this.add.text(rect.x, rect.y - 30, `-${amount}`, {
      fontFamily: 'monospace', fontSize: '18px', color,
    }).setOrigin(0.5);
    this.tweens.add({ targets: t, y: t.y - 30, alpha: 0, duration: 600, onComplete: () => t.destroy() });
    // shake
    this.tweens.add({ targets: rect, x: rect.x + 6, duration: 40, yoyo: true, repeat: 3 });
  }

  rollDamage(base) {
    // +/- 20% variance, 15% crit x2
    const crit = Math.random() < 0.15;
    let dmg = Math.round(base * (0.8 + Math.random() * 0.4));
    if (crit) dmg *= 2;
    return { dmg, crit };
  }

  // ---- Player actions ----
  playerAttack() {
    this.busy = true;
    const { dmg, crit } = this.rollDamage(this.pAtk);
    this.eHp -= dmg;
    this.popDamage('enemy', dmg, crit ? '#ffd54f' : '#ffffff');
    this.setMsg(crit ? `CRITICAL! ${dmg} damage!` : `You hit for ${dmg}`);
    this.refreshHp();
    this.afterPlayer();
  }

  playerDefend() {
    this.busy = true;
    this.defending = true;
    this.setMsg('You brace for impact (damage halved)');
    this.afterPlayer();
  }

  playerSkill() {
    if (this.skillCd > 0) {
      this.setMsg(`Skill on cooldown (${this.skillCd})`);
      return;
    }
    this.busy = true;
    this.skillCd = 3;
    const { dmg } = this.rollDamage(this.pAtk * 2.2);
    this.eHp -= dmg;
    this.popDamage('enemy', dmg, '#ba68c8');
    this.setMsg(`POWER STRIKE! ${dmg} damage!`);
    this.refreshHp();
    this.afterPlayer();
  }

  afterPlayer() {
    if (this.eHp <= 0) { this.time.delayedCall(500, () => this.stageClear()); return; }
    this.setState('enemy');
    this.time.delayedCall(700, () => this.enemyTurn());
  }

  // ---- Enemy turn ----
  enemyTurn() {
    let { dmg } = this.rollDamage(this.eAtk);
    if (this.defending) dmg = Math.round(dmg / 2);
    this.pHp -= dmg;
    this.popDamage('player', dmg, '#ffffff');
    this.setMsg(`Enemy hits for ${dmg}${this.defending ? ' (blocked)' : ''}`);
    this.defending = false;
    if (this.skillCd > 0) this.skillCd--;
    this.refreshHp();

    if (this.pHp <= 0) { this.time.delayedCall(500, () => this.gameOver()); return; }
    this.time.delayedCall(700, () => { this.busy = false; this.setState('player'); });
  }

  // ---- Outcomes ----
  stageClear() {
    this.busy = true;
    this.setState('enemy');
    // Level up rewards
    this.pMaxHp += 5;
    this.pAtk += 2;
    this.stage += 1;
    writeSave({ stage: this.stage, maxHp: this.pMaxHp, atk: this.pAtk, level: (this.save.level || 1) + 1 });
    this.setMsg('STAGE CLEAR! +5 HP  +2 ATK');
    this.enemyRect.setVisible(false);
    this.time.delayedCall(1200, () => this.scene.restart());
  }

  gameOver() {
    this.busy = true;
    this.setState('enemy');
    this.setMsg('YOU DIED — click to retry from Stage 1');
    localStorage.removeItem(SAVE_KEY);
    this.input.once('pointerdown', () => this.scene.restart());
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  width: W,
  height: H,
  parent: 'game',
  pixelArt: true,
  scene: [BattleScene],
});

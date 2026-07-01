# 8-bit Turn Battle

A tiny turn-based battle game prototype built with [Phaser 3](https://phaser.io/).
Fight enemies stage by stage — each stage the foe gets tougher and you grow stronger.

## Play

Open `index.html` directly, or serve it locally:

```bash
# Python
python -m http.server 8000

# Node
npx serve

# PHP
php -S localhost:8000
```

Then open http://localhost:8000

## Actions

| Action | Effect |
|---|---|
| **ATTACK** | Normal hit (15% crit for 2x damage) |
| **DEFEND** | Halve incoming damage next turn |
| **SKILL** | Power Strike — 2.2x damage, 3-turn cooldown |

## Progression

- Clear a stage → enemy scales up (HP +12, ATK +3 per stage)
- On clear you gain +5 HP and +2 ATK
- Progress is saved in `localStorage`; dying resets to Stage 1

## Tech

- Phaser 3 (loaded via CDN)
- Plain HTML + JS, no build step

# Thornwall Defense

[![competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gshop0164-commits/tactics-14dec-d-thornwall/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gshop0164-commits/tactics-14dec-d-thornwall/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

Turn-based tower defense with a hero. The blight marches a winding path to your
gate in eight waves; every End Turn your towers fire, then the blight advances.

- **Four towers:** Thorn Spire (fast), Frost Bloom (slow), Acorn Mortar
  (3×3 splash, no point-blank), Sun Lance (pierces armour).
- **Upgrade to level 3** (+damage, +range at Lv2, thorn double-fires at Lv3)
  or sell for 70%. Build mid-wave if you have the gold.
- **The Warden** is a hero unit: move 3, strike at range 2, body-block the
  path (they bite back), and unleash Thorn Nova every three rounds.
- Runners, spore swarms, armoured Barkbacks and the Rot Ogre finale.
  Kills pay gold, wave clears pay a bonus **plus 10% interest** on savings.
- Range previews, wave progress, field log. Mouse + keyboard (1–4 / Space / N / R / H).

## Play

```sh
node serve.ts        # http://localhost:8080
```

Or open `game/index.html` — plain static files, no build, no network.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Original code, art and names.

// Thornwall Defense — turn-based tower defense with a hero.
// The blight marches a winding path to your gate in eight waves. Between and
// during waves you spend gold on four tower kinds (thorn, frost, mortar, sun),
// upgrade or sell them, and command the Warden — a hero who moves, strikes and
// unleashes a thorn nova each round. Every End Turn: towers fire, then the
// blight advances. Nothing leaks past the gate on your watch.
// Mouse: pick a tower card, click a tile; click the Warden to move/strike.
// Keys: 1-4 tower, Space end turn / call wave, N nova, R restart, H help.
'use strict';

const W = 1280, H = 720;
const COLS = 11, ROWS = 7, TILE = 68, BX = 16, BY = 92;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = (parseInt(params.get('seed') || '31', 10) || 31) >>> 0;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function ri(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function tilePx(x, y) { return { px: BX + x * TILE + TILE / 2, py: BY + y * TILE + TILE / 2 }; }

// The blight path: enters west, snakes twice, exits east at the gate.
const WAYPOINTS = [[0, 1], [3, 1], [3, 5], [7, 5], [7, 1], [10, 1]];
const PATH = [];
for (let i = 0; i < WAYPOINTS.length - 1; i++) {
  let [x, y] = WAYPOINTS[i];
  const [tx, ty] = WAYPOINTS[i + 1];
  while (x !== tx || y !== ty) {
    PATH.push({ x, y });
    x += Math.sign(tx - x); y += Math.sign(ty - y);
  }
}
PATH.push({ x: 10, y: 1 });
const pathSet = new Set(PATH.map(p => p.x + ',' + p.y));
function onPath(x, y) { return pathSet.has(x + ',' + y); }
const TREES = [{ x: 1, y: 3 }, { x: 5, y: 3 }, { x: 9, y: 4 }, { x: 2, y: 6 }, { x: 8, y: 6 }];
function isTree(x, y) { return TREES.some(t => t.x === x && t.y === y); }

const TOWERS = {
  thorn:  { name: 'Thorn Spire', cost: 40, rng: 2, dmg: 9, color: '#6fe86f', dark: '#2f6d2f',
            desc: 'Fast thorns, range 2. Fires twice at level 3.' },
  frost:  { name: 'Frost Bloom', cost: 50, rng: 2, dmg: 4, color: '#7ad9ff', dark: '#2a5a78',
            desc: 'Chills: blight moves 1 slower for 2 rounds.' },
  mortar: { name: 'Acorn Mortar', cost: 70, rng: 4, dmg: 16, color: '#f0a44c', dark: '#8a5518',
            desc: 'Splash damage in 3x3. Cannot hit range 1.' },
  sun:    { name: 'Sun Lance', cost: 90, rng: 3, dmg: 24, color: '#ffd76b', dark: '#8a6a18',
            desc: 'Heavy beam, range 3. Pierces armour.' },
};
const FOES = {
  grunt:  { name: 'Blight Grunt', hp: 30, speed: 1, dmg: 6, gold: 7, leak: 1, color: '#a8c256', dark: '#4a5c22' },
  runner: { name: 'Thorn Runner', hp: 20, speed: 2, dmg: 5, gold: 8, leak: 1, color: '#ffd76b', dark: '#8a6a18' },
  swarm:  { name: 'Spore Mite', hp: 12, speed: 1, dmg: 3, gold: 4, leak: 1, color: '#c99aff', dark: '#5e3a96' },
  armored:{ name: 'Barkback', hp: 70, speed: 1, dmg: 10, gold: 14, leak: 2, color: '#9a8a7a', dark: '#54483c', armour: 4 },
  ogre:   { name: 'ROT OGRE', hp: 320, speed: 1, dmg: 18, gold: 80, leak: 5, color: '#e84c6a', dark: '#701c30', armour: 2 },
};
const WAVES = [
  ['grunt', 'grunt', 'grunt', 'grunt', 'grunt'],
  ['grunt', 'runner', 'grunt', 'runner', 'grunt', 'grunt'],
  ['swarm', 'swarm', 'swarm', 'grunt', 'swarm', 'swarm', 'runner'],
  ['grunt', 'armored', 'grunt', 'runner', 'runner', 'grunt'],
  ['runner', 'runner', 'swarm', 'swarm', 'armored', 'grunt', 'grunt'],
  ['armored', 'grunt', 'runner', 'armored', 'swarm', 'swarm', 'runner'],
  ['grunt', 'runner', 'armored', 'runner', 'armored', 'grunt', 'runner', 'swarm'],
  ['runner', 'armored', 'grunt', 'ogre', 'swarm', 'swarm', 'runner', 'armored'],
];

let towers = [], enemies = [], hero = null, spawnQueue = [];
let gold = 160, lives = 10, wave = 0, round = 0, kills = 0, leaks = 0;
let phase = 'title'; // title | build | battle | over
let winner = null, buildPick = 'thorn', selectedTower = null, heroSelected = false;
let hover = null, log = [], floaters = [], particles = [], projectiles = [];
let anim = null, banner = null, shake = 0, time = 0, showHelp = false, busy = false;
let nextId = 1;

function setup() {
  nextId = 1; towers = []; enemies = []; spawnQueue = [];
  gold = 160; lives = 10; wave = 0; round = 0; kills = 0; leaks = 0;
  winner = null; log = []; floaters = []; particles = []; projectiles = [];
  anim = null; busy = false; selectedTower = null; heroSelected = false; buildPick = 'thorn';
  const p = tilePx(5, 2);
  hero = { x: 5, y: 2, px: p.px, py: p.py, hp: 60, maxHp: 60, movLeft: 3, acted: false, novaCd: 0, flash: 0, bob: 1 };
  say('Build your thornwall, then call wave 1.');
}
function say(s) { log.unshift(s); if (log.length > 7) log.pop(); statusEl.textContent = s; }
function towerAt(x, y) { return towers.find(t => t.x === x && t.y === y) || null; }
function enemyAt(x, y) { return enemies.find(e => e.alive && e.x === x && e.y === y) || null; }
function canBuild(x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS && !onPath(x, y) && !isTree(x, y)
    && !towerAt(x, y) && !(hero.x === x && hero.y === y);
}
function towerStats(t) {
  const base = TOWERS[t.kind];
  return { rng: base.rng + (t.level >= 2 ? 1 : 0), dmg: Math.round(base.dmg * (1 + (t.level - 1) * 0.7)) };
}
function upgradeCost(t) { return t.level >= 3 ? null : Math.round(TOWERS[t.kind].cost * (t.level === 1 ? 0.8 : 1.2)); }

function addFloater(x, y, text, color, big) {
  const p = tilePx(x, y);
  floaters.push({ px: p.px, py: p.py - 34, text, color, life: 1.35, big: !!big });
}
function burst(x, y, color, n, speed) {
  const p = tilePx(x, y);
  for (let i = 0; i < (n || 12); i++) {
    const a = rnd() * 6.283, s = (speed || 85) * (0.3 + rnd());
    particles.push({ px: p.px, py: p.py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 34, life: 0.45 + rnd() * 0.55, color, r: 2 + rnd() * 2.6 });
  }
}
let audio = null;
function beep(freq, dur, type, vol) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.04, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (dur || 0.12));
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + (dur || 0.12));
  } catch (e) { /* optional */ }
}

function damageEnemy(e, amount, pierce) {
  const armour = pierce ? 0 : (FOES[e.kind].armour || 0);
  const dealt = Math.max(1, amount - armour);
  e.hp -= dealt; e.flash = 0.22;
  addFloater(e.x, e.y, '-' + dealt, '#ffd76b', dealt >= 18);
  burst(e.x, e.y, '#a8c256', 8, 75);
  if (e.hp <= 0 && e.alive) {
    e.alive = false; e.hp = 0; kills++;
    gold += FOES[e.kind].gold;
    addFloater(e.x, e.y, '+' + FOES[e.kind].gold + 'g', '#ffe9a8');
    burst(e.x, e.y, FOES[e.kind].color, 24, 130);
    if (e.kind === 'ogre') { say('THE ROT OGRE FALLS! +80 gold.'); shake = Math.max(shake, 8); }
    beep(520, 0.07, 'triangle', 0.03);
  }
}
function spawnNext() {
  if (!spawnQueue.length) return;
  // Spawn up to two per round at the path entrance if it is clear.
  for (let i = 0; i < 2 && spawnQueue.length; i++) {
    if (enemyAt(PATH[0].x, PATH[0].y) || enemyAt(PATH[1].x, PATH[1].y)) return;
    const kind = spawnQueue.shift();
    const scale = 1 + (wave - 1) * 0.12;
    const p = tilePx(PATH[0].x, PATH[0].y);
    enemies.push({ id: nextId++, kind, x: PATH[0].x, y: PATH[0].y, px: p.px, py: p.py,
      hp: Math.round(FOES[kind].hp * scale), maxHp: Math.round(FOES[kind].hp * scale),
      pathIdx: 0, slow: 0, alive: true, flash: 0, bob: rnd() * 6.28 });
  }
}
function callWave() {
  if (phase !== 'build' || wave >= WAVES.length) return;
  wave++; round = 0;
  spawnQueue = WAVES[wave - 1].slice();
  phase = 'battle';
  hero.movLeft = 3; hero.acted = false;
  banner = { text: 'WAVE ' + wave, sub: wave === 8 ? 'The Rot Ogre comes.' : spawnQueue.length + ' blight on the path.', t: 0, small: true };
  say('Wave ' + wave + ' approaches the gate!');
  beep(196, 0.3, 'sawtooth', 0.04);
  spawnNext();
}
function towersFire(done) {
  const queue = towers.slice();
  const step = () => {
    const t = queue.shift();
    if (!t) { done(); return; }
    const stats = towerStats(t);
    const shots = (t.kind === 'thorn' && t.level >= 3) ? 2 : 1;
    let fired = 0;
    const shoot = () => {
      if (fired >= shots) { setTimeout(step, 130); return; }
      // Target the enemy furthest along the path within range.
      const inRange = enemies.filter(e => e.alive && dist(t, e) <= stats.rng && !(t.kind === 'mortar' && dist(t, e) <= 1))
        .sort((a, b) => b.pathIdx - a.pathIdx);
      if (!inRange.length) { setTimeout(step, 60); return; }
      const target = inRange[0];
      fired++;
      const p1 = tilePx(t.x, t.y), p2 = tilePx(target.x, target.y);
      projectiles.push({ x1: p1.px, y1: p1.py - 22, x2: p2.px, y2: p2.py - 8, t: 0,
        color: TOWERS[t.kind].color, arc: t.kind === 'mortar' ? 90 : 34,
        onDone: () => {
          if (t.kind === 'mortar') {
            shake = Math.max(shake, 4);
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              burst(target.x + dx, target.y + dy, '#f0a44c', 8, 90);
              const e = enemyAt(target.x + dx, target.y + dy);
              if (e) damageEnemy(e, dx === 0 && dy === 0 ? stats.dmg : Math.round(stats.dmg * 0.55), false);
            }
          } else if (t.kind === 'frost') {
            target.slow = Math.max(target.slow, 2);
            addFloater(target.x, target.y, 'CHILLED', '#bfe9ff');
            damageEnemy(target, stats.dmg, false);
          } else {
            damageEnemy(target, stats.dmg, t.kind === 'sun');
          }
          beep(t.kind === 'sun' ? 880 : 500, 0.07, 'sine', 0.025);
        } });
      setTimeout(shoot, 300);
    };
    shoot();
  };
  step();
}
function enemiesAdvance(done) {
  const queue = enemies.filter(e => e.alive).slice().sort((a, b) => b.pathIdx - a.pathIdx);
  const step = () => {
    if (phase === 'over') { done(); return; }
    const e = queue.shift();
    if (!e) { done(); return; }
    if (!e.alive) { step(); return; }
    let speed = FOES[e.kind].speed - (e.slow > 0 ? 1 : 0);
    if (e.slow > 0) e.slow--;
    speed = Math.max(0, speed);
    if (speed === 0) { addFloater(e.x, e.y, 'FROZEN FAST', '#bfe9ff'); setTimeout(step, 220); return; }
    // If the Warden blocks the way, bite her instead of passing.
    const moveOne = (left) => {
      if (left <= 0 || !e.alive) { setTimeout(step, 160); return; }
      const next = PATH[e.pathIdx + 1];
      if (!next) { // reached the gate
        e.alive = false; leaks++;
        lives -= FOES[e.kind].leak;
        shake = Math.max(shake, 7);
        addFloater(10, 1, 'GATE -' + FOES[e.kind].leak, '#ff5a4a', true);
        say(FOES[e.kind].name + ' breaches the gate! Lives: ' + Math.max(0, lives));
        beep(140, 0.35, 'sawtooth', 0.06);
        if (lives <= 0) { gameOver(false); }
        setTimeout(step, 300); return;
      }
      if (hero.x === next.x && hero.y === next.y) {
        hero.hp -= FOES[e.kind].dmg; hero.flash = 0.25;
        addFloater(hero.x, hero.y, '-' + FOES[e.kind].dmg, '#ff7a6b', true);
        say(FOES[e.kind].name + ' bites the Warden for ' + FOES[e.kind].dmg + '.');
        if (hero.hp <= 0) {
          hero.hp = Math.round(hero.maxHp / 2);
          const p = tilePx(9, 3); hero.x = 9; hero.y = 3; hero.px = p.px; hero.py = p.py;
          addFloater(9, 3, 'WARDEN DOWN — RECOVERING', '#ffffff', true);
          say('The Warden falls back to the gate to recover.');
        }
        setTimeout(step, 320); return;
      }
      const blocker = enemyAt(next.x, next.y);
      if (blocker && blocker !== e) { setTimeout(step, 120); return; }
      e.pathIdx++; e.x = next.x; e.y = next.y;
      const from = { px: e.px, py: e.py }, to = tilePx(next.x, next.y);
      anim = { unit: e, from, to, t: 0, done: () => moveOne(left - 1) };
    };
    moveOne(speed);
  };
  step();
}
function gameOver(won) {
  phase = 'over'; winner = won ? 'hero' : 'foe';
  banner = won
    ? { text: 'THE GATE HOLDS', sub: 'Eight waves broken on the thornwall.', t: 0 }
    : { text: 'THE GATE FALLS', sub: 'The blight takes the valley.', t: 0 };
  beep(won ? 659 : 164, 0.45, 'triangle', 0.06);
}
function endTurn() {
  if (phase === 'build') { callWave(); return; }
  if (phase !== 'battle' || busy || anim) return;
  busy = true; heroSelected = false; selectedTower = null;
  round++;
  towersFire(() => {
    enemiesAdvance(() => {
      busy = false;
      if (phase === 'over') return;
      spawnNext();
      hero.movLeft = 3; hero.acted = false;
      if (hero.novaCd > 0) hero.novaCd--;
      hero.hp = Math.min(hero.maxHp, hero.hp + 3);
      const remaining = enemies.some(e => e.alive) || spawnQueue.length > 0;
      if (!remaining) {
        // Wave bonus plus 10% interest on unspent gold (cap 25): saving pays.
        const interest = Math.min(25, Math.floor(gold * 0.1));
        const bonus = 30 + wave * 6 + interest;
        gold += bonus;
        say('Wave ' + wave + ' cleared! Bonus +' + bonus + ' gold (interest ' + interest + ').');
        beep(784, 0.25, 'triangle', 0.05);
        if (wave >= WAVES.length) { gameOver(true); return; }
        phase = 'build';
        banner = { text: 'WAVE ' + wave + ' CLEAR', sub: 'Rebuild, upgrade, then call wave ' + (wave + 1) + '.', t: 0, small: true };
      } else {
        say('Round ' + round + ' of wave ' + wave + '. ' + enemies.filter(e => e.alive).length + ' on the path, ' + spawnQueue.length + ' coming.');
      }
    });
  });
}
function heroReachable() {
  const seen = new Map([[hero.x + ',' + hero.y, { x: hero.x, y: hero.y, cost: 0, from: null }]]);
  const queue = [seen.get(hero.x + ',' + hero.y)];
  while (queue.length) {
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || isTree(nx, ny) || towerAt(nx, ny) || enemyAt(nx, ny)) continue;
      const cost = cur.cost + 1;
      if (cost > hero.movLeft) continue;
      const key = nx + ',' + ny;
      if (!seen.has(key)) { const node = { x: nx, y: ny, cost, from: cur }; seen.set(key, node); queue.push(node); }
    }
  }
  seen.delete(hero.x + ',' + hero.y);
  return seen;
}
function heroNova() {
  if (phase !== 'battle' || hero.acted || hero.novaCd > 0 || busy) return;
  hero.acted = true; hero.novaCd = 3;
  shake = Math.max(shake, 6);
  beep(110, 0.3, 'sawtooth', 0.05);
  let hit = 0;
  for (const e of enemies) {
    if (e.alive && dist(hero, e) <= 2) { damageEnemy(e, 18, true); hit++; }
  }
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * 6.283;
    particles.push({ px: hero.px, py: hero.py, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, life: 0.55, color: '#6fe86f', r: 3 });
  }
  addFloater(hero.x, hero.y, 'THORN NOVA!', '#6fe86f', true);
  say(hit ? 'Thorn Nova shreds ' + hit + ' blight!' : 'Thorn Nova bursts over empty path.');
}

// ---- input ---------------------------------------------------------------
const SHOP = Object.keys(TOWERS).map((kind, i) => ({ kind, x: 16 + i * 188, y: 588, w: 178, h: 112 }));
const END_BTN = { x: 1010, y: 588, w: 254, h: 70 };
const NOVA_BTN = { x: 1010, y: 666, w: 254, h: 40 };
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('mousemove', e => {
  const p = canvasPos(e);
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  hover = (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS) ? { x: tx, y: ty } : null;
});
canvas.addEventListener('click', e => {
  const p = canvasPos(e);
  if (phase === 'title') { phase = 'build'; banner = { text: 'BUILD', sub: 'Place towers, then call wave 1.', t: 0, small: true }; return; }
  if (phase === 'over') { setup(); phase = 'build'; return; }
  if (showHelp) { showHelp = false; return; }
  for (const card of SHOP) {
    if (p.x >= card.x && p.x <= card.x + card.w && p.y >= card.y && p.y <= card.y + card.h) {
      buildPick = card.kind; selectedTower = null; heroSelected = false;
      beep(620, 0.05, 'triangle', 0.025);
      return;
    }
  }
  if (p.x >= END_BTN.x && p.x <= END_BTN.x + END_BTN.w && p.y >= END_BTN.y && p.y <= END_BTN.y + END_BTN.h) { endTurn(); return; }
  if (p.x >= NOVA_BTN.x && p.x <= NOVA_BTN.x + NOVA_BTN.w && p.y >= NOVA_BTN.y && p.y <= NOVA_BTN.y + NOVA_BTN.h) { heroNova(); return; }
  // Panel buttons for a selected tower (upgrade / sell).
  if (selectedTower && p.x >= 806 && p.y >= 470 && p.y <= 522) {
    if (p.x <= 1010) { // upgrade
      const cost = upgradeCost(selectedTower);
      if (cost !== null && gold >= cost) {
        gold -= cost; selectedTower.level++; selectedTower.invested += cost;
        burst(selectedTower.x, selectedTower.y, '#ffd76b', 20, 90);
        addFloater(selectedTower.x, selectedTower.y, 'LEVEL ' + selectedTower.level, '#ffd76b', true);
        say(TOWERS[selectedTower.kind].name + ' upgraded to level ' + selectedTower.level + '.');
        beep(880, 0.12, 'triangle', 0.04);
      } else say(cost === null ? 'Already level 3.' : 'Need ' + cost + ' gold to upgrade.');
    } else if (p.x <= 1214) { // sell
      const refund = Math.round(selectedTower.invested * 0.7);
      gold += refund;
      say(TOWERS[selectedTower.kind].name + ' sold for ' + refund + ' gold.');
      towers = towers.filter(t => t !== selectedTower);
      selectedTower = null;
    }
    return;
  }
  if (busy || anim) return;
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return;
  // Hero interactions first when she is selected.
  if (heroSelected && phase === 'battle') {
    const foe = enemyAt(tx, ty);
    if (foe && !hero.acted && dist(hero, foe) <= 2) {
      hero.acted = true;
      const p1 = { px: hero.px, py: hero.py - 14 }, p2 = tilePx(tx, ty);
      projectiles.push({ x1: p1.px, y1: p1.py, x2: p2.px, y2: p2.py - 8, t: 0, color: '#6fe86f', arc: 30,
        onDone: () => { damageEnemy(foe, 14, true); say('The Warden strikes ' + FOES[foe.kind].name + '.'); } });
      return;
    }
    const node = heroReachable().get(tx + ',' + ty);
    if (node) {
      hero.movLeft -= node.cost;
      const path = [];
      let n = node; while (n) { path.unshift(n); n = n.from; }
      anim = { unit: hero, path, t: 0, done: () => { hero.x = tx; hero.y = ty; const pp = tilePx(tx, ty); hero.px = pp.px; hero.py = pp.py; } };
      hero.x = tx; hero.y = ty;
      return;
    }
  }
  if (hero.x === tx && hero.y === ty) { heroSelected = true; selectedTower = null; beep(700, 0.05, 'triangle', 0.025); return; }
  const t = towerAt(tx, ty);
  if (t) { selectedTower = t; heroSelected = false; return; }
  if (canBuild(tx, ty)) {
    const cost = TOWERS[buildPick].cost;
    if (gold < cost) { say('Need ' + cost + ' gold for ' + TOWERS[buildPick].name + '.'); beep(180, 0.1, 'sine', 0.03); return; }
    gold -= cost;
    const tower = { kind: buildPick, x: tx, y: ty, level: 1, invested: cost, bob: rnd() * 6.28 };
    towers.push(tower);
    selectedTower = tower; heroSelected = false;
    burst(tx, ty, TOWERS[buildPick].color, 18, 80);
    say(TOWERS[buildPick].name + ' planted. Gold: ' + gold + '.');
    beep(440, 0.09, 'triangle', 0.04);
  } else if (onPath(tx, ty)) say('The blight path cannot hold a tower.');
  else if (isTree(tx, ty)) say('An old oak stands there. Build around it.');
});
window.addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); if (phase === 'title') phase = 'build'; else endTurn(); }
  else if (e.key >= '1' && e.key <= '4') { buildPick = Object.keys(TOWERS)[parseInt(e.key, 10) - 1]; selectedTower = null; }
  else if (e.key === 'n' || e.key === 'N') heroNova();
  else if (e.key === 'Escape') { selectedTower = null; heroSelected = false; showHelp = false; }
  else if (e.key === 'r' || e.key === 'R') { setup(); phase = 'build'; }
  else if (e.key === 'h' || e.key === 'H') showHelp = !showHelp;
});

// ---- drawing -------------------------------------------------------------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// Manhattan range outline: a diamond through the centres of the furthest tiles.
function rangeDiamond(cx, cy, rng) {
  const r = (rng + 0.5) * TILE;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy);
  ctx.closePath(); ctx.stroke();
}
const grass = [];
for (let i = 0; i < 500; i++) grass.push({ x: rnd(), y: rnd(), h: 4 + rnd() * 6, lean: rnd() * 4 - 2 });
function drawBoard() {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const px = BX + x * TILE, py = BY + y * TILE;
    if (onPath(x, y)) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#8a7350' : '#7d6847';
      ctx.fillRect(px, py, TILE, TILE);
      ctx.fillStyle = 'rgba(60,45,25,0.5)';
      ctx.beginPath(); ctx.ellipse(px + 20, py + 24, 7, 4, 0.4, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(px + 46, py + 46, 8, 4.5, -0.3, 0, 6.29); ctx.fill();
    } else {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#3d6b34' : '#37622f';
      ctx.fillRect(px, py, TILE, TILE);
    }
  }
  ctx.strokeStyle = 'rgba(20,40,18,0.35)'; ctx.lineWidth = 1;
  for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(BX + x * TILE, BY); ctx.lineTo(BX + x * TILE, BY + ROWS * TILE); ctx.stroke(); }
  for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(BX, BY + y * TILE); ctx.lineTo(BX + COLS * TILE, BY + y * TILE); ctx.stroke(); }
  // path direction chevrons
  ctx.fillStyle = 'rgba(255,240,200,0.5)';
  for (let i = 2; i < PATH.length - 1; i += 3) {
    const a = tilePx(PATH[i].x, PATH[i].y), b = tilePx(PATH[i + 1].x, PATH[i + 1].y);
    const ang = Math.atan2(b.py - a.py, b.px - a.px);
    ctx.save(); ctx.translate(a.px, a.py); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, -8); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // entrance cave + gate
  const cave = tilePx(0, 1);
  ctx.fillStyle = '#241a30';
  ctx.beginPath(); ctx.ellipse(cave.px - 18, cave.py, 26, 30, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#4a3f6e'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#c99aff'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center';
  ctx.fillText('BLIGHT', cave.px - 6, cave.py + 44);
  const gate = tilePx(10, 1);
  ctx.fillStyle = '#6d6a72'; rr(gate.px + 8, gate.py - 34, 22, 68, 4); ctx.fill();
  ctx.fillStyle = '#83808c'; rr(gate.px + 8, gate.py - 34, 22, 14, 4); ctx.fill();
  ctx.fillStyle = '#ffd76b';
  ctx.beginPath(); ctx.moveTo(gate.px + 19, gate.py - 52); ctx.lineTo(gate.px + 38, gate.py - 44); ctx.lineTo(gate.px + 19, gate.py - 36); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a6a18'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(gate.px + 19, gate.py - 52); ctx.lineTo(gate.px + 19, gate.py - 30); ctx.stroke();
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 11px Verdana';
  ctx.fillText('GATE', gate.px + 12, gate.py + 48);
  for (const t of TREES) {
    const p = tilePx(t.x, t.y);
    ctx.fillStyle = '#4a3520'; ctx.fillRect(p.px - 4, p.py + 8, 8, 18);
    ctx.fillStyle = '#24512a';
    ctx.beginPath(); ctx.arc(p.px, p.py - 8, 24, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2f6d36';
    ctx.beginPath(); ctx.arc(p.px - 10, p.py - 16, 15, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(p.px + 12, p.py - 14, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,215,107,0.8)';
    ctx.beginPath(); ctx.arc(p.px - 6, p.py - 20, 2.4, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(p.px + 9, p.py - 6, 2.4, 0, 6.29); ctx.fill();
  }
  ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 3;
  ctx.strokeRect(BX - 2, BY - 2, COLS * TILE + 4, ROWS * TILE + 4);
  // grass tufts
  ctx.strokeStyle = 'rgba(140,220,120,0.5)'; ctx.lineWidth = 1.6;
  for (const g of grass) {
    const gx = BX + g.x * COLS * TILE, gy = BY + g.y * ROWS * TILE;
    const tx = Math.floor((gx - BX) / TILE), ty = Math.floor((gy - BY) / TILE);
    if (onPath(tx, ty)) continue;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + g.lean, gy - g.h); ctx.stroke();
  }
  // build / move highlights
  if (hover && (phase === 'build' || phase === 'battle') && !busy) {
    const px = BX + hover.x * TILE, py = BY + hover.y * TILE;
    if (canBuild(hover.x, hover.y) && !heroSelected) {
      ctx.fillStyle = gold >= TOWERS[buildPick].cost ? 'rgba(111,232,111,0.30)' : 'rgba(255,90,74,0.30)';
      rr(px + 2, py + 2, TILE - 4, TILE - 4, 7); ctx.fill();
      const c = tilePx(hover.x, hover.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
      rangeDiamond(c.px, c.py, TOWERS[buildPick].rng);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
    ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
  }
  if (heroSelected && phase === 'battle' && !busy) {
    heroReachable().forEach(node => {
      ctx.fillStyle = 'rgba(122,217,255,0.35)';
      ctx.beginPath(); ctx.arc(BX + node.x * TILE + TILE / 2, BY + node.y * TILE + TILE / 2, 8, 0, 6.29); ctx.fill();
    });
    if (!hero.acted) for (const e of enemies) {
      if (e.alive && dist(hero, e) <= 2) {
        const p = tilePx(e.x, e.y);
        ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.px, p.py, 28 + Math.sin(time * 5) * 2, 0, 6.29); ctx.stroke();
      }
    }
  }
  if (selectedTower) {
    const c = tilePx(selectedTower.x, selectedTower.y);
    ctx.strokeStyle = '#ffd76b'; ctx.lineWidth = 2.5;
    rangeDiamond(c.px, c.py, towerStats(selectedTower).rng);
    ctx.strokeRect(BX + selectedTower.x * TILE + 2, BY + selectedTower.y * TILE + 2, TILE - 4, TILE - 4);
  }
}
function drawTower(t) {
  const spec = TOWERS[t.kind];
  // Shop cards reuse this painter with a fixed icon position.
  const p = t._shop ? { px: t._shop.x + 27, py: t._shop.y + 44 } : tilePx(t.x, t.y);
  const sway = Math.sin(time * 1.8 + t.bob) * 2;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(p.px, p.py + 26, 24, 8, 0, 0, 6.29); ctx.fill();
  // trunk / stem
  ctx.fillStyle = '#5a4230';
  ctx.beginPath();
  ctx.moveTo(p.px - 10, p.py + 26); ctx.lineTo(p.px - 5 + sway * 0.4, p.py - 6);
  ctx.lineTo(p.px + 5 + sway * 0.4, p.py - 6); ctx.lineTo(p.px + 10, p.py + 26);
  ctx.closePath(); ctx.fill();
  const cx = p.px + sway, cy = p.py - 18;
  if (t.kind === 'thorn') {
    ctx.fillStyle = spec.dark;
    ctx.beginPath(); ctx.arc(cx, cy, 19, 0, 6.29); ctx.fill();
    ctx.strokeStyle = spec.color; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * 6.283 + 0.4;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
      ctx.lineTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26); ctx.stroke();
    }
    ctx.fillStyle = spec.color; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, 6.29); ctx.fill();
  } else if (t.kind === 'frost') {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.283;
      ctx.fillStyle = i % 2 ? '#bfe9ff' : spec.color;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13, 11, 6, a, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 6.29); ctx.fill();
  } else if (t.kind === 'mortar') {
    ctx.fillStyle = spec.dark;
    ctx.beginPath(); ctx.ellipse(cx, cy + 6, 20, 14, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = spec.color;
    ctx.beginPath(); ctx.ellipse(cx, cy - 2, 15, 10, 0, Math.PI, 6.29); ctx.fill();
    ctx.strokeStyle = '#5a4230'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx, cy - 10); ctx.lineTo(cx + 4, cy - 20); ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(cx - 6, cy - 4, 4, 0, 6.29); ctx.fill();
  } else { // sun
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
    glow.addColorStop(0, 'rgba(255,215,107,0.75)'); glow.addColorStop(1, 'rgba(255,215,107,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, 34, 0, 6.29); ctx.fill();
    ctx.strokeStyle = spec.color; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.283 + time * 0.4;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
      ctx.lineTo(cx + Math.cos(a) * 23, cy + Math.sin(a) * 23); ctx.stroke();
    }
    ctx.fillStyle = spec.color; ctx.beginPath(); ctx.arc(cx, cy, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.arc(cx - 3, cy - 3, 5, 0, 6.29); ctx.fill();
  }
  // level pips
  for (let i = 0; i < t.level; i++) {
    ctx.fillStyle = '#ffd76b';
    ctx.beginPath(); ctx.arc(p.px - 12 + i * 12, p.py + 32, 4, 0, 6.29); ctx.fill();
  }
}
function drawEnemy(e) {
  const spec = FOES[e.kind];
  const R = e.kind === 'ogre' ? 31 : e.kind === 'armored' ? 26 : e.kind === 'swarm' ? 17 : 22;
  const px = e.px, py = e.py + Math.sin(time * 3 + e.bob) * 2;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(px, e.py + R - 2, R - 4, 7, 0, 0, 6.29); ctx.fill();
  const g = ctx.createRadialGradient(px - 7, py - 12, 5, px, py, R + 4);
  g.addColorStop(0, spec.color); g.addColorStop(1, spec.dark);
  ctx.fillStyle = e.flash > 0 ? '#ffffff' : g;
  ctx.beginPath(); ctx.arc(px, py, R, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#1c2410'; ctx.lineWidth = 2.5; ctx.stroke();
  // blight spikes / ears
  ctx.fillStyle = spec.dark;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(px + s * R * 0.55, py - R * 0.7);
    ctx.lineTo(px + s * R * 1.05, py - R * 1.25);
    ctx.lineTo(px + s * R * 0.9, py - R * 0.25);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ff3c2a';
  ctx.beginPath(); ctx.arc(px - 6, py - 3, 3, 0, 6.29); ctx.arc(px + 6, py - 3, 3, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#1c2410'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px - 7, py + 8); ctx.lineTo(px + 7, py + 8); ctx.stroke();
  ctx.fillStyle = '#fff8e6';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(px + s * 6, py + 8); ctx.lineTo(px + s * 4, py + 2); ctx.lineTo(px + s * 2, py + 8); ctx.closePath(); ctx.fill();
  }
  if (e.slow > 0) {
    ctx.fillStyle = 'rgba(170,225,255,0.4)';
    ctx.beginPath(); ctx.arc(px, py, R + 3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#bfe9ff'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center';
    ctx.fillText('CHILLED', px, py - R - 8);
  }
  const bw = 48;
  ctx.fillStyle = 'rgba(8,12,6,0.75)'; rr(px - bw / 2, e.py + R + 1, bw, 8, 3); ctx.fill();
  const frac = e.hp / e.maxHp;
  ctx.fillStyle = frac > 0.5 ? '#a8e84c' : frac > 0.25 ? '#ffc84c' : '#ff5a4a';
  if (frac > 0) { rr(px - bw / 2 + 1, e.py + R + 2, (bw - 2) * frac, 6, 3); ctx.fill(); }
}
function drawHero() {
  const px = hero.px, py = hero.py + Math.sin(time * 2.4 + hero.bob) * 2;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(px, hero.py + 24, 22, 8, 0, 0, 6.29); ctx.fill();
  if (heroSelected) {
    ctx.strokeStyle = '#ffd76b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(px, hero.py + 24, 29 + Math.sin(time * 5) * 2, 10, 0, 0, 6.29); ctx.stroke();
  }
  const g = ctx.createRadialGradient(px - 8, py - 14, 6, px, py, 30);
  g.addColorStop(0, '#8aff9a'); g.addColorStop(1, '#2f7d3c');
  ctx.fillStyle = hero.flash > 0 ? '#ffffff' : g;
  ctx.beginPath(); ctx.arc(px, py, 24, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 3; ctx.stroke();
  // leaf crown + staff
  ctx.fillStyle = '#2f6d2f';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(px + i * 9, py - 26 - Math.abs(i) * -2, 6, 10, i * 0.35, 0, 6.29); ctx.fill();
  }
  ctx.strokeStyle = '#5a4230'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(px + 22, py + 18); ctx.lineTo(px + 28, py - 26); ctx.stroke();
  ctx.fillStyle = '#ffd76b'; ctx.beginPath(); ctx.arc(px + 29, py - 30, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#14260f';
  ctx.beginPath(); ctx.arc(px - 6, py - 2, 2.6, 0, 6.29); ctx.arc(px + 6, py - 2, 2.6, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#14260f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py + 3, 6, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  const bw = 52;
  ctx.fillStyle = 'rgba(8,12,6,0.75)'; rr(px - bw / 2, hero.py + 28, bw, 9, 3); ctx.fill();
  ctx.fillStyle = '#6fe86f';
  rr(px - bw / 2 + 1, hero.py + 29, (bw - 2) * hero.hp / hero.maxHp, 7, 3); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center';
  ctx.fillText('WARDEN ' + hero.hp, px, hero.py + 50);
  if (phase === 'battle' && !hero.acted) {
    ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 12px Verdana';
    ctx.fillText('move ' + hero.movLeft + ' · strike ready', px, hero.py - 44);
  }
}
function drawShop() {
  for (const card of SHOP) {
    const spec = TOWERS[card.kind];
    const picked = buildPick === card.kind;
    const afford = gold >= spec.cost;
    ctx.save();
    if (!afford) ctx.globalAlpha = 0.55;
    const g = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    g.addColorStop(0, '#2c4a28'); g.addColorStop(1, '#1c3319');
    ctx.fillStyle = g; rr(card.x, card.y, card.w, card.h, 11); ctx.fill();
    ctx.strokeStyle = picked ? '#ffd76b' : spec.color;
    ctx.lineWidth = picked ? 4 : 2;
    rr(card.x, card.y, card.w, card.h, 11); ctx.stroke();
    drawTower({ kind: card.kind, x: 0, y: 0, level: 1, bob: 0, _shop: card });
    ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 15px Verdana'; ctx.textAlign = 'left';
    ctx.fillText(spec.name, card.x + 52, card.y + 28);
    ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 16px Verdana';
    ctx.fillText(spec.cost + ' gold', card.x + 52, card.y + 50);
    ctx.fillStyle = '#d8ecc8'; ctx.font = '12px Verdana';
    ctx.fillText('dmg ' + spec.dmg + ' · range ' + spec.rng, card.x + 52, card.y + 68);
    wrapText(spec.desc, card.x + 12, card.y + 88, card.w - 24, 15);
    ctx.restore();
  }
  ctx.textAlign = 'left';
}
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { ctx.fillText(line, x, yy); line = ''; yy += lh; }
    line += w + ' ';
  }
  if (line) ctx.fillText(line, x, yy);
}
function drawPanel() {
  const x = 780;
  const g = ctx.createLinearGradient(x, 0, W, 0);
  g.addColorStop(0, '#22331e'); g.addColorStop(1, '#141f12');
  ctx.fillStyle = g; ctx.fillRect(x, 0, W - x, H);
  ctx.strokeStyle = '#6fe86f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#b8f0a8'; ctx.font = 'bold 29px Georgia';
  ctx.fillText('THORNWALL', x + 18, 44);
  ctx.fillStyle = '#8ac878'; ctx.font = 'italic 15px Georgia';
  ctx.fillText('eight waves · one gate', x + 18, 68);
  // resources
  ctx.font = 'bold 19px Verdana';
  ctx.fillStyle = '#ffd76b'; ctx.fillText('Gold ' + gold, x + 18, 104);
  ctx.fillStyle = lives > 3 ? '#ff9a8a' : '#ff5a4a';
  ctx.fillText('Lives ' + Math.max(0, lives), x + 160, 104);
  ctx.fillStyle = '#eaf6e0';
  ctx.fillText('Wave ' + Math.max(1, wave) + '/8', x + 310, 104);
  // wave progress
  const total = wave > 0 ? WAVES[wave - 1].length : 0;
  const left = enemies.filter(e => e.alive).length + spawnQueue.length;
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; rr(x + 18, 116, 446, 14, 5); ctx.fill();
  if (total > 0) {
    ctx.fillStyle = '#a8e84c';
    rr(x + 18, 116, 446 * clamp(1 - left / total, 0, 1), 14, 5); ctx.fill();
  }
  ctx.fillStyle = '#d8ecc8'; ctx.font = '13px Verdana';
  ctx.fillText(phase === 'build' ? 'Build phase — next wave: ' + WAVES[Math.min(7, wave)].length + ' blight'
    : left + ' blight remain this wave', x + 18, 150);
  // selection info
  ctx.fillStyle = 'rgba(111,232,111,0.09)'; rr(x + 18, 164, 446, 150, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(111,232,111,0.5)'; ctx.lineWidth = 1; rr(x + 18, 164, 446, 150, 10); ctx.stroke();
  if (selectedTower) {
    const spec = TOWERS[selectedTower.kind], stats = towerStats(selectedTower);
    ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 20px Georgia';
    ctx.fillText(spec.name + '  Lv' + selectedTower.level, x + 34, 196);
    ctx.fillStyle = '#d8ecc8'; ctx.font = '15px Verdana';
    ctx.fillText('Damage ' + stats.dmg + ' · Range ' + stats.rng, x + 34, 222);
    wrapText(spec.desc, x + 34, 246, 414, 19);
    const cost = upgradeCost(selectedTower);
    ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 15px Verdana';
    ctx.fillText(cost === null ? 'Max level.' : 'Upgrade: ' + cost + ' gold (+70% dmg, +1 range at Lv2)', x + 34, 296);
  } else if (heroSelected || phase === 'battle') {
    ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 20px Georgia';
    ctx.fillText('The Warden', x + 34, 196);
    ctx.fillStyle = '#d8ecc8'; ctx.font = '15px Verdana';
    ctx.fillText('HP ' + hero.hp + '/' + hero.maxHp + ' · Move ' + hero.movLeft + ' · Strike 14 (range 2, pierces)', x + 34, 222);
    ctx.fillText('Stand on the path to block the blight — they will bite you.', x + 34, 248);
    ctx.fillText('Thorn Nova: 18 damage to all within 2. Cooldown ' + hero.novaCd + '.', x + 34, 274);
    ctx.fillText('She regains 3 HP each round.', x + 34, 300);
  } else {
    ctx.fillStyle = '#d8ecc8'; ctx.font = '15px Verdana';
    ctx.fillText('Pick a tower card below, click a green tile to plant it.', x + 34, 200);
    ctx.fillText('Frost at bends, mortars behind, sun lances for armour.', x + 34, 226);
    ctx.fillText('Click a planted tower to upgrade or sell it.', x + 34, 252);
    ctx.fillText('You can build during a wave too — gold permitting.', x + 34, 278);
  }
  // upgrade / sell buttons
  if (selectedTower) {
    const cost = upgradeCost(selectedTower);
    ctx.fillStyle = cost !== null && gold >= cost ? '#7a5a16' : '#3a3a2c';
    rr(806, 470, 204, 52, 10); ctx.fill();
    ctx.strokeStyle = '#ffd76b'; ctx.lineWidth = 2; rr(806, 470, 204, 52, 10); ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 17px Verdana'; ctx.textAlign = 'center';
    ctx.fillText(cost === null ? 'MAX LEVEL' : 'UPGRADE ' + cost + 'g', 908, 502);
    ctx.fillStyle = '#4a2c22'; rr(1022, 470, 192, 52, 10); ctx.fill();
    ctx.strokeStyle = '#ff9a8a'; rr(1022, 470, 192, 52, 10); ctx.stroke();
    ctx.fillStyle = '#ffd8cc';
    ctx.fillText('SELL ' + Math.round(selectedTower.invested * 0.7) + 'g', 1118, 502);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = '#8ac878'; ctx.font = 'bold 12px Verdana';
  ctx.fillText('FIELD LOG', x + 18, 344);
  ctx.font = '14.5px Verdana';
  log.slice(0, 7).forEach((s, i) => {
    ctx.fillStyle = i === 0 ? '#fff3d6' : 'rgba(216,236,200,' + (0.78 - i * 0.1) + ')';
    ctx.fillText(s, x + 18, 368 + i * 22);
  });
  // end turn / call wave button
  const label = phase === 'build' ? 'CALL WAVE ' + (wave + 1) : 'END TURN';
  const sub = phase === 'build' ? 'Space' : busy ? 'towers firing…' : 'towers fire, blight advances';
  ctx.fillStyle = busy ? '#33402c' : '#2f6d2f';
  rr(END_BTN.x, END_BTN.y, END_BTN.w, END_BTN.h, 12); ctx.fill();
  ctx.strokeStyle = '#6fe86f'; ctx.lineWidth = 2.5; rr(END_BTN.x, END_BTN.y, END_BTN.w, END_BTN.h, 12); ctx.stroke();
  ctx.fillStyle = '#eaf6e0'; ctx.font = 'bold 21px Verdana'; ctx.textAlign = 'center';
  ctx.fillText(label, END_BTN.x + END_BTN.w / 2, END_BTN.y + 32);
  ctx.font = '13px Verdana'; ctx.fillStyle = '#b8d8a8';
  ctx.fillText(sub, END_BTN.x + END_BTN.w / 2, END_BTN.y + 54);
  const novaReady = phase === 'battle' && !hero.acted && hero.novaCd <= 0;
  ctx.fillStyle = novaReady ? '#5e3a16' : '#2c2c22';
  rr(NOVA_BTN.x, NOVA_BTN.y, NOVA_BTN.w, NOVA_BTN.h, 10); ctx.fill();
  ctx.strokeStyle = '#ffd76b'; ctx.lineWidth = 2; rr(NOVA_BTN.x, NOVA_BTN.y, NOVA_BTN.w, NOVA_BTN.h, 10); ctx.stroke();
  ctx.fillStyle = novaReady ? '#ffe9a8' : '#8a8a76'; ctx.font = 'bold 16px Verdana';
  ctx.fillText(hero.novaCd > 0 ? 'THORN NOVA (' + hero.novaCd + ')' : 'THORN NOVA  (N)', NOVA_BTN.x + NOVA_BTN.w / 2, NOVA_BTN.y + 26);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6d8a5e'; ctx.font = '13px Verdana';
  ctx.fillText('1-4 tower · Space · N nova · H help · R restart', x + 18, 572);
}
function drawTopBar() {
  ctx.fillStyle = 'rgba(16,26,16,0.94)'; ctx.fillRect(0, 0, 780, 80);
  ctx.fillStyle = '#b8f0a8'; ctx.font = 'bold 25px Georgia'; ctx.textAlign = 'left';
  ctx.fillText('Thornwall Defense', 20, 36);
  ctx.fillStyle = '#d8ecc8'; ctx.font = '15px Verdana';
  const msg = phase === 'title' ? 'Click to take up the defence'
    : phase === 'build' ? 'Build phase: plant towers, then call the wave.'
    : phase === 'over' ? 'Click to defend again.'
    : 'Move/strike with the Warden, build with gold, then End Turn.';
  ctx.fillText(msg, 20, 62);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 17px Verdana';
  ctx.fillText('WAVE ' + Math.max(1, wave) + '/8', 760, 36); ctx.textAlign = 'left';
}
function drawOverlay() {
  if (phase === 'title') {
    ctx.fillStyle = 'rgba(10,18,10,0.55)'; ctx.fillRect(0, 80, 780, 500);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b8f0a8'; ctx.font = 'bold 62px Georgia';
    ctx.shadowColor = '#2f6d2f'; ctx.shadowBlur = 22;
    ctx.fillText('THORNWALL', 390, 280);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#eaf6e0'; ctx.font = 'italic 21px Georgia';
    ctx.fillText('turn-based tower defense · eight waves · one gate', 390, 322);
    ctx.font = 'bold 19px Verdana';
    if (Math.sin(time * 3) > -0.3) ctx.fillText('— click to build —', 390, 384);
    ctx.font = '15px Verdana'; ctx.fillStyle = '#d8ecc8';
    ctx.fillText('Towers fire, then the blight advances. Plan the bends.', 390, 426);
    ctx.textAlign = 'left';
  }
  if (showHelp) {
    ctx.fillStyle = 'rgba(10,18,10,0.94)'; rr(80, 105, 640, 460, 14); ctx.fill();
    ctx.strokeStyle = '#6fe86f'; ctx.lineWidth = 2; rr(80, 105, 640, 460, 14); ctx.stroke();
    ctx.fillStyle = '#b8f0a8'; ctx.font = 'bold 28px Georgia'; ctx.fillText('Defence manual', 120, 158);
    ctx.fillStyle = '#eaf6e0'; ctx.font = '16px Verdana';
    const lines = [
      'Pick a tower card (1-4), click a tile to plant it. Towers',
      'cannot sit on the path or the old oaks. Click a tower to',
      'upgrade (Lv2 +range, Lv3 thorn fires twice) or sell (70%).',
      'Call the wave when ready. Each End Turn: towers fire at',
      'the blight furthest along the path, then the blight moves.',
      'The Warden moves 3 and strikes once per round (range 2).',
      'Stand on the path to body-block — but they bite back.',
      'Thorn Nova (N) blasts everything within 2, every 3 rounds.',
      'Frost slows, mortars splash (not range 1), sun pierces',
      'armour. Kills pay gold; clearing a wave pays a bonus.',
      'Leaks cost lives (ogre: 5). Survive wave 8 to win.',
    ];
    lines.forEach((s, i) => ctx.fillText(s, 120, 198 + i * 28));
  }
  if (banner && phase !== 'title') {
    const t = banner.t;
    const alpha = banner.small ? clamp(Math.min(t * 4, (1.6 - t) * 2), 0, 1) : clamp(t * 2, 0, 1);
    if (alpha > 0) {
      ctx.globalAlpha = alpha;
      if (!banner.small) { ctx.fillStyle = 'rgba(10,18,10,0.62)'; ctx.fillRect(0, 80, 780, 500); }
      ctx.textAlign = 'center';
      ctx.fillStyle = winner === 'foe' && !banner.small ? '#ff8a70' : '#ffd76b';
      ctx.font = 'bold ' + (banner.small ? 42 : 58) + 'px Georgia';
      ctx.shadowColor = '#000'; ctx.shadowBlur = 16;
      ctx.fillText(banner.text, 390, banner.small ? 320 : 300);
      ctx.shadowBlur = 0;
      if (banner.sub) { ctx.fillStyle = '#eaf6e0'; ctx.font = 'italic 19px Georgia'; ctx.fillText(banner.sub, 390, (banner.small ? 320 : 300) + 38); }
      if (!banner.small) { ctx.fillStyle = '#d8ecc8'; ctx.font = '15px Verdana'; ctx.fillText('Kills: ' + kills + ' · Leaks: ' + leaks + ' · Gold: ' + gold + ' — click to defend again', 390, 398); }
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }
  }
}
function draw() {
  ctx.save();
  if (shake > 0.2) ctx.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a2c18'); bg.addColorStop(1, '#0e1a0e');
  ctx.fillStyle = bg; ctx.fillRect(-10, -10, W + 20, H + 20);
  drawBoard();
  towers.forEach(drawTower);
  enemies.filter(e => e.alive).slice().sort((a, b) => a.py - b.py).forEach(drawEnemy);
  drawHero();
  for (const p of projectiles) {
    const x = p.x1 + (p.x2 - p.x1) * p.t;
    const y = p.y1 + (p.y2 - p.y1) * p.t - Math.sin(p.t * Math.PI) * (p.arc || 34);
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 6.29); ctx.fill();
    ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.arc(x, y, 10, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const pt of particles) {
    ctx.globalAlpha = clamp(pt.life, 0, 1); ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.px, pt.py, pt.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.font = 'bold ' + (f.big ? 22 : 16) + 'px Verdana';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.px, f.py);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.px, f.py);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
  ctx.restore();
  drawTopBar();
  drawPanel();
  drawShop();
  drawOverlay();
}
function update(dt) {
  time += dt;
  shake = Math.max(0, shake - dt * 22);
  if (banner) banner.t += dt;
  if (hero && hero.flash > 0) hero.flash -= dt;
  for (const e of enemies) if (e.flash > 0) e.flash -= dt;
  floaters = floaters.filter(f => (f.life -= dt) > 0);
  floaters.forEach(f => { f.py -= dt * 32; });
  particles = particles.filter(p => (p.life -= dt) > 0);
  particles.forEach(p => { p.px += p.vx * dt; p.py += p.vy * dt; p.vy += 240 * dt; });
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i]; p.t += dt * 2.9;
    if (p.t >= 1) { projectiles.splice(i, 1); p.onDone(); }
  }
  if (anim) {
    anim.t += dt * 4.4;
    if (anim.path) {
      const path = anim.path;
      const idx = Math.min(path.length - 2, Math.floor(anim.t));
      const frac = clamp(anim.t - idx, 0, 1);
      if (path.length >= 2 && idx >= 0) {
        const a = tilePx(path[idx].x, path[idx].y), b = tilePx(path[idx + 1].x, path[idx + 1].y);
        anim.unit.px = a.px + (b.px - a.px) * frac;
        anim.unit.py = a.py + (b.py - a.py) * frac - Math.sin(frac * Math.PI) * 7;
      }
      if (anim.t >= path.length - 1) { const done = anim.done; anim = null; if (done) done(); }
    } else if (anim.from && anim.to) {
      const frac = clamp(anim.t, 0, 1);
      anim.unit.px = anim.from.px + (anim.to.px - anim.from.px) * frac;
      anim.unit.py = anim.from.py + (anim.to.py - anim.from.py) * frac - Math.sin(frac * Math.PI) * 6;
      if (anim.t >= 1) { const done = anim.done; anim = null; if (done) done(); }
    }
  }
}
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr); canvas.height = Math.floor(innerHeight * dpr);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function stageShot(name) {
  setup();
  const plant = (kind, x, y, level) => {
    towers.push({ kind, x, y, level: level || 1, invested: TOWERS[kind].cost, bob: rnd() * 6.28 });
  };
  const spawnAt = (kind, pathIdx, hp, slow) => {
    const pos = PATH[pathIdx], p = tilePx(pos.x, pos.y);
    const e = { id: nextId++, kind, x: pos.x, y: pos.y, px: p.px, py: p.py,
      hp: hp || FOES[kind].hp, maxHp: FOES[kind].hp, pathIdx, slow: slow || 0,
      alive: true, flash: 0, bob: rnd() * 6.28 };
    enemies.push(e);
    return e;
  };
  if (name === 'play') {
    phase = 'build'; wave = 1; gold = 95; kills = 5;
    plant('thorn', 2, 2); plant('frost', 4, 2); plant('mortar', 5, 4);
    buildPick = 'sun'; hover = { x: 6, y: 3 };
    say('Wave 1 cleared! Bonus +36 gold.');
    log.push('Thorn Spire planted. Gold: 95.');
  } else if (name === 'end') {
    phase = 'over'; winner = 'hero'; wave = 8; gold = 214; lives = 7; kills = 52; leaks = 3;
    plant('thorn', 2, 2, 3); plant('frost', 4, 2, 2); plant('mortar', 5, 4, 2);
    plant('sun', 6, 3, 2); plant('thorn', 8, 3, 2); plant('frost', 8, 0, 1);
    hero.x = 9; hero.y = 2; const p = tilePx(9, 2); hero.px = p.px; hero.py = p.py; hero.hp = 41;
    banner = { text: 'THE GATE HOLDS', sub: 'Eight waves broken on the thornwall.', t: 1 };
    say('THE ROT OGRE FALLS! +80 gold.');
    log.push('Wave 8 cleared! Bonus +78 gold.');
  } else { // cover: wave 5 mid-battle, towers firing
    phase = 'battle'; wave = 5; round = 4; gold = 132; lives = 9; kills = 27; leaks = 1;
    plant('thorn', 2, 2, 2); plant('frost', 4, 2, 1); plant('mortar', 5, 4, 2);
    plant('sun', 6, 3, 1); plant('thorn', 8, 3, 1);
    selectedTower = towers[3];
    spawnAt('armored', 9, 44, 2);
    spawnAt('grunt', 7, 18);
    spawnAt('runner', 12, 20);
    spawnAt('swarm', 5, 12);
    spawnAt('grunt', 3, 30);
    spawnQueue = ['grunt', 'grunt'];
    hero.x = 7; hero.y = 4; const p = tilePx(7, 4); hero.px = p.px; hero.py = p.py; hero.hp = 47;
    heroSelected = true;
    const sun = tilePx(6, 3), tgt = tilePx(PATH[9].x, PATH[9].y);
    projectiles.push({ x1: sun.px, y1: sun.py - 22, x2: tgt.px, y2: tgt.py - 8, t: 0.55, color: '#ffd76b', arc: 34, onDone: () => {} });
    const mor = tilePx(5, 4), tgt2 = tilePx(PATH[7].x, PATH[7].y);
    projectiles.push({ x1: mor.px, y1: mor.py - 22, x2: tgt2.px, y2: tgt2.py - 8, t: 0.35, color: '#f0a44c', arc: 90, onDone: () => {} });
    addFloater(PATH[9].x, PATH[9].y, 'CHILLED', '#bfe9ff');
    burst(PATH[12].x, PATH[12].y, '#6fe86f', 16, 90);
    say('Sun Lance sears the Barkback for 24.');
    log.push('Frost Bloom chills the path bend.');
    log.push('Wave 5 approaches the gate!');
  }
}
if (SHOT) stageShot(SHOT); else { setup(); phase = 'title'; }
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

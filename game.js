(() => {
'use strict';

/* ------------------------------------------------------------------ setup */
const cvs = document.getElementById('game');
const ctx = cvs.getContext('2d');
const W = 960, H = 540;
function fitCanvas(){
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cvs.width = W * dpr; cvs.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const FONT = "system-ui,'Segoe UI',Roboto,sans-serif";

const COLORS = [
  { base:'#4FAE5B', light:'#8ADB93', dark:'#2E7A3E', shape:'leaf' },
  { base:'#F2C230', light:'#FFE27D', dark:'#B98B12', shape:'star' },
  { base:'#4F93E8', light:'#8FBCFF', dark:'#2C62AE', shape:'drop' },
  { base:'#B76FD8', light:'#DDA5F3', dark:'#7F44A0', shape:'tri'  }
];
const COLS = 6, ROWS = 5, TILE = 82, GAP = 3;
const BW = COLS * TILE + (COLS - 1) * GAP;
const BH = ROWS * TILE + (ROWS - 1) * GAP;
const BX = (W - BW) / 2, BY = 100;

/* ----------------------------------------------------------------- helpers */
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = n => Math.floor(Math.random() * n);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const cellX = c => BX + c * (TILE + GAP) + TILE / 2;
const cellY = r => BY + r * (TILE + GAP) + TILE / 2;
const tileAt = (c, r) => tiles[r * COLS + c];
function rrect(x, y, w, h, r){
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function shapePath(shape, cx, cy, r){
  ctx.beginPath();
  if (shape === 'leaf') {
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx + r, cy, cx, cy + r);
    ctx.quadraticCurveTo(cx - r, cy, cx, cy - r);
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 ? r * 0.45 : r;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  } else if (shape === 'drop') {
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
  } else {
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy + r * 0.8);
    ctx.lineTo(cx - r, cy + r * 0.8);
    ctx.closePath();
  }
}
function loadBest(){ try { return parseInt(localStorage.getItem('blendin_best') || '0', 10) || 0; } catch (e) { return 0; } }
function saveBest(v){ try { localStorage.setItem('blendin_best', String(v)); } catch (e) {} }

/* ------------------------------------------------------------------- state */
let state = 'home';            // home | howto | playing | gameover
let tiles = [], bugs = [], player = null;
let score = 0, best = loadBest(), hearts = 3, streak = 0;
let scanCount = 0, scanInterval = 6, scanTimer = 6;
let crowT = 0, flashT = 0, shakeT = 0;
let toasts = [], particles = [], tileFx = [];
let timeAcc = 0;
let heldDirs = [];
let ptr = null;
let restarting = false, hiddenPause = false, warnScan = -1;

/* --------------------------------------------------------------- UI layout */
const BTN_HOME_PLAY  = { x: 490, y: 226, w: 300, h: 78 };
const BTN_HOME_HOW   = { x: 490, y: 318, w: 300, h: 54 };
const BTN_HOW_BACK   = { x: 84,  y: 420, w: 140, h: 60 };
const BTN_HOW_PLAY   = { x: 560, y: 414, w: 316, h: 72 };
const BTN_OVER_AGAIN = { x: 262, y: 326, w: 250, h: 60 };
const BTN_OVER_HOME  = { x: 528, y: 326, w: 170, h: 60 };
const BTN_GAME_HOME  = { x: 916, y: 96, r: 24 };
const BTN_GAME_MUTE  = { x: 868, y: 96, r: 22 };
const inRect = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const inCircle = (p, c) => Math.hypot(p.x - c.x, p.y - c.y) <= c.r + 4;

/* ------------------------------------------------------------------ game */
function newGame(){
  const pool = [];
  for (let i = 0; i < COLS * ROWS; i++) pool.push(i % COLORS.length);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  tiles = pool;
  const sc = 2, sr = 2;
  player = { col: sc, row: sr, color: tileAt(sc, sr), px: cellX(sc), py: cellY(sr),
             face: 1, cd: 0, hop: 0, scale: 1 };
  bugs = [];
  for (let i = 0; i < 4; i++) spawnBug(true);
  score = 0; hearts = 3; streak = 0;
  scanCount = 0; scanInterval = 6; scanTimer = 6;
  crowT = 0; flashT = 0; shakeT = 0;
  toasts = []; particles = []; tileFx = [];
  heldDirs = []; ptr = null;
  warnScan = -1; restarting = false; hiddenPause = false;
}

function spawnBug(initial){
  let c, r, tries = 0;
  do {
    c = randInt(COLS); r = randInt(ROWS); tries++;
  } while (tries < 60 && ((c === player.col && r === player.row) ||
          bugs.some(b => b.col === c && b.row === r)));
  const color = randInt(COLORS.length);
  bugs.push({ col: c, row: r, px: cellX(c), py: cellY(r), color,
              timer: initial ? rand(0.4, 1.0) : rand(0.6, 1.1), wig: rand(0, 6.28) });
}

function toast(text, color, x, y, life){
  toasts.push({ text, color, x, y, life, max: life });
}
function burst(x, y, color, n, spd){
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
                     life: rand(0.35, 0.7), max: 0.7, color, r: rand(2, 5) });
  }
}

function eatBug(i){
  const b = bugs[i];
  const newColor = b.color;
  const tileCol = tileAt(player.col, player.row);
  Sound.eat(newColor === tileCol);
  let pts = 10, msg = '+10', col = '#3A2D1B';
  if (newColor === tileCol) { pts += 5; msg = 'MATCH +15'; col = '#1F7A45'; }
  score += pts;
  player.color = newColor;
  player.scale = 1.22;
  burst(b.px, b.py, COLORS[newColor].light, 10, 170);
  toast(msg, col, b.px, b.py - 14, 0.8);
  bugs.splice(i, 1);
  spawnBug(false);
}

function tryStep(dc, dr){
  if (state !== 'playing' || player.cd > 0) return;
  const nc = clamp(player.col + dc, 0, COLS - 1);
  const nr = clamp(player.row + dr, 0, ROWS - 1);
  if (nc === player.col && nr === player.row) return;
  if (dc !== 0) player.face = dc;
  player.col = nc; player.row = nr;
  player.cd = 0.13; player.hop = 1;
  Sound.step();
  const bi = bugs.findIndex(b => b.col === nc && b.row === nr);
  if (bi >= 0) eatBug(bi);
}

function moveBug(b){
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => {
    const nc = b.col + dc, nr = b.row + dr;
    if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) return false;
    if (nc === player.col && nr === player.row) return false;
    if (bugs.some(o => o !== b && o.col === nc && o.row === nr)) return false;
    return true;
  });
  if (dirs.length) {
    const d = dirs[randInt(dirs.length)];
    b.col += d[0]; b.row += d[1];
  }
  b.timer = rand(0.55, 1.0) * Math.max(0.72, 1 - scanCount * 0.025);
}

function resolveScan(){
  const tc = tileAt(player.col, player.row);
  if (player.color === tc) {
    streak++;
    const pts = 25 + 5 * Math.min(streak - 1, 5);
    score += pts;
    toast('BLENDED +' + pts, '#1F7A45', player.px, player.py - 58, 1.1);
    burst(player.px, player.py, '#FFE27D', 18, 190);
    Sound.blended(streak);
    // the crow pecks your leaf: its colour changes, so re-blend!
    const opts = [0, 1, 2, 3].filter(i => i !== player.color);
    tiles[player.row * COLS + player.col] = opts[randInt(opts.length)];
    tileFx.push({ c: player.col, r: player.row, t: 0.6 });
  } else {
    hearts--; streak = 0; shakeT = 0.4; flashT = 0.35;
    toast('SPOTTED! -1 heart', '#B3261E', player.px, player.py - 58, 1.2);
    Sound.spotted();
    if (hearts <= 0) { gameOver(); return; }
  }
  Sound.scan();
  crowT = 0.9;
  scanCount++;
  scanInterval = Math.max(3.4, 6.0 - 0.25 * scanCount);
  scanTimer = scanInterval;
}

function gameOver(){
  state = 'gameover';
  hiddenPause = false;
  heldDirs = []; ptr = null;
  // freeze everything behind the overlay: no shake, flash, crow, toast or particles
  toasts = []; particles = []; tileFx = [];
  shakeT = 0; flashT = 0; crowT = 0;
  if (score > best) { best = score; saveBest(best); }
  Poki.gameplayStop();
  Sound.gameOver();
}
function enterPlaying(){
  newGame();
  setState('playing');
  Poki.gameplayStart();
}
function startFromHowTo(){
  if (restarting) return;
  Sound.unlock(); Sound.click();
  enterPlaying();
}
function playAgain(){
  if (restarting || Poki.isAdPlaying()) return;
  restarting = true;
  Sound.unlock(); Sound.click();
  Poki.commercialBreak().then(() => {
    restarting = false;
    if (Poki.isAdPlaying() || state !== 'gameover') return;
    last = performance.now();
    enterPlaying();
  });
}
function setState(s){ state = s; heldDirs = []; ptr = null; }
function goHome(){
  if (restarting) return;
  if (state === 'playing') Poki.gameplayStop();
  Sound.back();
  newGame(); setState('home');
}
function toggleMute(){
  Sound.unlock();
  Sound.toggleMute();
  if (!Sound.isMuted()) Sound.click();
}

/* ------------------------------------------------------------------ input */
const keyDir = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1]
};
window.addEventListener('keydown', e => {
  if (Poki.isAdPlaying() || restarting) return;
  Sound.unlock();
  const dir = keyDir[e.code];
  const confirm = e.code === 'Space' || e.code === 'Enter';
  if (state === 'home') {
    if (dir || confirm) { e.preventDefault(); if (!e.repeat) { Sound.click(); setState('howto'); } }
    return;
  }
  if (state === 'howto') {
    if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); if (!e.repeat) { Sound.back(); setState('home'); } }
    else if (confirm) { e.preventDefault(); if (!e.repeat) startFromHowTo(); }
    return;
  }
  if (state === 'gameover') {
    if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) goHome(); }
    else if (dir || confirm) { e.preventDefault(); if (!e.repeat) playAgain(); }
    return;
  }
  if (e.code === 'KeyM') {
    if (!e.repeat) toggleMute();
    return;
  }
  if (dir) {
    e.preventDefault();
    if (!e.repeat) {
      const id = dir.join(',');
      heldDirs = heldDirs.filter(x => x !== id);
      heldDirs.push(id);
      tryStep(dir[0], dir[1]);
    }
  } else if (e.code === 'Escape') {
    e.preventDefault();
    if (!e.repeat) goHome();
  }
});
window.addEventListener('keyup', e => {
  if (keyDir[e.code]) {
    const id = keyDir[e.code].join(',');
    heldDirs = heldDirs.filter(x => x !== id);
  }
});
window.addEventListener('blur', () => { heldDirs = []; ptr = null; });

function toLogical(e){
  const r = cvs.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
cvs.addEventListener('pointerdown', e => {
  e.preventDefault();
  Sound.unlock();
  if (Poki.isAdPlaying() || restarting) return;
  if (cvs.setPointerCapture) { try { cvs.setPointerCapture(e.pointerId); } catch (err) {} }
  ptr = toLogical(e);
});
cvs.addEventListener('pointerup', e => {
  if (!ptr) return;
  const p0 = ptr; ptr = null;
  if (Poki.isAdPlaying() || restarting) return;
  const p = toLogical(e);
  const dx = p.x - p0.x, dy = p.y - p0.y;
  const moved = Math.max(Math.abs(dx), Math.abs(dy)) > 26;
  if (!moved && inCircle(p, BTN_GAME_MUTE)) { toggleMute(); return; }
  if (state === 'home') {
    if (!moved && (inRect(p, BTN_HOME_PLAY) || inRect(p, BTN_HOME_HOW))) { Sound.click(); setState('howto'); }
    return;
  }
  if (state === 'howto') {
    if (moved) return;
    if (inRect(p, BTN_HOW_PLAY)) startFromHowTo();
    else if (inRect(p, BTN_HOW_BACK)) { Sound.back(); setState('home'); }
    return;
  }
  if (state === 'gameover') {
    if (moved) return;
    if (inRect(p, BTN_OVER_AGAIN)) playAgain();
    else if (inRect(p, BTN_OVER_HOME)) goHome();
    return;
  }
  if (state !== 'playing') return;
  if (!moved && inCircle(p, BTN_GAME_HOME)) { goHome(); return; }
  if (moved) {
    if (Math.abs(dx) > Math.abs(dy)) tryStep(dx > 0 ? 1 : -1, 0);
    else tryStep(0, dy > 0 ? 1 : -1);
    return;
  }
  const c = Math.floor((p.x - BX) / (TILE + GAP));
  const r = Math.floor((p.y - BY) / (TILE + GAP));
  if (c >= 0 && c < COLS && r >= 0 && r < ROWS) {
    const dc = c - player.col, dr = r - player.row;
    if (Math.abs(dc) + Math.abs(dr) === 1) tryStep(dc, dr);
  }
});
cvs.addEventListener('pointercancel', () => { ptr = null; });

/* ----------------------------------------------------------------- update */
function update(dt){
  if (state === 'gameover') return; // board stays still behind the game-over card
  timeAcc += dt;
  flashT = Math.max(0, flashT - dt);
  shakeT = Math.max(0, shakeT - dt);
  crowT = Math.max(0, crowT - dt);
  for (const t of toasts) { t.life -= dt; t.y -= 24 * dt; }
  toasts = toasts.filter(t => t.life > 0);
  for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; }
  particles = particles.filter(p => p.life > 0);
  for (const f of tileFx) f.t -= dt;
  tileFx = tileFx.filter(f => f.t > 0);
  if (!player) return;

  player.cd = Math.max(0, player.cd - dt);
  player.hop = Math.max(0, player.hop - dt * 5);
  player.scale += (1 - player.scale) * Math.min(1, dt * 10);
  const k = Math.min(1, dt * 16);
  player.px += (cellX(player.col) - player.px) * k;
  player.py += (cellY(player.row) - player.py) * k;

  if (state !== 'playing') return;

  // held keys: keep stepping while a direction is held
  if (player.cd <= 0 && heldDirs.length) {
    const id = heldDirs[heldDirs.length - 1];
    const d = id.split(',').map(Number);
    tryStep(d[0], d[1]);
  }

  for (const b of bugs) {
    b.wig += dt * 6;
    b.timer -= dt;
    if (b.timer <= 0) moveBug(b);
    const kb = Math.min(1, dt * 12);
    b.px += (cellX(b.col) - b.px) * kb;
    b.py += (cellY(b.row) - b.py) * kb;
  }

  scanTimer -= dt;
  if (scanTimer <= 2.0 && warnScan !== scanCount) { warnScan = scanCount; Sound.warn(); }
  if (scanTimer <= 0) resolveScan();
}

/* ----------------------------------------------------------------- render */
function blob(x, y, r, color){
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, 0.4, 0, Math.PI * 2); ctx.fill();
}
function drawBg(){
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#FFF6DF'); g.addColorStop(1, '#FFE6C4');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = 0.4;
  blob(90, 470, 150, '#BFE3A8'); blob(880, 90, 130, '#FFD7A8');
  blob(900, 480, 110, '#C9E6FF'); blob(60, 80, 100, '#FFE3A0');
  ctx.restore();
}

function drawBoard(){
  ctx.save();
  ctx.shadowColor = 'rgba(80,50,20,0.25)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#EAD8B6'; rrect(BX - 12, BY - 12, BW + 24, BH + 24, 22); ctx.fill();
  ctx.restore();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = BX + c * (TILE + GAP), y = BY + r * (TILE + GAP);
      const col = COLORS[tileAt(c, r)];
      rrect(x, y, TILE, TILE, 14); ctx.fillStyle = col.base; ctx.fill();
      ctx.save(); rrect(x, y, TILE, TILE, 14); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(x, y, TILE, TILE * 0.42);
      ctx.globalAlpha = 0.30; shapePath(col.shape, x + TILE / 2, y + TILE / 2, 20);
      ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.restore();
      rrect(x + 0.5, y + 0.5, TILE - 1, TILE - 1, 14);
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  for (const f of tileFx) {
    const x = BX + f.c * (TILE + GAP), y = BY + f.r * (TILE + GAP);
    const p = 1 - f.t / 0.6;
    ctx.save(); ctx.globalAlpha = (1 - p) * 0.9;
    rrect(x - 1 - p * 10, y - 1 - p * 10, TILE + 2 + p * 20, TILE + 2 + p * 20, 16 + p * 6);
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
  }
  if (player) {
    const x = BX + player.col * (TILE + GAP), y = BY + player.row * (TILE + GAP);
    const safe = player.color === tileAt(player.col, player.row);
    ctx.save(); rrect(x - 1, y - 1, TILE + 2, TILE + 2, 15);
    ctx.lineWidth = 4; ctx.strokeStyle = safe ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.6)';
    ctx.setLineDash(safe ? [] : [8, 7]); ctx.stroke(); ctx.restore();
  }
}

function drawBug(b){
  const col = COLORS[b.color];
  const x = b.px, y = b.py + Math.sin(b.wig) * 1.8;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath(); ctx.ellipse(x, y + 15, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = col.dark; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const s of [-1, 1]) for (const kk of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(x + s * 8, y + 8); ctx.lineTo(x + s * 15, y + 15 + kk * 3); ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 12); ctx.quadraticCurveTo(x - 11, y - 24, x - 16, y - 20);
  ctx.moveTo(x + 5, y - 12); ctx.quadraticCurveTo(x + 11, y - 24, x + 16, y - 20);
  ctx.stroke();
  ctx.fillStyle = col.light; ctx.strokeStyle = col.dark; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(x, y, 17, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.globalAlpha = 0.85; shapePath(col.shape, x, y + 1, 7); ctx.fillStyle = col.dark; ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x - 6, y - 9, 3.6, 0, Math.PI * 2); ctx.arc(x + 6, y - 9, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2233';
  ctx.beginPath(); ctx.arc(x - 6, y - 9, 1.7, 0, Math.PI * 2); ctx.arc(x + 6, y - 9, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawChameleon(x, y, colorIdx, face, pop, hop, badge, size){
  const col = COLORS[colorIdx];
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.ellipse(x, y + 28 * size, 24 * size, 8 * size, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, y - hop);
  ctx.scale(size, size);
  // tail
  ctx.strokeStyle = col.dark; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-face * 22, 4);
  ctx.quadraticCurveTo(-face * 40, 10, -face * 38, -8);
  ctx.quadraticCurveTo(-face * 36, -20, -face * 28, -14); ctx.stroke();
  // feet
  ctx.fillStyle = col.dark;
  ctx.beginPath(); ctx.ellipse(-12, 25, 8, 5, 0, 0, Math.PI * 2); ctx.ellipse(12, 25, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
  // body
  ctx.fillStyle = col.light; ctx.strokeStyle = col.dark; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 0, 27 * pop, 26 * pop, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // belly
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(face * 4, 9, 15, 12, 0, 0, Math.PI * 2); ctx.fill();
  // crest
  ctx.fillStyle = col.dark;
  for (const cx of [-8, 0, 8]) { ctx.beginPath(); ctx.arc(cx, -24, 5, Math.PI, 0); ctx.fill(); }
  // eyes
  const ex = face * 6;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(ex - 10, -7, 8.5, 0, Math.PI * 2); ctx.arc(ex + 10, -7, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = col.dark; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#2b2233';
  ctx.beginPath();
  ctx.arc(ex - 10 + face * 3, -6, 3.6, 0, Math.PI * 2); ctx.arc(ex + 10 + face * 3, -6, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(ex - 10 + face * 3 - 1.2, -7.3, 1.2, 0, Math.PI * 2); ctx.arc(ex + 10 + face * 3 - 1.2, -7.3, 1.2, 0, Math.PI * 2); ctx.fill();
  // smile
  ctx.strokeStyle = col.dark; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(ex, 8, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.restore();
  if (badge) {
    const by = y - hop - 46 * size, br = 12 * size;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.strokeStyle = col.dark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, by, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    shapePath(col.shape, x, by, 7 * size); ctx.fillStyle = col.base; ctx.fill();
    ctx.restore();
  }
}

function drawPlayer(){
  const hop = Math.sin(player.hop * Math.PI) * 10;
  drawChameleon(player.px, player.py, player.color, player.face, player.scale, hop, true, 1);
}

function drawHeart(x, y, r, full){
  ctx.save(); ctx.translate(x, y); ctx.beginPath();
  ctx.moveTo(0, r * 0.9);
  ctx.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.8, -r * 1.25, 0, -r * 0.4);
  ctx.bezierCurveTo(r * 0.8, -r * 1.25, r * 1.6, -r * 0.2, 0, r * 0.9);
  ctx.closePath();
  ctx.fillStyle = full ? '#E8475B' : 'rgba(120,90,60,0.22)'; ctx.fill();
  ctx.strokeStyle = full ? '#9E2436' : 'rgba(120,90,60,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

function drawHud(){
  ctx.save();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = '800 13px ' + FONT; ctx.fillStyle = '#8A6A3D'; ctx.fillText('SCORE', 36, 40);
  ctx.font = '900 30px ' + FONT; ctx.fillStyle = '#3A2D1B'; ctx.fillText(String(score), 36, 72);
  ctx.font = '700 13px ' + FONT; ctx.fillStyle = '#8A6A3D'; ctx.fillText('BEST ' + Math.max(best, score), 132, 72);
  for (let i = 0; i < 3; i++) drawHeart(914 - i * 36, 46, 12, i < hearts);

  // scan bar
  rrect(BX, BY - 25, BW, 9, 5); ctx.fillStyle = '#E3CFA9'; ctx.fill();
  const prog = clamp(1 - scanTimer / scanInterval, 0, 1);
  const warn = scanTimer <= 2.0 && state === 'playing';
  rrect(BX, BY - 25, Math.max(9, BW * prog), 9, 5); ctx.fillStyle = warn ? '#FF8A1F' : '#6C5CE7'; ctx.fill();
  if (state === 'playing') {
    ctx.font = '800 12px ' + FONT;
    ctx.fillStyle = warn ? '#C25A00' : '#7A6444';
    ctx.fillText(warn ? 'CROW SCAN INCOMING!' : 'crow scan in ' + Math.ceil(scanTimer) + 's', BX, BY - 32);
  }

  // status pill
  if (state === 'playing' && player) {
    const safe = player.color === tileAt(player.col, player.row);
    const label = safe ? 'BLENDED • SAFE' : 'EXPOSED!';
    ctx.font = '900 17px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width + 34;
    rrect(W / 2 - tw / 2, 16, tw, 36, 18);
    ctx.fillStyle = safe ? '#2E8B57' : '#E0553B'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, W / 2, 35);
  }
  ctx.restore();
}

function drawToasts(){
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 18px ' + FONT;
  for (const t of toasts) {
    const a = clamp(t.life / t.max, 0, 1);
    ctx.globalAlpha = Math.min(1, a * 2.2);
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,250,240,0.92)';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();
}

function drawParticles(){
  ctx.save();
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawCrow(){
  const dur = 0.9, p = 1 - crowT / dur;
  const x = BX - 100 + p * (BW + 200);
  ctx.save();
  ctx.globalAlpha = 0.16 * Math.sin(Math.min(1, p * 1.2) * Math.PI);
  ctx.fillStyle = '#1E1B2E';
  ctx.beginPath(); ctx.ellipse(x, BY + BH * 0.5, BW * 0.55, 150, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = Math.min(1, crowT * 3) * 0.92;
  ctx.translate(x, BY + BH * 0.5 - Math.sin(p * Math.PI) * 34);
  ctx.rotate(-0.1);
  const flap = Math.sin(p * Math.PI * 6) * 20;
  ctx.fillStyle = '#241C38';
  ctx.beginPath(); ctx.ellipse(0, 0, 34, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-4, -4);
  ctx.quadraticCurveTo(-30, -42 - flap, -80, -18 - flap * 0.5);
  ctx.quadraticCurveTo(-40, -8, -6, 4); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(4, -4);
  ctx.quadraticCurveTo(30, -42 + flap, 80, -18 + flap * 0.5);
  ctx.quadraticCurveTo(40, -8, 6, 4); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(30, -6, 11, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(38, -8); ctx.lineTo(57, -2); ctx.lineTo(38, 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#FFD166'; ctx.beginPath(); ctx.arc(33, -8, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* ---------------------------------------------------------- home & howto */
function drawButton(b, label, opt){
  ctx.save();
  const rad = opt.radius || Math.min(24, b.h / 2);
  if (opt.fill) {
    ctx.shadowColor = 'rgba(0,0,0,0.22)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
    rrect(b.x, b.y, b.w, b.h, rad);
    if (opt.fill2) {
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      g.addColorStop(0, opt.fill); g.addColorStop(1, opt.fill2);
      ctx.fillStyle = g;
    } else ctx.fillStyle = opt.fill;
    ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  }
  if (opt.fillSoft) { rrect(b.x, b.y, b.w, b.h, rad); ctx.fillStyle = opt.fillSoft; ctx.fill(); }
  if (opt.outline) {
    rrect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, rad - 1);
    ctx.strokeStyle = opt.outline; ctx.lineWidth = opt.lineWidth || 2.5; ctx.stroke();
  }
  const cy = b.y + b.h / 2 + 1;
  ctx.font = '800 ' + (opt.fontSize || 20) + 'px ' + FONT;
  ctx.textBaseline = 'middle'; ctx.fillStyle = opt.text || '#fff';
  if (opt.arrow) {
    const tw = ctx.measureText(label).width;
    const sx = b.x + b.w / 2 - (tw + 26) / 2;
    ctx.beginPath(); ctx.moveTo(sx, cy - 9); ctx.lineTo(sx + 15, cy); ctx.lineTo(sx, cy + 9); ctx.closePath(); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillText(label, sx + 26, cy + 1);
  } else {
    ctx.textAlign = 'center'; ctx.fillText(label, b.x + b.w / 2, cy + 1);
  }
  ctx.restore();
}

function drawStepCard(x, y, w, h, num, color, title, lines){
  rrect(x, y, w, h, 18); ctx.fillStyle = 'rgba(138,106,61,0.09)'; ctx.fill();
  ctx.beginPath(); ctx.arc(x + 46, y + h / 2, 28, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '900 24px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(num), x + 46, y + h / 2 + 1);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#3A2D1B'; ctx.font = '900 18px ' + FONT;
  ctx.fillText(title, x + 92, y + 33);
  ctx.fillStyle = '#6B5432'; ctx.font = '600 15px ' + FONT;
  lines.forEach((l, i) => ctx.fillText(l, x + 92, y + 59 + i * 22));
}

function drawHome(){
  ctx.save();
  ctx.fillStyle = 'rgba(35,25,45,0.32)'; ctx.fillRect(0, 0, W, H);
  const px = 70, py = 44, pw = 820, ph = 452;
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#FFF9EC'; rrect(px, py, pw, ph, 30); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  // decorative leaf tiles + bugs around the mascot
  const leafTile = (x, y, ci) => {
    const col = COLORS[ci];
    rrect(x, y, 56, 56, 13); ctx.fillStyle = col.base; ctx.fill();
    ctx.save(); rrect(x, y, 56, 56, 13); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(x, y, 56, 24);
    shapePath(col.shape, x + 28, y + 28, 15); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill();
    ctx.restore();
  };
  leafTile(118, 124, 1);
  leafTile(112, 406, 0);
  drawBug({ px: 338, py: 156, color: 2, wig: timeAcc * 3 });
  drawBug({ px: 352, py: 428, color: 3, wig: timeAcc * 3 + 1.5 });
  drawChameleon(238, 308, 0, 1, 1, Math.sin(timeAcc * 2.4) * 6, false, 2);

  // right column
  const cx = 640;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '800 14px ' + FONT; ctx.fillStyle = '#2E8B57';
  ctx.fillText('COLOUR-STEALTH ARCADE', cx, 100);
  ctx.font = '900 76px ' + FONT; ctx.fillStyle = '#3A2D1B';
  ctx.fillText('BLEND IN', cx, 164);
  ctx.font = '700 19px ' + FONT; ctx.fillStyle = '#8A6A3D';
  ctx.fillText('Match your leaf. Fool the crow.', cx, 200);

  drawButton(BTN_HOME_PLAY, 'PLAY', { fill:'#43AC69', fill2:'#2E8B57', text:'#ffffff', arrow:true, fontSize:30 });
  drawButton(BTN_HOME_HOW, 'HOW TO PLAY', { fillSoft:'rgba(255,255,255,0.6)', outline:'#C9B087', text:'#6B5432', fontSize:18 });

  rrect(520, 394, 240, 36, 18); ctx.fillStyle = '#F3E4C8'; ctx.fill();
  ctx.font = '800 15px ' + FONT; ctx.fillStyle = '#8A6A3D'; ctx.textBaseline = 'middle';
  ctx.fillText('BEST  ' + best, 640, 413);

  ctx.font = '600 15px ' + FONT; ctx.fillStyle = '#9A8259'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('Arrow keys / WASD  •  swipe  •  tap a tile', cx, 464);
  ctx.restore();
}

function drawHowTo(){
  ctx.save();
  ctx.fillStyle = 'rgba(35,25,45,0.55)'; ctx.fillRect(0, 0, W, H);
  const px = 60, py = 24, pw = 840, ph = 492;
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#FFF9EC'; rrect(px, py, pw, ph, 30); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#3A2D1B'; ctx.font = '900 34px ' + FONT; ctx.fillText('HOW TO PLAY', W / 2, 72);
  ctx.fillStyle = '#8A6A3D'; ctx.font = '600 16px ' + FONT;
  ctx.fillText('Eat bugs, match your leaf, and blend in before the crow scans.', W / 2, 97);

  const CW = 388, CH = 106, X1 = 86, X2 = 486, Y1 = 112, Y2 = 228;
  drawStepCard(X1, Y1, CW, CH, 1, '#2E8B57', 'EAT BUGS',
    ['Step onto a bug to take its colour.', '+10 points (+15 if it matches your leaf).']);
  drawStepCard(X2, Y1, CW, CH, 2, '#4F93E8', 'BLEND IN',
    ['Stand on a leaf of the SAME colour.', 'Top pill shows SAFE or EXPOSED.']);
  drawStepCard(X1, Y2, CW, CH, 3, '#E0663B', 'FOOL THE CROW',
    ['The crow scans when the bar fills up.', 'Blended: +25. Exposed: lose a heart.']);
  drawStepCard(X2, Y2, CW, CH, 4, '#B76FD8', 'RE-BLEND!',
    ['After a blended scan the crow pecks', 'your leaf. New colour — blend again!']);

  rrect(150, 348, 660, 42, 21); ctx.fillStyle = 'rgba(138,106,61,0.12)'; ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 15px ' + FONT; ctx.fillStyle = '#6B5432';
  ctx.fillText('Keyboard: Arrow keys / WASD   •   Touch: swipe or tap a neighbouring tile', W / 2, 370);

  drawButton(BTN_HOW_BACK, '←  BACK', { fillSoft:'rgba(255,255,255,0.55)', outline:'#C9B087', text:'#6B5432', fontSize:18 });
  drawButton(BTN_HOW_PLAY, "LET'S PLAY", { fill:'#43AC69', fill2:'#2E8B57', text:'#ffffff', arrow:true, fontSize:28 });
  ctx.restore();
}

function drawGameOver(){
  ctx.save();
  ctx.fillStyle = 'rgba(30,20,35,0.62)'; ctx.fillRect(0, 0, W, H);
  const pw = 580, ph = 320, px = (W - pw) / 2, py = (H - ph) / 2;
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#FFF9EC'; rrect(px, py, pw, ph, 26); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#C2382A'; ctx.font = '900 48px ' + FONT; ctx.fillText('SPOTTED!', W / 2, py + 86);
  ctx.fillStyle = '#3A2D1B'; ctx.font = '800 28px ' + FONT; ctx.fillText('Score ' + score, W / 2, py + 144);
  ctx.fillStyle = '#8A6A3D'; ctx.font = '700 18px ' + FONT;
  ctx.fillText('Best ' + best + '  •  Survived ' + scanCount + ' scans', W / 2, py + 178);
  drawButton(BTN_OVER_AGAIN, 'PLAY AGAIN', { fill:'#43AC69', fill2:'#2E8B57', text:'#ffffff', fontSize:20 });
  drawButton(BTN_OVER_HOME, 'HOME', { fillSoft:'rgba(255,255,255,0.6)', outline:'#C9B087', text:'#6B5432', fontSize:18 });
  ctx.fillStyle = '#9A8259'; ctx.font = '600 13px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('SPACE = play again   •   ESC = home', W / 2, py + ph - 18);
  ctx.restore();
}

function drawHomeBtn(){
  const x = BTN_GAME_HOME.x, y = BTN_GAME_HOME.y, r = 21;
  ctx.save();
  ctx.fillStyle = 'rgba(255,250,240,0.92)'; ctx.strokeStyle = '#B79C73'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#6B5432';
  ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 10, y); ctx.lineTo(x + 6.5, y); ctx.lineTo(x + 6.5, y + 8);
  ctx.lineTo(x - 6.5, y + 8); ctx.lineTo(x - 6.5, y); ctx.lineTo(x - 10, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,250,240,0.92)'; rrect(x - 2.5, y + 2, 5, 6, 1.5); ctx.fill();
  ctx.restore();
}

function drawMuteBtn(){
  const x = BTN_GAME_MUTE.x, y = BTN_GAME_MUTE.y, r = 19;
  const muted = Sound.isMuted();
  ctx.save();
  ctx.fillStyle = 'rgba(255,250,240,0.92)'; ctx.strokeStyle = muted ? '#C2382A' : '#B79C73'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = muted ? '#C2382A' : '#6B5432';
  ctx.beginPath();
  ctx.moveTo(x - 9, y - 3); ctx.lineTo(x - 4, y - 3); ctx.lineTo(x + 2, y - 8);
  ctx.lineTo(x + 2, y + 8); ctx.lineTo(x - 4, y + 3); ctx.lineTo(x - 9, y + 3); ctx.closePath(); ctx.fill();
  if (muted) {
    ctx.strokeStyle = '#C2382A'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 5, y - 4); ctx.lineTo(x + 11, y + 4); ctx.moveTo(x + 11, y - 4); ctx.lineTo(x + 5, y + 4); ctx.stroke();
  } else {
    ctx.strokeStyle = '#6B5432'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x + 3, y, 6, -0.85, 0.85); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 3, y, 10.5, -0.85, 0.85); ctx.stroke();
  }
  ctx.restore();
}

function render(){
  ctx.clearRect(0, 0, W, H);
  drawBg();
  ctx.save();
  if (shakeT > 0) {
    const s = (shakeT / 0.4) * 7;
    ctx.translate(Math.sin(timeAcc * 90) * s, Math.cos(timeAcc * 77) * s);
  }
  drawBoard();
  for (const b of bugs) drawBug(b);
  if (player) drawPlayer();
  drawHud();
  if (state === 'playing' && scanTimer <= 2.0) {
    const a = 0.35 + 0.3 * Math.sin(timeAcc * 10);
    ctx.save(); rrect(BX - 8, BY - 8, BW + 16, BH + 16, 18);
    ctx.strokeStyle = 'rgba(200,60,20,' + clamp(a, 0, 1).toFixed(2) + ')'; ctx.lineWidth = 6; ctx.stroke(); ctx.restore();
  }
  if (crowT > 0) drawCrow();
  drawToasts();
  drawParticles();
  ctx.restore();
  if (flashT > 0) { ctx.fillStyle = 'rgba(224,70,50,' + (flashT * 0.75).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
  if (state === 'playing') drawHomeBtn();
  if (state === 'home') drawHome();
  else if (state === 'howto') drawHowTo();
  else if (state === 'gameover') drawGameOver();
  drawMuteBtn();
}

/* ------------------------------------------------------------------- loop */
let last = performance.now();
function frame(now){
  const dt = clamp((now - last) / 1000, 0, 0.033);
  last = now;
  if (!hiddenPause && !Poki.isAdPlaying()) update(dt);
  render();
  requestAnimationFrame(frame);
}

/* --------------------------------------------- pause on hidden + Poki SDK */
function onVisibility(){
  if (document.hidden) {
    if (state === 'playing' && !hiddenPause && !Poki.isAdPlaying()) {
      hiddenPause = true; heldDirs = []; ptr = null;
      Poki.gameplayStop();
      Sound.pause(true);
    }
  } else if (hiddenPause) {
    hiddenPause = false;
    if (state === 'playing') {
      Poki.commercialBreak().then(() => {
        if (state === 'playing' && !document.hidden) {
          last = performance.now();
          Sound.pause(false);
          Poki.gameplayStart();
        } else Sound.pause(false);
      });
    } else Sound.pause(false);
  }
}
if (document.addEventListener) document.addEventListener('visibilitychange', onVisibility);

newGame();
setState('home');
Poki.init({
  onAdStart(){ heldDirs = []; ptr = null; Sound.adMute(true); },
  onAdEnd(){ Sound.adMute(false); last = performance.now(); }
});
requestAnimationFrame(frame);
})();

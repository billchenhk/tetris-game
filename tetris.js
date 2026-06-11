/* =====================================================
   TETRIS  –  Complete implementation
   ===================================================== */

'use strict';

// ── Constants ─────────────────────────────────────────
const COLS       = 10;
const ROWS       = 20;
const CELL       = 30;          // pixels per cell
const HIDDEN     = 2;           // hidden rows above board
const TOTAL_ROWS = ROWS + HIDDEN;

const COLORS = {
  I: '#06b6d4',
  O: '#facc15',
  T: '#a855f7',
  S: '#22c55e',
  Z: '#ef4444',
  J: '#3b82f6',
  L: '#f97316',
};

const GHOST_COLOR   = 'rgba(255,255,255,0.09)';
const GRID_COLOR    = 'rgba(255,255,255,0.03)';

// Tetromino shapes – each rotation as [row,col] offsets from pivot
const SHAPES = {
  I: [
    [[0,-1],[0,0],[0,1],[0,2]],
    [[-1,0],[0,0],[1,0],[2,0]],
    [[0,-1],[0,0],[0,1],[0,2]],
    [[-1,0],[0,0],[1,0],[2,0]],
  ],
  O: [
    [[0,0],[0,1],[1,0],[1,1]],
    [[0,0],[0,1],[1,0],[1,1]],
    [[0,0],[0,1],[1,0],[1,1]],
    [[0,0],[0,1],[1,0],[1,1]],
  ],
  T: [
    [[0,-1],[0,0],[0,1],[-1,0]],
    [[-1,0],[0,0],[1,0],[0,1]],
    [[0,-1],[0,0],[0,1],[1,0]],
    [[-1,0],[0,0],[1,0],[0,-1]],
  ],
  S: [
    [[0,-1],[0,0],[-1,0],[-1,1]],
    [[-1,0],[0,0],[0,1],[1,1]],
    [[0,-1],[0,0],[-1,0],[-1,1]],
    [[-1,0],[0,0],[0,1],[1,1]],
  ],
  Z: [
    [[-1,-1],[-1,0],[0,0],[0,1]],
    [[1,0],[0,0],[0,1],[-1,1]],
    [[-1,-1],[-1,0],[0,0],[0,1]],
    [[1,0],[0,0],[0,1],[-1,1]],
  ],
  J: [
    [[0,-1],[0,0],[0,1],[-1,-1]],
    [[-1,0],[0,0],[1,0],[-1,1]],
    [[0,-1],[0,0],[0,1],[1,1]],
    [[-1,0],[0,0],[1,0],[1,-1]],
  ],
  L: [
    [[0,-1],[0,0],[0,1],[-1,1]],
    [[-1,0],[0,0],[1,0],[1,1]],
    [[0,-1],[0,0],[0,1],[1,-1]],
    [[-1,0],[0,0],[1,0],[-1,-1]],
  ],
};

// SRS wall-kick data (J,L,S,T,Z and I separate)
const KICKS = {
  JLSTZ: [
    [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],  // 0→1
    [[0,0],[1,0],[1,-1],[0,2],[1,2]],       // 1→2
    [[0,0],[1,0],[1,1],[0,-2],[1,-2]],      // 2→3
    [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],   // 3→0
  ],
  I: [
    [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],    // 0→1
    [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],    // 1→2
    [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],    // 2→3
    [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],    // 3→0
  ],
};

// Scoring
const LINE_SCORES = [0, 100, 300, 500, 800];   // 0-4 lines
const LEVEL_INTERVAL = [800,717,633,550,467,383,300,217,133,100,83,83,83,67,67,67,50,50,50,33];

// ── DOM ───────────────────────────────────────────────
const boardCanvas  = document.getElementById('board');
const ctx          = boardCanvas.getContext('2d');
const nextCanvas   = document.getElementById('next-canvas');
const nextCtx      = nextCanvas.getContext('2d');
const holdCanvas   = document.getElementById('hold-canvas');
const holdCtx      = holdCanvas.getContext('2d');

const scoreEl      = document.getElementById('score');
const bestEl       = document.getElementById('best');
const levelEl      = document.getElementById('level');
const linesEl      = document.getElementById('lines');
const finalScoreEl = document.getElementById('final-score');

const overlayStart    = document.getElementById('overlay-start');
const overlayPause    = document.getElementById('overlay-pause');
const overlayGameover = document.getElementById('overlay-gameover');

const btnStart  = document.getElementById('btn-start');
const btnPause  = document.getElementById('btn-pause');

// ── State ─────────────────────────────────────────────
let board;           // 2D array [TOTAL_ROWS][COLS] of color string or ''
let current;         // { type, rot, row, col }
let nextPiece;
let holdPiece;
let holdUsed;
let score, best, level, lines;
let gameState;       // 'idle' | 'playing' | 'paused' | 'gameover'
let dropTimer;
let lastTime;
let animId;
let lockDelay;
let lockTimer;

// ── Helpers ───────────────────────────────────────────
function createBoard() {
  return Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(''));
}

function randomType() {
  const types = Object.keys(SHAPES);
  return types[Math.floor(Math.random() * types.length)];
}

function cells(piece) {
  return SHAPES[piece.type][piece.rot].map(([dr, dc]) => [
    piece.row + dr, piece.col + dc,
  ]);
}

function valid(piece, dr = 0, dc = 0, rot = piece.rot) {
  const test = { ...piece, rot, row: piece.row + dr, col: piece.col + dc };
  return cells(test).every(([r, c]) =>
    r < TOTAL_ROWS && c >= 0 && c < COLS && (r < 0 || board[r][c] === '')
  );
}

function getDropRow(piece) {
  let dr = 0;
  while (valid(piece, dr + 1)) dr++;
  return piece.row + dr;
}

function lock() {
  cells(current).forEach(([r, c]) => {
    if (r >= 0) board[r][c] = COLORS[current.type];
  });
  clearLines();
  spawnPiece();
}

function clearLines() {
  let cleared = 0;
  for (let r = TOTAL_ROWS - 1; r >= 0; r--) {
    if (board[r].every(c => c !== '')) {
      board.splice(r, 1);
      board.unshift(Array(COLS).fill(''));
      cleared++;
      r++; // recheck same index
    }
  }
  if (cleared > 0) {
    const pts = LINE_SCORES[cleared] * level;
    score += pts;
    lines += cleared;
    level = Math.floor(lines / 10) + 1;
    if (score > best) {
      best = score;
      localStorage.setItem('tetris-best', best);
    }
    updateHUD();
  }
}

function spawnPiece() {
  current = nextPiece || { type: randomType(), rot: 0, row: 1, col: Math.floor(COLS / 2) };
  nextPiece = { type: randomType(), rot: 0, row: 1, col: Math.floor(COLS / 2) };
  holdUsed = false;
  resetLockDelay();

  if (!valid(current)) {
    gameOver();
  }
}

function resetLockDelay() {
  lockDelay = false;
  clearTimeout(lockTimer);
}

function startLockDelay() {
  if (!lockDelay) {
    lockDelay = true;
    lockTimer = setTimeout(() => {
      if (gameState === 'playing') lock();
    }, 500);
  }
}

// ── Rotation (SRS) ────────────────────────────────────
function rotate(dir) {
  const newRot = (current.rot + dir + 4) % 4;
  const kicks  = current.type === 'I' ? KICKS.I : KICKS.JLSTZ;
  const kickSet = dir === 1 ? kicks[current.rot] : kicks[newRot].map(([r,c]) => [-r,-c]);

  for (const [kr, kc] of kickSet) {
    if (valid(current, kr, kc, newRot)) {
      current = { ...current, rot: newRot, row: current.row + kr, col: current.col + kc };
      resetLockDelay();
      return;
    }
  }
}

// ── Movement ──────────────────────────────────────────
function moveLeft()  { if (valid(current, 0, -1)) { current.col--; resetLockDelay(); } }
function moveRight() { if (valid(current, 0,  1)) { current.col++; resetLockDelay(); } }

function softDrop() {
  if (valid(current, 1)) {
    current.row++;
    score += 1;
    updateHUD();
    dropTimer = 0;
    resetLockDelay();
  } else {
    startLockDelay();
  }
}

function hardDrop() {
  const dr = getDropRow(current) - current.row;
  current.row += dr;
  score += dr * 2;
  updateHUD();
  lock();
}

function holdSwap() {
  if (holdUsed) return;
  holdUsed = true;
  if (holdPiece) {
    const prev = holdPiece;
    holdPiece = { type: current.type, rot: 0, row: 1, col: Math.floor(COLS / 2) };
    current   = { type: prev.type,    rot: 0, row: 1, col: Math.floor(COLS / 2) };
  } else {
    holdPiece = { type: current.type, rot: 0, row: 1, col: Math.floor(COLS / 2) };
    spawnPiece();
  }
  resetLockDelay();
}

// ── Game lifecycle ────────────────────────────────────
function startGame() {
  board      = createBoard();
  score      = 0;
  level      = 1;
  lines      = 0;
  holdPiece  = null;
  holdUsed   = false;
  nextPiece  = { type: randomType(), rot: 0, row: 1, col: Math.floor(COLS / 2) };
  dropTimer  = 0;
  lastTime   = null;
  lockDelay  = false;
  gameState  = 'playing';

  spawnPiece();
  updateHUD();

  overlayStart.classList.add('hidden');
  overlayPause.classList.add('hidden');
  overlayGameover.classList.add('hidden');

  if (animId) cancelAnimationFrame(animId);
  animId = requestAnimationFrame(gameLoop);
}

function pauseGame() {
  if (gameState !== 'playing' && gameState !== 'paused') return;
  if (gameState === 'playing') {
    gameState = 'paused';
    overlayPause.classList.remove('hidden');
    cancelAnimationFrame(animId);
  } else {
    gameState = 'paused';
    resumeGame();
  }
}

function resumeGame() {
  gameState = 'playing';
  overlayPause.classList.add('hidden');
  lastTime = null;
  animId = requestAnimationFrame(gameLoop);
}

function gameOver() {
  gameState = 'gameover';
  cancelAnimationFrame(animId);
  finalScoreEl.textContent = `Score: ${score}`;
  overlayGameover.classList.remove('hidden');
}

// ── Game loop ─────────────────────────────────────────
function gameLoop(ts) {
  if (gameState !== 'playing') return;

  if (lastTime === null) lastTime = ts;
  const dt = ts - lastTime;
  lastTime = ts;

  dropTimer += dt;
  const interval = LEVEL_INTERVAL[Math.min(level - 1, LEVEL_INTERVAL.length - 1)];

  if (dropTimer >= interval) {
    dropTimer = 0;
    if (valid(current, 1)) {
      current.row++;
      resetLockDelay();
    } else {
      startLockDelay();
    }
  }

  render();
  animId = requestAnimationFrame(gameLoop);
}

// ── Rendering ─────────────────────────────────────────
function drawCell(context, x, y, color, size = CELL, alpha = 1) {
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.fillRect(x + 1, y + 1, size - 2, size - 2);

  // Highlight
  context.fillStyle = 'rgba(255,255,255,0.18)';
  context.fillRect(x + 1, y + 1, size - 2, 4);
  context.fillRect(x + 1, y + 1, 4, size - 2);

  // Shadow
  context.fillStyle = 'rgba(0,0,0,0.25)';
  context.fillRect(x + 1, y + size - 5, size - 2, 4);
  context.fillRect(x + size - 5, y + 1, 4, size - 2);

  context.restore();
}

function render() {
  // Clear
  ctx.fillStyle = '#070712';
  ctx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

  // Grid lines
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = 1;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * CELL, 0);
    ctx.lineTo(c * CELL, boardCanvas.height);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * CELL);
    ctx.lineTo(boardCanvas.width, r * CELL);
    ctx.stroke();
  }

  // Locked cells
  for (let r = HIDDEN; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c]) {
        drawCell(ctx, c * CELL, (r - HIDDEN) * CELL, board[r][c]);
      }
    }
  }

  // Ghost
  if (current) {
    const ghostRow = getDropRow(current);
    SHAPES[current.type][current.rot].forEach(([dr, dc]) => {
      const r = ghostRow + dr;
      const c = current.col + dc;
      if (r >= HIDDEN && r < TOTAL_ROWS) {
        ctx.fillStyle = GHOST_COLOR;
        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
        ctx.lineWidth = 1;
        ctx.fillRect(c * CELL + 1, (r - HIDDEN) * CELL + 1, CELL - 2, CELL - 2);
        ctx.strokeRect(c * CELL + 1, (r - HIDDEN) * CELL + 1, CELL - 2, CELL - 2);
      }
    });
  }

  // Active piece
  if (current) {
    cells(current).forEach(([r, c]) => {
      if (r >= HIDDEN) {
        drawCell(ctx, c * CELL, (r - HIDDEN) * CELL, COLORS[current.type]);
      }
    });
  }

  // Next & hold
  drawPreview(nextCtx, nextCanvas, nextPiece);
  drawPreview(holdCtx, holdCanvas, holdPiece, holdUsed);
}

function drawPreview(context, canvas, piece, dimmed = false) {
  context.fillStyle = '#0a0a1a';
  context.fillRect(0, 0, canvas.width, canvas.height);

  if (!piece) return;

  const size  = 24;
  const shape = SHAPES[piece.type][0];
  const minR  = Math.min(...shape.map(s => s[0]));
  const maxR  = Math.max(...shape.map(s => s[0]));
  const minC  = Math.min(...shape.map(s => s[1]));
  const maxC  = Math.max(...shape.map(s => s[1]));
  const h     = (maxR - minR + 1) * size;
  const w     = (maxC - minC + 1) * size;
  const ox    = (canvas.width  - w) / 2 - minC * size;
  const oy    = (canvas.height - h) / 2 - minR * size;

  shape.forEach(([dr, dc]) => {
    drawCell(context, ox + dc * size, oy + dr * size, COLORS[piece.type], size, dimmed ? 0.35 : 1);
  });
}

// ── HUD ───────────────────────────────────────────────
function updateHUD() {
  scoreEl.textContent = score;
  bestEl.textContent  = best;
  levelEl.textContent = level;
  linesEl.textContent = lines;
}

// ── Input ─────────────────────────────────────────────
const DAS_DELAY   = 150;   // ms before repeat
const DAS_REPEAT  = 50;    // ms between repeats
let dasTimer = null;
let dasDir   = null;

function startDAS(dir) {
  if (dasDir === dir) return;
  stopDAS();
  dasDir = dir;
  if (dir === -1) moveLeft();
  else            moveRight();
  dasTimer = setTimeout(() => {
    dasTimer = setInterval(() => {
      if (dasDir === -1) moveLeft();
      else               moveRight();
    }, DAS_REPEAT);
  }, DAS_DELAY);
}

function stopDAS(dir) {
  if (dir && dasDir !== dir) return;
  clearTimeout(dasTimer);
  clearInterval(dasTimer);
  dasTimer = null;
  dasDir   = null;
}

document.addEventListener('keydown', e => {
  if (gameState === 'idle') {
    if (e.code === 'Space') { e.preventDefault(); startGame(); }
    return;
  }
  if (gameState === 'gameover') {
    if (e.code === 'Space') { e.preventDefault(); startGame(); }
    return;
  }
  if (e.code === 'KeyP') { pauseGame(); return; }
  if (gameState === 'paused') {
    if (e.code === 'Space') resumeGame();
    return;
  }

  switch (e.code) {
    case 'ArrowLeft':  e.preventDefault(); startDAS(-1);     break;
    case 'ArrowRight': e.preventDefault(); startDAS(1);      break;
    case 'ArrowDown':  e.preventDefault(); softDrop();       break;
    case 'ArrowUp':    e.preventDefault(); rotate(1);        break;
    case 'KeyZ':       e.preventDefault(); rotate(-1);       break;
    case 'Space':      e.preventDefault(); hardDrop();       break;
    case 'KeyC':       e.preventDefault(); holdSwap();       break;
    case 'ShiftLeft':  e.preventDefault(); holdSwap();       break;
  }
});

document.addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft')  stopDAS(-1);
  if (e.code === 'ArrowRight') stopDAS(1);
});

// Mobile buttons
btnStart.addEventListener('click', () => {
  if (gameState === 'idle' || gameState === 'gameover') startGame();
});
btnPause.addEventListener('click', () => pauseGame());

overlayStart.addEventListener('click',    () => startGame());
overlayGameover.addEventListener('click', () => startGame());
overlayPause.addEventListener('click',    () => resumeGame());

// Touch controls
document.getElementById('btn-left').addEventListener('click',   moveLeft);
document.getElementById('btn-right').addEventListener('click',  moveRight);
document.getElementById('btn-rotate').addEventListener('click', () => rotate(1));
document.getElementById('btn-down').addEventListener('click',   softDrop);
document.getElementById('btn-drop').addEventListener('click',   hardDrop);

// Touch hold repeat for left/right
['btn-left','btn-right'].forEach(id => {
  const el  = document.getElementById(id);
  const dir = id === 'btn-left' ? -1 : 1;
  let t;
  el.addEventListener('touchstart', e => { e.preventDefault(); startDAS(dir); }, { passive: false });
  el.addEventListener('touchend',   () => stopDAS(dir));
});

// ── Init ──────────────────────────────────────────────
best      = parseInt(localStorage.getItem('tetris-best') || '0', 10);
gameState = 'idle';
board     = createBoard();
bestEl.textContent = best;

// Draw empty board on load
ctx.fillStyle = '#070712';
ctx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

/**
 * Nusantara Chess UI Controller
 * Connects the custom from-scratch chess engine + background Web Worker to an interactive chessboard.
 */
(function () {
  'use strict';

  const EngineLib = window.NusantaraChess;
  const game = EngineLib.createChessEngine({ ttBits: 16 }); // Lightweight rules instance for main thread

  // =========================================================================
  // 1. CRISP STAUNTON VECTOR SVG PIECES (100% Offline, High-Contrast)
  // =========================================================================
  const PIECE_SVGS = {
    // White Pieces (1..6)
    1: `<svg viewBox="0 0 45 45"><path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#fff" stroke="#1b1b1b" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    2: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#1b1b1b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="#fff"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="#fff"/><path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="#1b1b1b"/></g></svg>`,
    3: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#1b1b1b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><g fill="#fff" stroke-linecap="butt"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/></g><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke-linejoin="miter"/></g></svg>`,
    4: `<svg viewBox="0 0 45 45"><g fill="#fff" fill-rule="evenodd" stroke="#1b1b1b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" stroke-linecap="butt"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path d="M11 14h23" fill="none" stroke-linejoin="miter"/></g></svg>`,
    5: `<svg viewBox="0 0 45 45"><g fill="#fff" fill-rule="evenodd" stroke="#1b1b1b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM24.5 7.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0z"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12z" stroke-linecap="butt"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/><path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none"/></g></svg>`,
    6: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#1b1b1b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22.5 11.63V6M20 8h5" stroke-linejoin="miter"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="#fff" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="#fff"/><path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"/></g></svg>`,

    // Black Pieces (9..14)
    9: `<svg viewBox="0 0 45 45"><path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#232323" stroke="#0d0d0d" stroke-width="1.5" stroke-linecap="round"/><path d="M14.5 37.5h16" stroke="#d8d8d8" stroke-width="1.1" stroke-linecap="round"/></svg>`,
    10: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#0d0d0d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="#232323"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="#232323"/><path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="#ececec" stroke="#ececec"/><path d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z" fill="#ececec" stroke="none"/></g></svg>`,
    11: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#0d0d0d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g fill="#232323" stroke-linecap="butt"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/></g><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke="#ececec" stroke-linejoin="miter"/></g></svg>`,
    12: `<svg viewBox="0 0 45 45"><g fill="#232323" fill-rule="evenodd" stroke="#0d0d0d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12.5 32l1.5-2.5h17l1.5 2.5h-20zM12 36v-4h21v4H12z" stroke-linecap="butt"/><path d="M14 29.5v-13h17v13H14z" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M14 16.5L11 14h23l-3 2.5H14zM11 14V9h4v2h5V9h5v2h5V9h4v5H11z" stroke-linecap="butt"/><path d="M12 35.5h21M13 31.5h19M14 29.5h17M14 16.5h17M11 14h23" fill="none" stroke="#ececec" stroke-width="1.1" stroke-linejoin="miter"/></g></svg>`,
    13: `<svg viewBox="0 0 45 45"><g fill="#232323" fill-rule="evenodd" stroke="#0d0d0d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g stroke="none"><circle cx="6" cy="12" r="2.75"/><circle cx="14" cy="9" r="2.75"/><circle cx="22.5" cy="8" r="2.75"/><circle cx="31" cy="9" r="2.75"/><circle cx="39" cy="12" r="2.75"/></g><path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-linecap="butt"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/><path d="M11 38.5a35 35 1 0 0 23 0" fill="none" stroke-linecap="butt"/><path d="M11 29a35 35 1 0 1 23 0M12.5 31.5h20M11.5 34.5a35 35 1 0 0 22 0M10.5 37.5a35 35 1 0 0 24 0" fill="none" stroke="#ececec" stroke-width="1.1"/></g></svg>`,
    14: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#0d0d0d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22.5 11.63V6" stroke-linejoin="miter"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="#232323" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="#232323"/><path d="M20 8h5" stroke-linejoin="miter"/><path d="M32 29.5s8.5-4 6.03-9.65C34.15 14 25 18 22.5 24.5l.01 2.1-.01-2.1C20 18 9.906 14 6.997 19.85c-2.497 5.65 4.853 9 4.853 9M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" stroke="#ececec" stroke-width="1.1"/></g></svg>`
  };

  // =========================================================================
  // 2. DIFFICULTY PRESETS (Default: 'master' / Sangat Jago)
  // =========================================================================
  const DIFFICULTIES = {
    casual:     { label: 'Santai',      timeMs: 120,  maxDepth: 2,  useBook: false, randomBlunderCp: 190 },
    club:       { label: 'Menengah',    timeMs: 400,  maxDepth: 6,  useBook: true,  randomBlunderCp: 35  },
    tournament: { label: 'Kuat',        timeMs: 1200, maxDepth: 24, useBook: true,  randomBlunderCp: 0   },
    master:     { label: 'Sangat Jago', timeMs: 2500, maxDepth: 32, useBook: true,  randomBlunderCp: 0   },
    brutal:     { label: 'Mode Brutal', timeMs: 5000, maxDepth: 36, useBook: true,  randomBlunderCp: 0   }
  };

  // =========================================================================
  // 3. WEB AUDIO SYNTHESIZER (Offline Crisp Sound Effects)
  // =========================================================================
  let audioCtx = null;
  let soundEnabled = true;

  function playSound(kind) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (kind === 'move') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.065);
        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.start(now);
        osc.stop(now + 0.075);
      } else if (kind === 'capture') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(270, now);
        osc.frequency.exponentialRampToValueAtTime(85, now + 0.09);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (kind === 'check') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(580, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.16);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (kind === 'castle') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.setValueAtTime(230, now + 0.06);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.start(now);
        osc.stop(now + 0.135);
      } else if (kind === 'gameover') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(554, now + 0.11);
        osc.frequency.setValueAtTime(659, now + 0.22);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.start(now);
        osc.stop(now + 0.46);
      }
    } catch (_) {
      // Ignore audio restrictions
    }
  }

  // =========================================================================
  // 4. APPLICATION STATE & WORKER MANAGEMENT
  // =========================================================================
  let playerColor = game.WHITE; // 0 = White, 1 = Black
  let flipped = false;
  let difficultyKey = 'master';
  let selectedSq = -1;
  let legalMovesCache = [];
  let moveHistory = []; // Array of { uci, san, from, to, captured, moved, flag }
  let lastMove = null;  // { from, to }
  let hintMove = null;  // { from, to }
  let pendingPromo = null; // { from, to, matchingMoves }
  let currentEvalWhiteCp = 0;

  // Background Web Worker
  let worker = null;
  let workerBusy = false;
  let activeRequestId = 0;
  let activeRequestRole = null; // 'ai' | 'hint'

  // Drag & Drop state
  let dragState = null;

  // DOM References
  const boardEl = document.getElementById('chessboard');
  const overlaySvgEl = document.getElementById('boardOverlaySvg');
  const dragGhostEl = document.getElementById('dragGhost');
  const promoModalEl = document.getElementById('promoModal');
  const promoChoicesEl = document.getElementById('promoChoices');
  const gameoverModalEl = document.getElementById('gameoverModal');
  const gameoverTitleEl = document.getElementById('gameoverTitle');
  const gameoverSubEl = document.getElementById('gameoverSub');

  const topBarEl = document.getElementById('topPlayerBar');
  const bottomBarEl = document.getElementById('bottomPlayerBar');
  const topAvatarEl = document.getElementById('topAvatar');
  const bottomAvatarEl = document.getElementById('bottomAvatar');
  const topNameEl = document.getElementById('topName');
  const bottomNameEl = document.getElementById('bottomName');
  const topBadgeEl = document.getElementById('topBadge');
  const bottomBadgeEl = document.getElementById('bottomBadge');
  const topCapturedEl = document.getElementById('topCaptured');
  const bottomCapturedEl = document.getElementById('bottomCaptured');
  const thinkingPillEl = document.getElementById('thinkingPill');

  const evalBarEl = document.getElementById('evalBar');
  const evalFillWhiteEl = document.getElementById('evalFillWhite');
  const evalScoreLabelEl = document.getElementById('evalScoreLabel');

  const statusBannerEl = document.getElementById('statusBanner');
  const statusTextEl = document.getElementById('statusText');
  const difficultySelectEl = document.getElementById('difficultySelect');
  const btnUndoEl = document.getElementById('btnUndo');
  const btnHintEl = document.getElementById('btnHint');
  const btnFlipEl = document.getElementById('btnFlip');
  const btnSoundEl = document.getElementById('btnSound');

  const metricDepthEl = document.getElementById('metricDepth');
  const metricSpeedEl = document.getElementById('metricSpeed');
  const metricEvalEl = document.getElementById('metricEval');
  const pvLineEl = document.getElementById('pvLine');
  const historyScrollEl = document.getElementById('historyScroll');
  const toastEl = document.getElementById('toast');

  let lastSearchParams = null;

  function runFallbackSearch(searchParams) {
    setTimeout(function () {
      if (searchParams.requestId !== activeRequestId) return;
      const fallbackEngine = EngineLib.createChessEngine({ ttBits: 18 });
      fallbackEngine.loadFEN(game.START_FEN);
      for (let i = 0; i < searchParams.moves.length; i++) {
        fallbackEngine.makeMoveUCI(searchParams.moves[i]);
      }
      const res = fallbackEngine.search({
        timeMs: Math.min(1500, searchParams.timeMs),
        maxDepth: searchParams.maxDepth,
        useBook: searchParams.useBook,
        randomBlunderCp: searchParams.randomBlunderCp
      });
      handleWorkerMessage({ data: { type: 'bestmove', requestId: searchParams.requestId, result: res } });
    }, 30);
  }

  function initWorker(resetTables) {
    try {
      if (!worker) {
        worker = EngineLib.createEngineWorker();
        worker.onmessage = handleWorkerMessage;
        worker.onerror = function () {
          try { worker.terminate(); } catch (_) {}
          worker = null;
          if (workerBusy && lastSearchParams && lastSearchParams.requestId === activeRequestId) {
            runFallbackSearch(lastSearchParams);
          }
        };
      }
      if (resetTables) {
        worker.postMessage({ type: 'reset', fen: game.START_FEN });
      }
    } catch (err) {
      worker = null;
    }
  }

  function abortActiveSearch() {
    activeRequestId++;
    activeRequestRole = null;
    if (worker && workerBusy) {
      worker.terminate();
      worker = null;
      workerBusy = false;
      initWorker(false);
    }
    workerBusy = false;
    thinkingPillEl.classList.remove('visible');
  }

  function handleWorkerMessage(e) {
    const msg = e.data || {};
    if (msg.requestId !== activeRequestId) return;

    if (msg.type === 'info' && msg.info) {
      updateTelemetryUI(msg.info);
      updateEvalBar(msg.info.score);
    } else if (msg.type === 'bestmove' && msg.result) {
      const role = activeRequestRole;
      workerBusy = false;
      activeRequestRole = null;
      thinkingPillEl.classList.remove('visible');

      updateTelemetryUI(msg.result);
      updateEvalBar(msg.result.score);

      if (role === 'ai') {
        if (msg.result.bestUCI && msg.result.bestUCI !== '0000') {
          applyMoveByUCI(msg.result.bestUCI, false);
        }
      } else if (role === 'hint') {
        if (msg.result.bestUCI && msg.result.bestUCI !== '0000') {
          const unpacked = game.unpackMove(msg.result.bestMove);
          hintMove = { from: unpacked.from, to: unpacked.to };
          renderOverlayArrow();
          showToast('Saran langkah terbaik: ' + msg.result.bestSAN);
        }
        updateControlsState();
      }
    }
  }

  function requestEngineSearch(role, customOpts) {
    const status = game.getGameStatus();
    if (status.over) return;

    abortActiveSearch();
    const reqId = ++activeRequestId;
    activeRequestRole = role;
    workerBusy = true;
    thinkingPillEl.classList.add('visible');
    updateControlsState();

    const preset = DIFFICULTIES[difficultyKey] || DIFFICULTIES.master;
    const searchParams = Object.assign({
      type: 'search',
      requestId: reqId,
      fen: game.START_FEN,
      moves: moveHistory.map(function (m) { return m.uci; }),
      timeMs: preset.timeMs,
      maxDepth: preset.maxDepth,
      useBook: preset.useBook,
      randomBlunderCp: preset.randomBlunderCp
    }, customOpts || {});

    lastSearchParams = searchParams;
    initWorker(false);
    if (worker) {
      worker.postMessage(searchParams);
    } else {
      runFallbackSearch(searchParams);
    }
  }

  // =========================================================================
  // 5. BOARD COORDINATE MAPPING & RENDERING
  // =========================================================================
  function visualTo0x88(vr, vc) {
    const r = flipped ? (7 - vr) : vr;
    const f = flipped ? (7 - vc) : vc;
    return (r << 4) | f;
  }

  function sq0x88ToVisual(sq) {
    const r = sq >> 4;
    const f = sq & 7;
    return {
      vr: flipped ? (7 - r) : r,
      vc: flipped ? (7 - f) : f
    };
  }

  function refreshLegalMoves() {
    legalMovesCache = game.getLegalMoveObjects();
  }

  function renderBoard() {
    boardEl.innerHTML = '';
    const status = game.getGameStatus();
    const checkKingSq = (!status.over && status.inCheck) || (status.over && status.reason === 'checkmate')
      ? game.getKingSq(game.getSide())
      : -1;

    // Map legal targets from selectedSq
    const targetMap = new Map();
    if (selectedSq !== -1) {
      for (let i = 0; i < legalMovesCache.length; i++) {
        const m = legalMovesCache[i];
        if (m.from === selectedSq) {
          targetMap.set(m.to, m);
        }
      }
    }

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const sq = visualTo0x88(vr, vc);
        const r = sq >> 4;
        const f = sq & 7;
        const isLight = ((r + f) & 1) === 0;

        const sqDiv = document.createElement('div');
        sqDiv.className = 'square ' + (isLight ? 'light' : 'dark');
        sqDiv.dataset.sq = sq;

        if (lastMove && (sq === lastMove.from || sq === lastMove.to)) {
          sqDiv.classList.add('last-move');
        }
        if (sq === selectedSq) {
          sqDiv.classList.add('selected');
        }
        if (sq === checkKingSq) {
          sqDiv.classList.add('in-check');
        }
        if (dragState && dragState.fromSq === sq) {
          sqDiv.classList.add('dragging-source');
        }

        // Edge coordinates
        if (vc === 0) {
          const rSpan = document.createElement('span');
          rSpan.className = 'coord-rank';
          rSpan.textContent = String(8 - r);
          sqDiv.appendChild(rSpan);
        }
        if (vr === 7) {
          const fSpan = document.createElement('span');
          fSpan.className = 'coord-file';
          fSpan.textContent = String.fromCharCode(97 + f);
          sqDiv.appendChild(fSpan);
        }

        const piece = game.getPieceAt(sq);
        if (piece !== 0 && PIECE_SVGS[piece]) {
          const pWrap = document.createElement('div');
          pWrap.className = 'piece';
          pWrap.innerHTML = PIECE_SVGS[piece];
          sqDiv.appendChild(pWrap);
        }

        if (targetMap.has(sq)) {
          const mv = targetMap.get(sq);
          const marker = document.createElement('div');
          marker.className = (piece !== 0 || mv.flag === 2) ? 'legal-ring' : 'legal-dot';
          sqDiv.appendChild(marker);
        }

        boardEl.appendChild(sqDiv);
      }
    }

    renderOverlayArrow();
    renderPlayerBars();
    renderStatusBanner(status);
    updateControlsState();
  }

  function renderOverlayArrow() {
    overlaySvgEl.innerHTML = '';
    if (!hintMove) return;

    const fromV = sq0x88ToVisual(hintMove.from);
    const toV = sq0x88ToVisual(hintMove.to);

    const x1 = (fromV.vc + 0.5) * 12.5;
    const y1 = (fromV.vr + 0.5) * 12.5;
    const x2 = (toV.vc + 0.5) * 12.5;
    const y2 = (toV.vr + 0.5) * 12.5;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const shorten = 3.2;
    const ex = x2 - (dx / len) * shorten;
    const ey = y2 - (dy / len) * shorten;

    overlaySvgEl.innerHTML = `
      <defs>
        <marker id="hintArrowHead" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto">
          <polygon points="0 0, 4 2, 0 4" fill="rgba(129, 182, 76, 0.92)" />
        </marker>
      </defs>
      <line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}"
            stroke="rgba(129, 182, 76, 0.88)" stroke-width="2.4"
            stroke-linecap="round" marker-end="url(#hintArrowHead)" />
    `;
  }

  // =========================================================================
  // 6. PLAYER BARS, CAPTURED MATERIAL, EVAL BAR & TELEMETRY
  // =========================================================================
  function computeCapturedAndMaterial() {
    const startCounts = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1, 9: 8, 10: 2, 11: 2, 12: 2, 13: 1 };
    const currentCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 9: 0, 10: 0, 11: 0, 12: 0, 13: 0 };
    const vals = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9 };

    let whiteMat = 0, blackMat = 0;
    const grid = game.getBoard8x8();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = grid[r][f];
        if (p && currentCounts[p] !== undefined) {
          currentCounts[p]++;
          if (p < 8) whiteMat += vals[p];
          else blackMat += vals[p & 7];
        }
      }
    }

    // Captured by White = missing Black pieces (ordered Q, R, B, N, P)
    const capByWhite = [];
    [13, 12, 11, 10, 9].forEach(function (bp) {
      const diff = Math.max(0, startCounts[bp] - currentCounts[bp]);
      for (let i = 0; i < diff; i++) capByWhite.push(bp);
    });

    // Captured by Black = missing White pieces
    const capByBlack = [];
    [5, 4, 3, 2, 1].forEach(function (wp) {
      const diff = Math.max(0, startCounts[wp] - currentCounts[wp]);
      for (let i = 0; i < diff; i++) capByBlack.push(wp);
    });

    return {
      capByWhite: capByWhite,
      capByBlack: capByBlack,
      diffWhite: whiteMat - blackMat
    };
  }

  function renderCapturedIcons(container, pieces, matAdv) {
    let html = '';
    for (let i = 0; i < pieces.length; i++) {
      html += `<span class="captured-piece">${PIECE_SVGS[pieces[i]]}</span>`;
    }
    if (matAdv > 0) {
      html += `<span class="material-diff">+${matAdv}</span>`;
    }
    container.innerHTML = html;
  }

  function renderPlayerBars() {
    const preset = DIFFICULTIES[difficultyKey] || DIFFICULTIES.master;
    const topIsWhite = flipped; // If flipped (Black at bottom), White is at top
    const topColor = topIsWhite ? game.WHITE : game.BLACK;
    const bottomColor = topColor ^ 1;

    const topIsAI = topColor !== playerColor;
    const mat = computeCapturedAndMaterial();
    const status = game.getGameStatus();

    // Top player
    topAvatarEl.className = 'avatar ' + (topIsAI ? 'ai' : 'human');
    topAvatarEl.textContent = topIsAI ? 'AI' : 'KM';
    topNameEl.textContent = topIsAI ? 'Nusantara AI' : 'Kamu';
    topBadgeEl.textContent = topIsAI ? preset.label : (topColor === game.WHITE ? 'Putih' : 'Hitam');
    topBadgeEl.className = 'badge' + (topIsAI && (difficultyKey === 'master' || difficultyKey === 'brutal') ? ' master' : '');
    renderCapturedIcons(
      topCapturedEl,
      topColor === game.WHITE ? mat.capByWhite : mat.capByBlack,
      topColor === game.WHITE ? mat.diffWhite : -mat.diffWhite
    );

    // Bottom player
    const bottomIsAI = !topIsAI;
    bottomAvatarEl.className = 'avatar ' + (bottomIsAI ? 'ai' : 'human');
    bottomAvatarEl.textContent = bottomIsAI ? 'AI' : 'KM';
    bottomNameEl.textContent = bottomIsAI ? 'Nusantara AI' : 'Kamu';
    bottomBadgeEl.textContent = bottomIsAI ? preset.label : (bottomColor === game.WHITE ? 'Putih' : 'Hitam');
    bottomBadgeEl.className = 'badge' + (bottomIsAI && (difficultyKey === 'master' || difficultyKey === 'brutal') ? ' master' : '');
    renderCapturedIcons(
      bottomCapturedEl,
      bottomColor === game.WHITE ? mat.capByWhite : mat.capByBlack,
      bottomColor === game.WHITE ? mat.diffWhite : -mat.diffWhite
    );

    // Turn highlight
    topBarEl.classList.toggle('active-turn', !status.over && game.getSide() === topColor);
    bottomBarEl.classList.toggle('active-turn', !status.over && game.getSide() === bottomColor);
  }

  function formatEvalText(whiteScoreCp) {
    if (Math.abs(whiteScoreCp) > game.MATE_THRESHOLD) {
      const plies = game.MATE_SCORE - Math.abs(whiteScoreCp);
      const moves = Math.max(1, Math.ceil(plies / 2));
      return (whiteScoreCp > 0 ? '+M' : '-M') + moves;
    }
    const pawns = (whiteScoreCp / 100).toFixed(1);
    return (whiteScoreCp > 0 ? '+' : '') + pawns;
  }

  function updateEvalBar(whiteScoreCp) {
    currentEvalWhiteCp = whiteScoreCp;
    let pct = 50;
    if (Math.abs(whiteScoreCp) > game.MATE_THRESHOLD) {
      pct = whiteScoreCp > 0 ? 100 : 0;
    } else {
      // Smooth sigmoid mapping centipawns -> [4%, 96%]
      const clamped = Math.max(-1200, Math.min(1200, whiteScoreCp));
      pct = 50 + (50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1));
      pct = Math.max(4, Math.min(96, pct));
    }

    evalBarEl.classList.toggle('flipped', flipped);
    evalFillWhiteEl.style.height = pct.toFixed(1) + '%';

    const txt = formatEvalText(whiteScoreCp).replace('+', '');
    evalScoreLabelEl.textContent = txt;
    const whiteAdv = whiteScoreCp >= 0;
    const putBottom = flipped ? !whiteAdv : whiteAdv;
    evalScoreLabelEl.className = 'eval-score-label ' + (putBottom ? 'bottom' : 'top');
  }

  function updateTelemetryUI(info) {
    if (!info) return;
    if (info.fromBook) {
      metricDepthEl.textContent = 'Buku';
      metricSpeedEl.textContent = 'Instan';
    } else {
      metricDepthEl.textContent = info.depth + (info.selDepth ? '/' + info.selDepth : '');
      if (info.nps >= 1000000) {
        metricSpeedEl.textContent = (info.nps / 1000000).toFixed(2) + ' jt/s';
      } else if (info.nps >= 1000) {
        metricSpeedEl.textContent = Math.round(info.nps / 1000) + ' rb/s';
      } else {
        metricSpeedEl.textContent = (info.nps || 0) + '/s';
      }
    }
    metricEvalEl.textContent = formatEvalText(info.score || 0);
    if (info.pvSAN && info.pvSAN.length > 0) {
      pvLineEl.textContent = 'Prediksi: ' + info.pvSAN.slice(0, 8).join(' ');
    }
  }

  function renderHistory() {
    if (moveHistory.length === 0) {
      historyScrollEl.innerHTML = '<div class="history-empty">Belum ada langkah. Klik atau geser bidak untuk mulai!</div>';
      return;
    }

    let html = '';
    for (let i = 0; i < moveHistory.length; i += 2) {
      const moveNo = (i >> 1) + 1;
      const wMove = moveHistory[i];
      const bMove = moveHistory[i + 1];
      const wLatest = i === moveHistory.length - 1 ? ' latest' : '';
      const bLatest = (i + 1) === moveHistory.length - 1 ? ' latest' : '';

      html += `<div class="move-row">
        <span class="move-num">${moveNo}.</span>
        <span class="move-cell${wLatest}">${wMove.san}</span>
        <span class="move-cell${bLatest}">${bMove ? bMove.san : ''}</span>
      </div>`;
    }
    historyScrollEl.innerHTML = html;
    historyScrollEl.scrollTop = historyScrollEl.scrollHeight;
  }

  function renderStatusBanner(status) {
    statusBannerEl.classList.remove('check', 'over');

    if (status.over) {
      statusBannerEl.classList.add('over');
      let title = '';
      let sub = '';

      if (status.reason === 'checkmate') {
        const winnerColor = status.result === 'white' ? game.WHITE : game.BLACK;
        const playerWon = winnerColor === playerColor;
        title = playerWon ? 'Skakmat — Kamu Menang!' : 'Skakmat — Nusantara AI Menang!';
        sub = (status.result === 'white' ? 'Putih' : 'Hitam') + ' menang lewat skakmat.';
      } else if (status.reason === 'stalemate') {
        title = 'Remis — Stalemate';
        sub = 'Tidak ada langkah legal tersisa dan raja tidak sedang skak.';
      } else if (status.reason === 'repetition') {
        title = 'Remis — Pengulangan 3 Kali';
        sub = 'Posisi yang sama telah terulang tiga kali.';
      } else if (status.reason === 'fifty_move') {
        title = 'Remis — Aturan 50 Langkah';
        sub = '50 langkah tanpa pemukulan bidak atau dorongan pion.';
      } else {
        title = 'Remis — Materi Tidak Cukup';
        sub = 'Bidak tersisa tidak cukup untuk memaksakan skakmat.';
      }

      statusTextEl.textContent = title;
      gameoverTitleEl.textContent = title;
      gameoverSubEl.textContent = sub;
      gameoverModalEl.classList.add('open');
      return;
    }

    gameoverModalEl.classList.remove('open');

    const turnSide = game.getSide();
    const isPlayerTurn = turnSide === playerColor;
    const colorName = turnSide === game.WHITE ? 'Putih' : 'Hitam';

    if (status.inCheck) {
      statusBannerEl.classList.add('check');
      statusTextEl.textContent = isPlayerTurn
        ? `SKAK! Giliran Kamu (${colorName})`
        : `SKAK! Nusantara AI (${colorName}) sedang berpikir...`;
    } else {
      statusTextEl.textContent = isPlayerTurn
        ? `Giliran Kamu (${colorName})`
        : `Nusantara AI (${colorName}) sedang berpikir...`;
    }
  }

  function updateControlsState() {
    const status = game.getGameStatus();
    const playerHasMoved = moveHistory.some(function (_, idx) {
      const moverColor = (idx & 1) === 0 ? game.WHITE : game.BLACK;
      return moverColor === playerColor;
    });
    btnUndoEl.disabled = !playerHasMoved;
    btnHintEl.disabled = status.over || workerBusy || game.getSide() !== playerColor;
  }

  // =========================================================================
  // 7. EXECUTING MOVES, PROMOTION, UNDO & NEW GAME
  // =========================================================================
  function applyMoveByUCI(uci, isHuman) {
    const applied = game.makeMoveUCI(uci);
    if (!applied) return false;

    moveHistory.push(applied);
    lastMove = { from: applied.from, to: applied.to };
    selectedSq = -1;
    hintMove = null;
    refreshLegalMoves();

    const status = game.getGameStatus();
    if (status.over) {
      playSound('gameover');
    } else if (status.inCheck) {
      playSound('check');
    } else if (applied.flag === 3 || applied.flag === 4) {
      playSound('castle');
    } else if (applied.captured !== 0) {
      playSound('capture');
    } else {
      playSound('move');
    }

    // Quick static eval update after human move so bar responds smoothly
    if (isHuman) {
      const rawEval = game.evaluate() - 10;
      const whitePov = game.getSide() === game.WHITE ? rawEval : -rawEval;
      updateEvalBar(whitePov);
    }

    renderHistory();
    renderBoard();

    // Trigger AI reply if game continues and it's AI's turn
    if (!status.over && game.getSide() !== playerColor) {
      requestEngineSearch('ai');
    }
    return true;
  }

  function attemptHumanMove(fromSq, toSq) {
    if (game.getSide() !== playerColor || workerBusy) return false;

    const matching = legalMovesCache.filter(function (m) {
      return m.from === fromSq && m.to === toSq;
    });
    if (matching.length === 0) return false;

    // Pawn promotion check (4 choices)
    if (matching.length > 1 && matching[0].promo !== 0) {
      openPromotionModal(fromSq, toSq, matching);
      return true;
    }

    return applyMoveByUCI(matching[0].uci, true);
  }

  function openPromotionModal(fromSq, toSq, matchingMoves) {
    pendingPromo = { from: fromSq, to: toSq, matchingMoves: matchingMoves };
    promoChoicesEl.innerHTML = '';

    // Order: Queen (5), Rook (4), Bishop (3), Knight (2)
    const order = [5, 4, 3, 2];
    const colorBit = playerColor << 3;

    order.forEach(function (promoType) {
      const mv = matchingMoves.find(function (m) { return m.promo === promoType; });
      if (!mv) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      btn.innerHTML = PIECE_SVGS[promoType | colorBit];
      btn.addEventListener('click', function () {
        promoModalEl.classList.remove('open');
        pendingPromo = null;
        applyMoveByUCI(mv.uci, true);
      });
      promoChoicesEl.appendChild(btn);
    });

    promoModalEl.classList.add('open');
  }

  function startNewGame(chosenSide) {
    abortActiveSearch();
    promoModalEl.classList.remove('open');
    gameoverModalEl.classList.remove('open');
    pendingPromo = null;

    if (chosenSide === 'random') {
      playerColor = Math.random() < 0.5 ? game.WHITE : game.BLACK;
    } else if (chosenSide === 'black') {
      playerColor = game.BLACK;
    } else {
      playerColor = game.WHITE;
    }

    flipped = (playerColor === game.BLACK);
    game.clearTables();
    game.loadFEN(game.START_FEN);
    initWorker(true);

    moveHistory = [];
    lastMove = null;
    hintMove = null;
    selectedSq = -1;
    refreshLegalMoves();

    metricDepthEl.textContent = '-';
    metricSpeedEl.textContent = '-';
    metricEvalEl.textContent = '0.0';
    pvLineEl.textContent = 'Prediksi: Siap bertanding';
    updateEvalBar(0);
    renderHistory();
    renderBoard();

    if (playerColor === game.BLACK) {
      requestEngineSearch('ai');
    }
  }

  function handleUndo() {
    if (moveHistory.length === 0) return;
    abortActiveSearch();
    gameoverModalEl.classList.remove('open');
    promoModalEl.classList.remove('open');

    // Undo at least 1 ply; if still AI's turn and moves remain, undo 1 more ply so it's player's turn
    game.unmakeMove();
    moveHistory.pop();

    if (game.getSide() !== playerColor && moveHistory.length > 0) {
      game.unmakeMove();
      moveHistory.pop();
    }

    const prev = moveHistory.length > 0 ? moveHistory[moveHistory.length - 1] : null;
    lastMove = prev ? { from: prev.from, to: prev.to } : null;
    hintMove = null;
    selectedSq = -1;
    refreshLegalMoves();

    const rawEval = game.evaluate() - 10;
    updateEvalBar(game.getSide() === game.WHITE ? rawEval : -rawEval);
    renderHistory();
    renderBoard();

    if (game.getSide() !== playerColor) {
      requestEngineSearch('ai');
    }
  }

  // =========================================================================
  // 8. POINTER / CLICK & DRAG-AND-DROP INTERACTIONS
  // =========================================================================
  function getSquareFromPoint(clientX, clientY) {
    const rect = boardEl.getBoundingClientRect();
    if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) {
      return -1;
    }
    const vc = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
    const vr = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
    return visualTo0x88(vr, vc);
  }

  function isOwnPiece(piece) {
    if (piece === 0) return false;
    return (piece >>> 3) === playerColor;
  }

  boardEl.addEventListener('pointerdown', function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (promoModalEl.classList.contains('open')) return;

    const status = game.getGameStatus();
    if (status.over || workerBusy || game.getSide() !== playerColor) return;

    const sq = getSquareFromPoint(e.clientX, e.clientY);
    if (sq === -1) return;

    const piece = game.getPieceAt(sq);

    // If a piece is already selected and user clicks a legal destination square, move immediately!
    if (selectedSq !== -1 && sq !== selectedSq) {
      if (attemptHumanMove(selectedSq, sq)) {
        e.preventDefault();
        return;
      }
    }

    if (isOwnPiece(piece)) {
      e.preventDefault();
      const wasAlreadySelected = (selectedSq === sq);
      selectedSq = sq;
      renderBoard();

      // Begin drag session
      const sqSize = boardEl.getBoundingClientRect().width / 8;
      dragState = {
        pointerId: e.pointerId,
        fromSq: sq,
        piece: piece,
        startX: e.clientX,
        startY: e.clientY,
        movedEnough: false,
        wasAlreadySelected: wasAlreadySelected,
        hoverSq: sq
      };

      dragGhostEl.style.width = (sqSize * 0.96) + 'px';
      dragGhostEl.style.height = (sqSize * 0.96) + 'px';
      dragGhostEl.innerHTML = PIECE_SVGS[piece];
      boardEl.setPointerCapture(e.pointerId);
    } else {
      selectedSq = -1;
      renderBoard();
    }
  });

  boardEl.addEventListener('pointermove', function (e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;

    const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
    if (!dragState.movedEnough && dist > 5) {
      dragState.movedEnough = true;
      dragGhostEl.style.display = 'block';
      const srcEl = boardEl.querySelector(`[data-sq="${dragState.fromSq}"]`);
      if (srcEl) srcEl.classList.add('dragging-source');
    }

    if (dragState.movedEnough) {
      dragGhostEl.style.left = e.clientX + 'px';
      dragGhostEl.style.top = e.clientY + 'px';

      const targetSq = getSquareFromPoint(e.clientX, e.clientY);
      if (targetSq !== dragState.hoverSq) {
        const prevHover = boardEl.querySelector('.square.drag-hover');
        if (prevHover) prevHover.classList.remove('drag-hover');
        dragState.hoverSq = targetSq;
        if (targetSq !== -1) {
          const nextHover = boardEl.querySelector(`[data-sq="${targetSq}"]`);
          if (nextHover) nextHover.classList.add('drag-hover');
        }
      }
    }
  });

  function finishDrag(e) {
    if (!dragState || (e.pointerId !== undefined && e.pointerId !== dragState.pointerId)) return;

    const ds = dragState;
    dragState = null;
    dragGhostEl.style.display = 'none';

    try {
      boardEl.releasePointerCapture(ds.pointerId);
    } catch (_) {}

    if (ds.movedEnough) {
      const dropSq = getSquareFromPoint(e.clientX, e.clientY);
      if (dropSq !== -1 && dropSq !== ds.fromSq) {
        if (attemptHumanMove(ds.fromSq, dropSq)) {
          return;
        }
      }
      renderBoard();
    } else if (ds.wasAlreadySelected) {
      // Clicking the already-selected piece toggles selection off
      selectedSq = -1;
      renderBoard();
    }
  }

  boardEl.addEventListener('pointerup', finishDrag);
  boardEl.addEventListener('pointercancel', finishDrag);

  promoModalEl.addEventListener('click', function (e) {
    if (e.target === promoModalEl) {
      promoModalEl.classList.remove('open');
      pendingPromo = null;
      renderBoard();
    }
  });

  // =========================================================================
  // 9. UI BUTTONS & EXPORT UTILITIES
  // =========================================================================
  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2200);
  }

  difficultySelectEl.addEventListener('change', function () {
    difficultyKey = difficultySelectEl.value;
    renderPlayerBars();
    const preset = DIFFICULTIES[difficultyKey];
    showToast('Level AI diubah ke: ' + preset.label);
  });

  document.getElementById('btnNewWhite').addEventListener('click', function () { startNewGame('white'); });
  document.getElementById('btnNewBlack').addEventListener('click', function () { startNewGame('black'); });
  document.getElementById('btnNewRandom').addEventListener('click', function () { startNewGame('random'); });
  document.getElementById('btnRematch').addEventListener('click', function () {
    startNewGame(playerColor === game.WHITE ? 'white' : 'black');
  });
  document.getElementById('btnCloseGameover').addEventListener('click', function () {
    gameoverModalEl.classList.remove('open');
  });

  btnUndoEl.addEventListener('click', handleUndo);

  btnFlipEl.addEventListener('click', function () {
    flipped = !flipped;
    updateEvalBar(currentEvalWhiteCp);
    renderBoard();
  });

  btnHintEl.addEventListener('click', function () {
    if (workerBusy || game.getSide() !== playerColor) return;
    requestEngineSearch('hint', { timeMs: 1200, maxDepth: 22, useBook: true, randomBlunderCp: 0 });
  });

  btnSoundEl.addEventListener('click', function () {
    soundEnabled = !soundEnabled;
    btnSoundEl.textContent = soundEnabled ? 'Suara: ON' : 'Suara: OFF';
  });

  document.getElementById('btnCopyFEN').addEventListener('click', function () {
    const fen = game.getFEN();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(fen).then(function () {
        showToast('FEN berhasil disalin!');
      });
    } else {
      window.prompt('Salin FEN posisi ini:', fen);
    }
  });

  document.getElementById('btnCopyPGN').addEventListener('click', function () {
    let pgn = '[Event "Pertandingan vs Nusantara AI"]\n';
    pgn += `[White "${playerColor === game.WHITE ? 'Kamu' : 'Nusantara AI'}"]\n`;
    pgn += `[Black "${playerColor === game.BLACK ? 'Kamu' : 'Nusantara AI'}"]\n\n`;

    const parts = [];
    for (let i = 0; i < moveHistory.length; i += 2) {
      const no = (i >> 1) + 1;
      let chunk = no + '. ' + moveHistory[i].san;
      if (moveHistory[i + 1]) chunk += ' ' + moveHistory[i + 1].san;
      parts.push(chunk);
    }
    pgn += parts.join(' ');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(pgn).then(function () {
        showToast('Notasi PGN berhasil disalin!');
      });
    } else {
      window.prompt('Salin PGN pertandingan ini:', pgn);
    }
  });

  // Theme Switcher
  document.querySelectorAll('.theme-dot').forEach(function (dot) {
    dot.addEventListener('click', function () {
      document.querySelectorAll('.theme-dot').forEach(function (d) { d.classList.remove('active'); });
      dot.classList.add('active');
      const theme = dot.dataset.theme;
      if (theme === 'green') document.body.removeAttribute('data-theme');
      else document.body.setAttribute('data-theme', theme);
    });
  });

  // Boot initial game
  startNewGame('white');
})();

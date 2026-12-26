/**
 * Nusantara Chess Engine — Pure From-Scratch JavaScript Chess Engine
 *
 * Architecture highlights:
 * - 0x88 Mailbox Board Representation (zero BigInt overhead, fast 32-bit V8 SMI math)
 * - Packed 28-bit Integer Moves + Pre-allocated Move/Undo TypedArray Stacks (zero GC pressure)
 * - Full FIDE Rules: Castling, En Passant, Promotions, 50-move, 3-fold Repetition, Insufficient Material
 * - True 64-bit Split Zobrist Hashing (hashLo / hashHi) + Separate Pawn Zobrist Hash
 * - Incremental PeSTO Tapered Evaluation (Middlegame / Endgame) + Pawn Structure Hash Table
 *   + Bishop Pair + Rook Open/Semi-Open Files + King Pawn Shield + Endgame Mop-Up
 * - Iterative Deepening + Aspiration Windows + Principal Variation Search (PVS)
 * - Flat TypedArray Transposition Table (1M entries)
 * - Check Extensions, Reverse Futility Pruning, Null-Move Pruning, Late Move Reductions (LMR)
 * - Quiescence Search with Delta Pruning & Check Evasion handling
 * - MVV-LVA, Killer Moves, Countermove Heuristic, Gravity History Heuristic
 * - Transposition-aware Zobrist Opening Book
 * - Blob Web Worker generator so background multi-threading works even over offline file:// URLs
 */
(function (root) {
  'use strict';

  function createChessEngine(options) {
    options = options || {};

    // =========================================================================
    // 1. CONSTANTS & ENCODINGS
    // =========================================================================
    const WHITE = 0;
    const BLACK = 1;

    const EMPTY = 0;
    const PAWN = 1;
    const KNIGHT = 2;
    const BISHOP = 3;
    const ROOK = 4;
    const QUEEN = 5;
    const KING = 6;

    const WPAWN = 1, WKNIGHT = 2, WBISHOP = 3, WROOK = 4, WQUEEN = 5, WKING = 6;
    const BPAWN = 9, BKNIGHT = 10, BBISHOP = 11, BROOK = 12, BQUEEN = 13, BKING = 14;

    const CASTLE_WK = 1;
    const CASTLE_WQ = 2;
    const CASTLE_BK = 4;
    const CASTLE_BQ = 8;

    const FLAG_NONE = 0;
    const FLAG_DOUBLE_PAWN = 1;
    const FLAG_EP = 2;
    const FLAG_CASTLE_K = 3;
    const FLAG_CASTLE_Q = 4;

    const INF = 32000;
    const MATE_SCORE = 30000;
    const MATE_THRESHOLD = 29000;
    const MAX_PLY = 96;
    const MAX_HIST = 1024;

    const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    const KNIGHT_OFFSETS = [-33, -31, -18, -14, 14, 18, 31, 33];
    const BISHOP_OFFSETS = [-17, -15, 15, 17];
    const ROOK_OFFSETS = [-16, -1, 1, 16];
    const KING_OFFSETS = [-17, -16, -15, -1, 1, 15, 16, 17];

    const PIECE_CHARS = '.PNBRQK..pnbrqk';
    const PROMO_CHARS = ['', '', 'n', 'b', 'r', 'q'];
    const SAN_PIECE = ['', '', 'N', 'B', 'R', 'Q', 'K'];

    // Phase weights for tapered evaluation (max = 24)
    const PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 0, 0, 0, 0, 1, 1, 2, 4, 0];

    // Material ordering values (centipawns) for SEE/MVV-LVA/Delta pruning
    const SEE_VAL = [0, 100, 320, 330, 500, 950, 20000, 0, 0, 100, 320, 330, 500, 950, 20000];

    // =========================================================================
    // 2. PESTO PIECE-SQUARE TABLES (Texel-tuned Middlegame & Endgame)
    // =========================================================================
    const MG_BASE = [0, 82, 337, 365, 477, 1025, 0];
    const EG_BASE = [0, 94, 281, 297, 512, 936, 0];

    const MG_PST_RAW = [
      null,
      // PAWN
      [
          0,   0,   0,   0,   0,   0,   0,   0,
         98, 134,  61,  95,  68, 126,  34, -11,
         -6,   7,  26,  31,  65,  56,  25, -20,
        -14,  13,   6,  21,  23,  12,  17, -23,
        -27,  -2,  -5,  12,  17,   6,  10, -25,
        -26,  -4,  -4, -10,   3,   3,  33, -12,
        -35,  -1, -20, -23, -15,  24,  38, -22,
          0,   0,   0,   0,   0,   0,   0,   0
      ],
      // KNIGHT
      [
        -167, -89, -34, -49,  61, -97, -15, -107,
         -73, -41,  72,  36,  23,  62,   7,  -17,
         -47,  60,  37,  65,  84, 129,  73,   44,
          -9,  17,  19,  53,  37,  69,  18,   22,
         -13,   4,  16,  13,  28,  19,  21,   -8,
         -23,  -9,  12,  10,  19,  17,  25,  -16,
         -29, -53, -12,  -3,  -1,  18, -14,  -19,
        -105, -21, -58, -33, -17, -28, -19,  -23
      ],
      // BISHOP
      [
        -29,   4, -82, -37, -25, -42,   7,  -8,
        -26,  16, -18, -13,  30,  59,  18, -47,
        -16,  37,  43,  40,  35,  50,  37,  -2,
         -4,   5,  19,  50,  37,  37,   7,  -2,
         -6,  13,  13,  26,  34,  12,  10,   4,
          0,  15,  15,  15,  14,  27,  18,  10,
          4,  15,  16,   0,   7,  21,  33,   1,
        -33,  -3, -14, -21, -13, -12, -39, -21
      ],
      // ROOK
      [
         32,  42,  32,  51,  63,   9,  31,  43,
         27,  32,  58,  62,  80,  67,  26,  44,
         -5,  19,  26,  36,  17,  45,  61,  16,
        -24, -11,   7,  26,  24,  35,  -8, -20,
        -36, -26, -12,  -1,   9,  -7,   6, -23,
        -45, -25, -16, -17,   3,   0,  -5, -33,
        -44, -16, -20,  -9,  -1,  11,  -6, -71,
        -19, -13,   1,  17,  16,   7, -37, -26
      ],
      // QUEEN
      [
        -28,   0,  29,  12,  59,  44,  43,  45,
        -24, -39,  -5,   1, -16,  57,  28,  54,
        -13, -17,   7,   8,  29,  56,  47,  57,
        -27, -27, -16, -16,  -1,  17,  -2,   1,
         -9, -26,  -9, -10,  -2,  -4,   3,  -3,
        -14,   2, -11,  -2,  -5,   2,  14,   5,
        -35,  -8,  11,   2,   8,  15,  -3,   1,
         -1, -18,  -9,  10, -15, -25, -31, -50
      ],
      // KING
      [
        -65,  23,  16, -15, -56, -34,   2,  13,
         29,  -1, -20,  -7,  -8,  -4, -38, -29,
         -9,  24,   2, -16, -20,   6,  22, -22,
        -17, -20, -12, -27, -30, -25, -14, -36,
        -49,  -1, -27, -39, -46, -44, -33, -51,
        -14, -14, -22, -46, -44, -30, -15, -27,
          1,   7,  -8, -64, -43, -16,   9,   8,
        -15,  36,  12, -54,   8, -28,  24,  14
      ]
    ];

    const EG_PST_RAW = [
      null,
      // PAWN
      [
          0,   0,   0,   0,   0,   0,   0,   0,
        178, 173, 158, 134, 147, 132, 165, 187,
         94, 100,  85,  67,  56,  53,  82,  84,
         32,  24,  13,   5,  -2,   4,  17,  17,
         13,   9,  -3,  -7,  -7,  -8,   3,  -1,
          4,   7,  -6,   1,   0,  -5,  -1,  -8,
         13,   8,   8,  10,  13,   0,   2,  -7,
          0,   0,   0,   0,   0,   0,   0,   0
      ],
      // KNIGHT
      [
        -58, -38, -13, -28, -31, -27, -63, -99,
        -25,  -8, -25,  -2,  -9, -25, -24, -52,
        -24, -20,  10,   9,  -1,  -9, -19, -41,
        -17,   3,  22,  22,  22,  11,   8, -18,
        -18,  -6,  16,  25,  16,  17,   4, -18,
        -23,  -3,  -1,  15,  10,  -3, -20, -22,
        -42, -20, -10,  -5,  -2, -20, -23, -44,
        -29, -51, -23, -15, -22, -18, -50, -64
      ],
      // BISHOP
      [
        -14, -21, -11,  -8,  -7,  -9, -17, -24,
         -8,  -4,   7, -12,  -3, -13,  -4, -14,
          2,  -8,   0,  -1,  -2,   6,   0,   4,
         -3,   9,  12,   9,  14,  10,   3,   2,
         -6,   3,  13,  19,   7,  10,  -3,  -9,
        -12,  -3,   8,  10,  13,   3,  -7, -15,
        -14, -18,  -7,  -1,   4,  -9, -15, -27,
        -23,  -9, -23,  -5,  -9, -16,  -5, -17
      ],
      // ROOK
      [
         13,  10,  18,  15,  12,  12,   8,   5,
         11,  13,  13,  11,  -3,   3,   8,   3,
          7,   7,   7,   5,   4,  -3,  -5,  -3,
          4,   3,  13,   1,   2,   1,  -1,   2,
          3,   5,   8,   4,  -5,  -6,  -8, -11,
         -4,   0,  -5,  -1,  -7, -12,  -8, -16,
         -6,  -6,   0,   2,  -9,  -9, -11,  -3,
         -9,   2,   3,  -1,  -5, -13,   4, -20
      ],
      // QUEEN
      [
         -9,  22,  22,  27,  27,  19,  10,  20,
        -17,  20,  32,  41,  58,  25,  30,   0,
        -20,   6,   9,  49,  47,  35,  19,   9,
          3,  22,  24,  45,  57,  40,  57,  36,
        -18,  28,  19,  47,  31,  34,  39,  23,
        -16, -27,  15,   6,   9,  17,  10,   5,
        -22, -23, -30, -16, -16, -23, -36, -32,
        -33, -28, -22, -43,  -5, -32, -20, -41
      ],
      // KING
      [
        -74, -35, -18, -18, -11,  15,   4, -17,
        -12,  17,  14,  17,  17,  38,  23,  11,
         10,  17,  23,  15,  20,  45,  44,  13,
         -8,  22,  24,  27,  26,  33,  26,   3,
        -18,  -4,  21,  24,  27,  23,   9, -11,
        -19,  -3,  11,  21,  23,  16,   7,  -9,
        -27, -11,   4,  13,  14,   4,  -5, -17,
        -53, -34, -21, -11, -28, -14, -24, -43
      ]
    ];

    // Pre-bake 0x88 lookup tables: MG_TABLE[piece * 128 + sq0x88]
    const MG_TABLE = new Int16Array(15 * 128);
    const EG_TABLE = new Int16Array(15 * 128);
    const CENTER_DIST = new Uint8Array(128);

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = (r << 4) | f;
        const sq64 = (r << 3) | f;
        const flip64 = sq64 ^ 56;
        // Center Manhattan distance (multiplied by 2 to stay integer: |2r - 7| + |2f - 7|, range 2..14)
        CENTER_DIST[sq] = Math.abs(2 * r - 7) + Math.abs(2 * f - 7);
        for (let t = 1; t <= 6; t++) {
          const wp = t;
          const bp = t | 8;
          MG_TABLE[(wp << 7) | sq] = MG_BASE[t] + MG_PST_RAW[t][sq64];
          EG_TABLE[(wp << 7) | sq] = EG_BASE[t] + EG_PST_RAW[t][sq64];
          MG_TABLE[(bp << 7) | sq] = MG_BASE[t] + MG_PST_RAW[t][flip64];
          EG_TABLE[(bp << 7) | sq] = EG_BASE[t] + EG_PST_RAW[t][flip64];
        }
      }
    }

    // Castling rights mask on move from/to
    const CASTLE_MASK = new Uint8Array(128);
    CASTLE_MASK.fill(15);
    CASTLE_MASK[0x70] = 15 ^ CASTLE_WQ;
    CASTLE_MASK[0x74] = 15 ^ (CASTLE_WK | CASTLE_WQ);
    CASTLE_MASK[0x77] = 15 ^ CASTLE_WK;
    CASTLE_MASK[0x00] = 15 ^ CASTLE_BQ;
    CASTLE_MASK[0x04] = 15 ^ (CASTLE_BK | CASTLE_BQ);
    CASTLE_MASK[0x07] = 15 ^ CASTLE_BK;

    // =========================================================================
    // 3. DETERMINISTIC PRNG & 64-BIT ZOBRIST KEYS
    // =========================================================================
    let prngState = 0x9E3779B9;
    function rand32() {
      let x = prngState | 0;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      prngState = x;
      return x >>> 0;
    }

    const ZOB_PIECE_LO = new Uint32Array(15 * 128);
    const ZOB_PIECE_HI = new Uint32Array(15 * 128);
    for (let p = 1; p <= 14; p++) {
      if ((p & 7) >= 1 && (p & 7) <= 6) {
        for (let r = 0; r < 8; r++) {
          for (let f = 0; f < 8; f++) {
            const idx = (p << 7) | (r << 4) | f;
            ZOB_PIECE_LO[idx] = rand32();
            ZOB_PIECE_HI[idx] = rand32();
          }
        }
      }
    }
    const ZOB_CASTLE_LO = new Uint32Array(16);
    const ZOB_CASTLE_HI = new Uint32Array(16);
    for (let i = 0; i < 16; i++) {
      ZOB_CASTLE_LO[i] = rand32();
      ZOB_CASTLE_HI[i] = rand32();
    }
    const ZOB_EP_LO = new Uint32Array(9); // 0..7 files, 8 = none (0)
    const ZOB_EP_HI = new Uint32Array(9);
    for (let i = 0; i < 8; i++) {
      ZOB_EP_LO[i] = rand32();
      ZOB_EP_HI[i] = rand32();
    }
    const ZOB_SIDE_LO = rand32();
    const ZOB_SIDE_HI = rand32();

    // =========================================================================
    // 4. BOARD STATE & PRE-ALLOCATED UNDO / MOVE STACKS
    // =========================================================================
    const board = new Uint8Array(128);
    const pieceCount = new Uint8Array(15);
    const kingSq = new Int32Array(2);
    const mgScore = new Int32Array(2);
    const egScore = new Int32Array(2);

    let side = WHITE;
    let castle = 0;
    let epSq = -1;
    let fiftyMove = 0;
    let fullMove = 1;
    let gamePhase = 0;
    let hashLo = 0;
    let hashHi = 0;
    let pawnLo = 0;
    let pawnHi = 0;
    let histPly = 0;

    // Undo stacks
    const histMove = new Int32Array(MAX_HIST);
    const histCastle = new Uint8Array(MAX_HIST);
    const histEp = new Int8Array(MAX_HIST);
    const histFifty = new Uint16Array(MAX_HIST);
    const histHashLo = new Uint32Array(MAX_HIST);
    const histHashHi = new Uint32Array(MAX_HIST);
    const histPawnLo = new Uint32Array(MAX_HIST);
    const histPawnHi = new Uint32Array(MAX_HIST);
    const histMgW = new Int32Array(MAX_HIST);
    const histMgB = new Int32Array(MAX_HIST);
    const histEgW = new Int32Array(MAX_HIST);
    const histEgB = new Int32Array(MAX_HIST);
    const histPhase = new Int16Array(MAX_HIST);

    // Search move generation stacks (256 moves max per ply)
    const MOVE_STACK = new Int32Array(MAX_PLY * 256);
    const SCORE_STACK = new Int32Array(MAX_PLY * 256);

    // =========================================================================
    // 5. TRANSPOSITION TABLE & PAWN HASH TABLE & HEURISTIC TABLES
    // =========================================================================
    const TT_BITS = options.ttBits || 20; // 2^20 = 1,048,576 entries (~14 MB)
    const TT_SIZE = 1 << TT_BITS;
    const TT_MASK = TT_SIZE - 1;
    const TT_EXACT = 1;
    const TT_ALPHA = 2;
    const TT_BETA = 3;

    const ttSig = new Uint32Array(TT_SIZE);
    const ttMove = new Int32Array(TT_SIZE);
    const ttScore = new Int16Array(TT_SIZE);
    const ttDepth = new Int8Array(TT_SIZE);
    const ttFlag = new Uint8Array(TT_SIZE);

    const PAWN_TT_SIZE = 1 << 15; // 32,768 entries
    const PAWN_TT_MASK = PAWN_TT_SIZE - 1;
    const pawnSig = new Uint32Array(PAWN_TT_SIZE);
    const pawnMgVal = new Int16Array(PAWN_TT_SIZE);
    const pawnEgVal = new Int16Array(PAWN_TT_SIZE);
    const pawnValid = new Uint8Array(PAWN_TT_SIZE);

    const killer1 = new Int32Array(MAX_PLY);
    const killer2 = new Int32Array(MAX_PLY);
    const historyTable = new Int32Array(2 * 128 * 128);
    const counterMoves = new Int32Array(15 * 128);
    const evalStack = new Int32Array(MAX_PLY);

    // Triangular PV table so we always display full clean Principal Variation
    const pvTable = new Int32Array(MAX_PLY * MAX_PLY);
    const pvLength = new Uint8Array(MAX_PLY);

    function clearTables() {
      ttSig.fill(0);
      ttMove.fill(0);
      ttScore.fill(0);
      ttDepth.fill(0);
      ttFlag.fill(0);
      pawnValid.fill(0);
      killer1.fill(0);
      killer2.fill(0);
      historyTable.fill(0);
      counterMoves.fill(0);
    }

    // =========================================================================
    // 6. PACKED MOVE HELPERS
    // =========================================================================
    function packMove(from, to, captured, promo, flag, moved) {
      return from | (to << 7) | (captured << 14) | (promo << 18) | (flag << 21) | (moved << 24);
    }

    function moveFrom(m) { return m & 0x7F; }
    function moveTo(m) { return (m >>> 7) & 0x7F; }
    function moveCaptured(m) { return (m >>> 14) & 0xF; }
    function movePromo(m) { return (m >>> 18) & 0x7; }
    function moveFlag(m) { return (m >>> 21) & 0x7; }
    function moveMoved(m) { return (m >>> 24) & 0xF; }

    function algebraicToSq(str) {
      if (!str || str.length < 2) return -1;
      const f = str.charCodeAt(0) - 97;
      const r = 56 - str.charCodeAt(1);
      if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
      return (r << 4) | f;
    }

    function sqToAlgebraic(sq) {
      if (sq < 0 || (sq & 0x88) !== 0) return '-';
      return String.fromCharCode(97 + (sq & 7)) + String.fromCharCode(56 - (sq >> 4));
    }

    function moveToUCI(m) {
      if (!m) return '0000';
      return sqToAlgebraic(m & 0x7F) + sqToAlgebraic((m >>> 7) & 0x7F) + PROMO_CHARS[(m >>> 18) & 0x7];
    }

    // =========================================================================
    // 7. STATE RECOMPUTATION & FEN PARSER / SERIALIZER
    // =========================================================================
    function recomputeDerivedState() {
      pieceCount.fill(0);
      mgScore[0] = 0; mgScore[1] = 0;
      egScore[0] = 0; egScore[1] = 0;
      gamePhase = 0;
      let hLo = 0, hHi = 0;
      let pLo = 0, pHi = 0;

      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const sq = (r << 4) | f;
          const p = board[sq];
          if (p !== EMPTY) {
            const c = p >>> 3;
            const idx = (p << 7) | sq;
            pieceCount[p]++;
            mgScore[c] += MG_TABLE[idx];
            egScore[c] += EG_TABLE[idx];
            gamePhase += PHASE_WEIGHT[p];
            hLo = (hLo ^ ZOB_PIECE_LO[idx]) >>> 0;
            hHi = (hHi ^ ZOB_PIECE_HI[idx]) >>> 0;
            if ((p & 7) === PAWN) {
              pLo = (pLo ^ ZOB_PIECE_LO[idx]) >>> 0;
              pHi = (pHi ^ ZOB_PIECE_HI[idx]) >>> 0;
            } else if ((p & 7) === KING) {
              kingSq[c] = sq;
            }
          }
        }
      }

      hLo = (hLo ^ ZOB_CASTLE_LO[castle]) >>> 0;
      hHi = (hHi ^ ZOB_CASTLE_HI[castle]) >>> 0;
      if (epSq !== -1) {
        hLo = (hLo ^ ZOB_EP_LO[epSq & 7]) >>> 0;
        hHi = (hHi ^ ZOB_EP_HI[epSq & 7]) >>> 0;
      }
      if (side === BLACK) {
        hLo = (hLo ^ ZOB_SIDE_LO) >>> 0;
        hHi = (hHi ^ ZOB_SIDE_HI) >>> 0;
      }

      hashLo = hLo;
      hashHi = hHi;
      pawnLo = pLo;
      pawnHi = pHi;
    }

    function loadFEN(fen) {
      fen = (fen || START_FEN).trim();
      const parts = fen.split(/\s+/);
      const rows = parts[0].split('/');
      if (rows.length !== 8) return false;

      board.fill(EMPTY);
      kingSq[0] = -1;
      kingSq[1] = -1;

      for (let r = 0; r < 8; r++) {
        let f = 0;
        const row = rows[r];
        for (let i = 0; i < row.length; i++) {
          const ch = row[i];
          if (ch >= '1' && ch <= '8') {
            f += ch.charCodeAt(0) - 48;
          } else {
            const p = PIECE_CHARS.indexOf(ch);
            if (p <= 0 || f > 7) return false;
            board[(r << 4) | f] = p;
            f++;
          }
        }
        if (f !== 8) return false;
      }

      side = (parts[1] === 'b') ? BLACK : WHITE;

      castle = 0;
      const cStr = parts[2] || '-';
      if (cStr.indexOf('K') !== -1) castle |= CASTLE_WK;
      if (cStr.indexOf('Q') !== -1) castle |= CASTLE_WQ;
      if (cStr.indexOf('k') !== -1) castle |= CASTLE_BK;
      if (cStr.indexOf('q') !== -1) castle |= CASTLE_BQ;

      epSq = (parts[3] && parts[3] !== '-') ? algebraicToSq(parts[3]) : -1;
      fiftyMove = parts[4] ? (parseInt(parts[4], 10) || 0) : 0;
      fullMove = parts[5] ? (parseInt(parts[5], 10) || 1) : 1;
      histPly = 0;

      recomputeDerivedState();
      if (kingSq[0] === -1 || kingSq[1] === -1) return false;
      return true;
    }

    function getFEN() {
      let out = '';
      for (let r = 0; r < 8; r++) {
        let emptyRun = 0;
        for (let f = 0; f < 8; f++) {
          const p = board[(r << 4) | f];
          if (p === EMPTY) {
            emptyRun++;
          } else {
            if (emptyRun > 0) { out += emptyRun; emptyRun = 0; }
            out += PIECE_CHARS[p];
          }
        }
        if (emptyRun > 0) out += emptyRun;
        if (r < 7) out += '/';
      }
      out += side === WHITE ? ' w ' : ' b ';
      let cStr = '';
      if (castle & CASTLE_WK) cStr += 'K';
      if (castle & CASTLE_WQ) cStr += 'Q';
      if (castle & CASTLE_BK) cStr += 'k';
      if (castle & CASTLE_BQ) cStr += 'q';
      out += (cStr || '-') + ' ';
      out += (epSq !== -1 ? sqToAlgebraic(epSq) : '-') + ' ';
      out += fiftyMove + ' ' + fullMove;
      return out;
    }

    // =========================================================================
    // 8. ATTACK DETECTION & MOVE GENERATION
    // =========================================================================
    function isSquareAttacked(sq, bySide) {
      const colorBit = bySide << 3;

      // 1. Pawn attacks
      if (bySide === WHITE) {
        if (!((sq + 17) & 0x88) && board[sq + 17] === WPAWN) return true;
        if (!((sq + 15) & 0x88) && board[sq + 15] === WPAWN) return true;
      } else {
        if (!((sq - 17) & 0x88) && board[sq - 17] === BPAWN) return true;
        if (!((sq - 15) & 0x88) && board[sq - 15] === BPAWN) return true;
      }

      // 2. Knight attacks
      const enemyKnight = KNIGHT | colorBit;
      for (let i = 0; i < 8; i++) {
        const t = sq + KNIGHT_OFFSETS[i];
        if (!(t & 0x88) && board[t] === enemyKnight) return true;
      }

      // 3. King attacks (fast Manhattan / Chebyshev check via kingSq[bySide])
      const kSq = kingSq[bySide];
      const dr = Math.abs((sq >> 4) - (kSq >> 4));
      const df = Math.abs((sq & 7) - (kSq & 7));
      if (dr <= 1 && df <= 1 && (dr + df > 0)) return true;

      // 4. Orthogonal sliding (Rook / Queen)
      const enemyRook = ROOK | colorBit;
      const enemyQueen = QUEEN | colorBit;
      for (let i = 0; i < 4; i++) {
        const dir = ROOK_OFFSETS[i];
        let t = sq + dir;
        while (!(t & 0x88)) {
          const p = board[t];
          if (p !== EMPTY) {
            if (p === enemyRook || p === enemyQueen) return true;
            break;
          }
          t += dir;
        }
      }

      // 5. Diagonal sliding (Bishop / Queen)
      const enemyBishop = BISHOP | colorBit;
      for (let i = 0; i < 4; i++) {
        const dir = BISHOP_OFFSETS[i];
        let t = sq + dir;
        while (!(t & 0x88)) {
          const p = board[t];
          if (p !== EMPTY) {
            if (p === enemyBishop || p === enemyQueen) return true;
            break;
          }
          t += dir;
        }
      }

      return false;
    }

    function inCheck() {
      return isSquareAttacked(kingSq[side], side ^ 1);
    }

    // Generate pseudo-legal moves directly into MOVE_STACK[ply * 256 ..]
    function generateMoves(ply, capturesOnly) {
      const base = ply << 8;
      let count = 0;
      const us = side;
      const them = us ^ 1;
      const usBit = us << 3;

      for (let r = 0; r < 128; r += 16) {
        for (let f = 0; f < 8; f++) {
          const sq = r | f;
          const p = board[sq];
          if (p === EMPTY || (p >>> 3) !== us) continue;

          const type = p & 7;

          if (type === PAWN) {
            if (us === WHITE) {
              const fwd = sq - 16;
              const isPromo = (fwd >> 4) === 0;

              // Quiet forward pushes
              if (board[fwd] === EMPTY) {
                if (isPromo) {
                  MOVE_STACK[base + count++] = packMove(sq, fwd, 0, QUEEN, FLAG_NONE, p);
                  if (!capturesOnly) {
                    MOVE_STACK[base + count++] = packMove(sq, fwd, 0, ROOK, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, fwd, 0, BISHOP, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, fwd, 0, KNIGHT, FLAG_NONE, p);
                  }
                } else if (!capturesOnly) {
                  MOVE_STACK[base + count++] = packMove(sq, fwd, 0, 0, FLAG_NONE, p);
                  if (r === 0x60 && board[sq - 32] === EMPTY) {
                    MOVE_STACK[base + count++] = packMove(sq, sq - 32, 0, 0, FLAG_DOUBLE_PAWN, p);
                  }
                }
              }

              // Diagonal captures & En Passant
              for (let d = 0; d < 2; d++) {
                const capSq = sq + (d === 0 ? -17 : -15);
                if (capSq & 0x88) continue;
                const target = board[capSq];
                if (target !== EMPTY && (target >>> 3) === them) {
                  if (isPromo) {
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, QUEEN, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, ROOK, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, BISHOP, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, KNIGHT, FLAG_NONE, p);
                  } else {
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, 0, FLAG_NONE, p);
                  }
                } else if (capSq === epSq) {
                  MOVE_STACK[base + count++] = packMove(sq, capSq, BPAWN, 0, FLAG_EP, p);
                }
              }
            } else {
              // BLACK PAWN
              const fwd = sq + 16;
              const isPromo = (fwd >> 4) === 7;

              if (board[fwd] === EMPTY) {
                if (isPromo) {
                  MOVE_STACK[base + count++] = packMove(sq, fwd, 0, QUEEN, FLAG_NONE, p);
                  if (!capturesOnly) {
                    MOVE_STACK[base + count++] = packMove(sq, fwd, 0, ROOK, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, fwd, 0, BISHOP, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, fwd, 0, KNIGHT, FLAG_NONE, p);
                  }
                } else if (!capturesOnly) {
                  MOVE_STACK[base + count++] = packMove(sq, fwd, 0, 0, FLAG_NONE, p);
                  if (r === 0x10 && board[sq + 32] === EMPTY) {
                    MOVE_STACK[base + count++] = packMove(sq, sq + 32, 0, 0, FLAG_DOUBLE_PAWN, p);
                  }
                }
              }

              for (let d = 0; d < 2; d++) {
                const capSq = sq + (d === 0 ? 15 : 17);
                if (capSq & 0x88) continue;
                const target = board[capSq];
                if (target !== EMPTY && (target >>> 3) === them) {
                  if (isPromo) {
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, QUEEN, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, ROOK, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, BISHOP, FLAG_NONE, p);
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, KNIGHT, FLAG_NONE, p);
                  } else {
                    MOVE_STACK[base + count++] = packMove(sq, capSq, target, 0, FLAG_NONE, p);
                  }
                } else if (capSq === epSq) {
                  MOVE_STACK[base + count++] = packMove(sq, capSq, WPAWN, 0, FLAG_EP, p);
                }
              }
            }
          } else if (type === KNIGHT) {
            for (let i = 0; i < 8; i++) {
              const to = sq + KNIGHT_OFFSETS[i];
              if (to & 0x88) continue;
              const target = board[to];
              if (target === EMPTY) {
                if (!capturesOnly) MOVE_STACK[base + count++] = packMove(sq, to, 0, 0, FLAG_NONE, p);
              } else if ((target >>> 3) === them) {
                MOVE_STACK[base + count++] = packMove(sq, to, target, 0, FLAG_NONE, p);
              }
            }
          } else if (type === KING) {
            for (let i = 0; i < 8; i++) {
              const to = sq + KING_OFFSETS[i];
              if (to & 0x88) continue;
              const target = board[to];
              if (target === EMPTY) {
                if (!capturesOnly) MOVE_STACK[base + count++] = packMove(sq, to, 0, 0, FLAG_NONE, p);
              } else if ((target >>> 3) === them) {
                MOVE_STACK[base + count++] = packMove(sq, to, target, 0, FLAG_NONE, p);
              }
            }

            // Castling
            if (!capturesOnly) {
              if (us === WHITE && sq === 0x74) {
                if ((castle & CASTLE_WK) && board[0x75] === EMPTY && board[0x76] === EMPTY && board[0x77] === WROOK) {
                  if (!isSquareAttacked(0x74, BLACK) && !isSquareAttacked(0x75, BLACK) && !isSquareAttacked(0x76, BLACK)) {
                    MOVE_STACK[base + count++] = packMove(0x74, 0x76, 0, 0, FLAG_CASTLE_K, p);
                  }
                }
                if ((castle & CASTLE_WQ) && board[0x73] === EMPTY && board[0x72] === EMPTY && board[0x71] === EMPTY && board[0x70] === WROOK) {
                  if (!isSquareAttacked(0x74, BLACK) && !isSquareAttacked(0x73, BLACK) && !isSquareAttacked(0x72, BLACK)) {
                    MOVE_STACK[base + count++] = packMove(0x74, 0x72, 0, 0, FLAG_CASTLE_Q, p);
                  }
                }
              } else if (us === BLACK && sq === 0x04) {
                if ((castle & CASTLE_BK) && board[0x05] === EMPTY && board[0x06] === EMPTY && board[0x07] === BROOK) {
                  if (!isSquareAttacked(0x04, WHITE) && !isSquareAttacked(0x05, WHITE) && !isSquareAttacked(0x06, WHITE)) {
                    MOVE_STACK[base + count++] = packMove(0x04, 0x06, 0, 0, FLAG_CASTLE_K, p);
                  }
                }
                if ((castle & CASTLE_BQ) && board[0x03] === EMPTY && board[0x02] === EMPTY && board[0x01] === EMPTY && board[0x00] === BROOK) {
                  if (!isSquareAttacked(0x04, WHITE) && !isSquareAttacked(0x03, WHITE) && !isSquareAttacked(0x02, WHITE)) {
                    MOVE_STACK[base + count++] = packMove(0x04, 0x02, 0, 0, FLAG_CASTLE_Q, p);
                  }
                }
              }
            }
          } else {
            // Sliding pieces: BISHOP, ROOK, QUEEN
            if (type === BISHOP || type === QUEEN) {
              for (let i = 0; i < 4; i++) {
                const dir = BISHOP_OFFSETS[i];
                let to = sq + dir;
                while (!(to & 0x88)) {
                  const target = board[to];
                  if (target === EMPTY) {
                    if (!capturesOnly) MOVE_STACK[base + count++] = packMove(sq, to, 0, 0, FLAG_NONE, p);
                  } else {
                    if ((target >>> 3) === them) {
                      MOVE_STACK[base + count++] = packMove(sq, to, target, 0, FLAG_NONE, p);
                    }
                    break;
                  }
                  to += dir;
                }
              }
            }
            if (type === ROOK || type === QUEEN) {
              for (let i = 0; i < 4; i++) {
                const dir = ROOK_OFFSETS[i];
                let to = sq + dir;
                while (!(to & 0x88)) {
                  const target = board[to];
                  if (target === EMPTY) {
                    if (!capturesOnly) MOVE_STACK[base + count++] = packMove(sq, to, 0, 0, FLAG_NONE, p);
                  } else {
                    if ((target >>> 3) === them) {
                      MOVE_STACK[base + count++] = packMove(sq, to, target, 0, FLAG_NONE, p);
                    }
                    break;
                  }
                  to += dir;
                }
              }
            }
          }

          void usBit;
        }
      }

      return count;
    }

    // =========================================================================
    // 9. INCREMENTAL MAKE / UNMAKE / NULL MOVE
    // =========================================================================
    function makeMove(m) {
      const us = side;
      const them = us ^ 1;
      const from = m & 0x7F;
      const to = (m >>> 7) & 0x7F;
      const captured = (m >>> 14) & 0xF;
      const promo = (m >>> 18) & 0x7;
      const flag = (m >>> 21) & 0x7;
      const moved = (m >>> 24) & 0xF;

      // Snapshot state into undo stack
      const hp = histPly;
      histMove[hp] = m;
      histCastle[hp] = castle;
      histEp[hp] = epSq;
      histFifty[hp] = fiftyMove;
      histHashLo[hp] = hashLo;
      histHashHi[hp] = hashHi;
      histPawnLo[hp] = pawnLo;
      histPawnHi[hp] = pawnHi;
      histMgW[hp] = mgScore[0];
      histMgB[hp] = mgScore[1];
      histEgW[hp] = egScore[0];
      histEgB[hp] = egScore[1];
      histPhase[hp] = gamePhase;
      histPly = hp + 1;

      let hLo = hashLo;
      let hHi = hashHi;
      let pLo = pawnLo;
      let pHi = pawnHi;

      // Clear old ep & castling from hash
      if (epSq !== -1) {
        hLo ^= ZOB_EP_LO[epSq & 7];
        hHi ^= ZOB_EP_HI[epSq & 7];
      }
      hLo ^= ZOB_CASTLE_LO[castle];
      hHi ^= ZOB_CASTLE_HI[castle];

      // Remove moved piece from `from`
      const fromIdx = (moved << 7) | from;
      board[from] = EMPTY;
      hLo ^= ZOB_PIECE_LO[fromIdx];
      hHi ^= ZOB_PIECE_HI[fromIdx];
      mgScore[us] -= MG_TABLE[fromIdx];
      egScore[us] -= EG_TABLE[fromIdx];
      if ((moved & 7) === PAWN) {
        pLo ^= ZOB_PIECE_LO[fromIdx];
        pHi ^= ZOB_PIECE_HI[fromIdx];
      }

      // Handle captures
      if (captured !== EMPTY) {
        const capSq = (flag === FLAG_EP) ? (us === WHITE ? to + 16 : to - 16) : to;
        if (flag === FLAG_EP) {
          board[capSq] = EMPTY;
        }
        const capIdx = (captured << 7) | capSq;
        pieceCount[captured]--;
        gamePhase -= PHASE_WEIGHT[captured];
        hLo ^= ZOB_PIECE_LO[capIdx];
        hHi ^= ZOB_PIECE_HI[capIdx];
        mgScore[them] -= MG_TABLE[capIdx];
        egScore[them] -= EG_TABLE[capIdx];
        if ((captured & 7) === PAWN) {
          pLo ^= ZOB_PIECE_LO[capIdx];
          pHi ^= ZOB_PIECE_HI[capIdx];
        }
      }

      // Place piece (or promoted piece) at `to`
      let placed = moved;
      if (promo !== 0) {
        placed = promo | (us << 3);
        pieceCount[moved]--;
        pieceCount[placed]++;
        gamePhase += PHASE_WEIGHT[placed];
      }
      const toIdx = (placed << 7) | to;
      board[to] = placed;
      hLo ^= ZOB_PIECE_LO[toIdx];
      hHi ^= ZOB_PIECE_HI[toIdx];
      mgScore[us] += MG_TABLE[toIdx];
      egScore[us] += EG_TABLE[toIdx];
      if ((placed & 7) === PAWN) {
        pLo ^= ZOB_PIECE_LO[toIdx];
        pHi ^= ZOB_PIECE_HI[toIdx];
      } else if ((placed & 7) === KING) {
        kingSq[us] = to;
      }

      // Move rook on castling
      if (flag === FLAG_CASTLE_K) {
        const rFrom = us === WHITE ? 0x77 : 0x07;
        const rTo = us === WHITE ? 0x75 : 0x05;
        const rook = ROOK | (us << 3);
        const rfIdx = (rook << 7) | rFrom;
        const rtIdx = (rook << 7) | rTo;
        board[rFrom] = EMPTY;
        board[rTo] = rook;
        hLo ^= ZOB_PIECE_LO[rfIdx] ^ ZOB_PIECE_LO[rtIdx];
        hHi ^= ZOB_PIECE_HI[rfIdx] ^ ZOB_PIECE_HI[rtIdx];
        mgScore[us] += MG_TABLE[rtIdx] - MG_TABLE[rfIdx];
        egScore[us] += EG_TABLE[rtIdx] - EG_TABLE[rfIdx];
      } else if (flag === FLAG_CASTLE_Q) {
        const rFrom = us === WHITE ? 0x70 : 0x00;
        const rTo = us === WHITE ? 0x73 : 0x03;
        const rook = ROOK | (us << 3);
        const rfIdx = (rook << 7) | rFrom;
        const rtIdx = (rook << 7) | rTo;
        board[rFrom] = EMPTY;
        board[rTo] = rook;
        hLo ^= ZOB_PIECE_LO[rfIdx] ^ ZOB_PIECE_LO[rtIdx];
        hHi ^= ZOB_PIECE_HI[rfIdx] ^ ZOB_PIECE_HI[rtIdx];
        mgScore[us] += MG_TABLE[rtIdx] - MG_TABLE[rfIdx];
        egScore[us] += EG_TABLE[rtIdx] - EG_TABLE[rfIdx];
      }

      // Update castling, ep, clocks, side
      castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
      hLo ^= ZOB_CASTLE_LO[castle];
      hHi ^= ZOB_CASTLE_HI[castle];

      if (flag === FLAG_DOUBLE_PAWN) {
        epSq = (from + to) >> 1;
        hLo ^= ZOB_EP_LO[epSq & 7];
        hHi ^= ZOB_EP_HI[epSq & 7];
      } else {
        epSq = -1;
      }

      if (captured !== EMPTY || (moved & 7) === PAWN) {
        fiftyMove = 0;
      } else {
        fiftyMove++;
      }

      if (us === BLACK) fullMove++;
      side = them;
      hLo ^= ZOB_SIDE_LO;
      hHi ^= ZOB_SIDE_HI;

      hashLo = hLo >>> 0;
      hashHi = hHi >>> 0;
      pawnLo = pLo >>> 0;
      pawnHi = pHi >>> 0;

      // Legality check: did mover leave their own king in check?
      if (isSquareAttacked(kingSq[us], them)) {
        unmakeMove();
        return false;
      }
      return true;
    }

    function unmakeMove() {
      const hp = --histPly;
      const m = histMove[hp];
      const from = m & 0x7F;
      const to = (m >>> 7) & 0x7F;
      const captured = (m >>> 14) & 0xF;
      const promo = (m >>> 18) & 0x7;
      const flag = (m >>> 21) & 0x7;
      const moved = (m >>> 24) & 0xF;

      const us = side ^ 1;
      if (us === BLACK) fullMove--;
      side = us;

      castle = histCastle[hp];
      epSq = histEp[hp];
      fiftyMove = histFifty[hp];
      hashLo = histHashLo[hp];
      hashHi = histHashHi[hp];
      pawnLo = histPawnLo[hp];
      pawnHi = histPawnHi[hp];
      mgScore[0] = histMgW[hp];
      mgScore[1] = histMgB[hp];
      egScore[0] = histEgW[hp];
      egScore[1] = histEgB[hp];
      gamePhase = histPhase[hp];

      if (promo !== 0) {
        const placed = promo | (us << 3);
        pieceCount[placed]--;
        pieceCount[moved]++;
      }

      board[from] = moved;
      if ((moved & 7) === KING) {
        kingSq[us] = from;
      }

      if (flag === FLAG_EP) {
        board[to] = EMPTY;
        const capSq = us === WHITE ? to + 16 : to - 16;
        board[capSq] = captured;
        pieceCount[captured]++;
      } else {
        board[to] = captured;
        if (captured !== EMPTY) {
          pieceCount[captured]++;
        }
      }

      if (flag === FLAG_CASTLE_K) {
        const rFrom = us === WHITE ? 0x77 : 0x07;
        const rTo = us === WHITE ? 0x75 : 0x05;
        board[rFrom] = ROOK | (us << 3);
        board[rTo] = EMPTY;
      } else if (flag === FLAG_CASTLE_Q) {
        const rFrom = us === WHITE ? 0x70 : 0x00;
        const rTo = us === WHITE ? 0x73 : 0x03;
        board[rFrom] = ROOK | (us << 3);
        board[rTo] = EMPTY;
      }
    }

    function makeNullMove() {
      const hp = histPly;
      histMove[hp] = 0;
      histEp[hp] = epSq;
      histFifty[hp] = fiftyMove;
      histHashLo[hp] = hashLo;
      histHashHi[hp] = hashHi;
      histPly = hp + 1;

      let hLo = hashLo;
      let hHi = hashHi;
      if (epSq !== -1) {
        hLo ^= ZOB_EP_LO[epSq & 7];
        hHi ^= ZOB_EP_HI[epSq & 7];
        epSq = -1;
      }
      side ^= 1;
      fiftyMove = 0;
      hashLo = (hLo ^ ZOB_SIDE_LO) >>> 0;
      hashHi = (hHi ^ ZOB_SIDE_HI) >>> 0;
    }

    function unmakeNullMove() {
      const hp = --histPly;
      side ^= 1;
      epSq = histEp[hp];
      fiftyMove = histFifty[hp];
      hashLo = histHashLo[hp];
      hashHi = histHashHi[hp];
    }

    // =========================================================================
    // 10. REPETITION & INSUFFICIENT MATERIAL & DRAW DETECTION
    // =========================================================================
    function countRepetitions() {
      let reps = 0;
      const limit = Math.max(0, histPly - fiftyMove);
      for (let i = histPly - 2; i >= limit; i -= 2) {
        if (histHashLo[i] === hashLo && histHashHi[i] === hashHi) {
          reps++;
        }
      }
      return reps;
    }

    function isInsufficientMaterial() {
      if (pieceCount[WPAWN] > 0 || pieceCount[BPAWN] > 0) return false;
      if (pieceCount[WROOK] > 0 || pieceCount[BROOK] > 0) return false;
      if (pieceCount[WQUEEN] > 0 || pieceCount[BQUEEN] > 0) return false;

      const wMinors = pieceCount[WKNIGHT] + pieceCount[WBISHOP];
      const bMinors = pieceCount[BKNIGHT] + pieceCount[BBISHOP];

      if (wMinors === 0 && bMinors === 0) return true; // K vs K
      if (wMinors <= 1 && bMinors === 0) return true;  // K+N/B vs K
      if (bMinors <= 1 && wMinors === 0) return true;  // K vs K+N/B

      // K+B vs K+B on same color squares
      if (wMinors === 1 && bMinors === 1 && pieceCount[WBISHOP] === 1 && pieceCount[BBISHOP] === 1) {
        let wColor = -1, bColor = -1;
        for (let r = 0; r < 128; r += 16) {
          for (let f = 0; f < 8; f++) {
            const p = board[r | f];
            if (p === WBISHOP) wColor = ((r >> 4) + f) & 1;
            else if (p === BBISHOP) bColor = ((r >> 4) + f) & 1;
          }
        }
        if (wColor === bColor) return true;
      }

      return false;
    }

    function hasNonPawnMaterial(c) {
      if (c === WHITE) {
        return (pieceCount[WKNIGHT] + pieceCount[WBISHOP] + pieceCount[WROOK] + pieceCount[WQUEEN]) > 0;
      }
      return (pieceCount[BKNIGHT] + pieceCount[BBISHOP] + pieceCount[BROOK] + pieceCount[BQUEEN]) > 0;
    }

    // =========================================================================
    // 11. EVALUATION FUNCTION (PeSTO + Pawn Hash + Mobility/Files/King/Mop-Up)
    // =========================================================================
    const PASSED_MG = [0, 75, 45, 25, 14, 7, 4, 0]; // indexed by distance to promo rank (1..6)
    const PASSED_EG = [0, 165, 105, 62, 32, 15, 8, 0];
    const wPawnFiles = new Uint8Array(8);
    const bPawnFiles = new Uint8Array(8);
    // Most advanced/least advanced ranks for fast passed pawn check
    const wMinRank = new Uint8Array(8); // smallest rank index (closest to 0 = rank 8)
    const bMaxRank = new Uint8Array(8); // largest rank index (closest to 7 = rank 1)

    function evaluatePawnStructure() {
      const idx = pawnLo & PAWN_TT_MASK;
      const sig = (pawnHi ^ (pawnLo >>> 15)) >>> 0;
      if (pawnValid[idx] && pawnSig[idx] === sig) {
        return (pawnMgVal[idx] << 16) | (pawnEgVal[idx] & 0xFFFF);
      }

      for (let f = 0; f < 8; f++) {
        wPawnFiles[f] = 0;
        bPawnFiles[f] = 0;
        wMinRank[f] = 9;
        bMaxRank[f] = 0;
      }

      for (let r = 16; r < 112; r += 16) {
        const rank = r >> 4;
        for (let f = 0; f < 8; f++) {
          const p = board[r | f];
          if (p === WPAWN) {
            wPawnFiles[f]++;
            if (rank < wMinRank[f]) wMinRank[f] = rank;
          } else if (p === BPAWN) {
            bPawnFiles[f]++;
            if (rank > bMaxRank[f]) bMaxRank[f] = rank;
          }
        }
      }

      let mg = 0;
      let eg = 0;

      // Doubled & Isolated penalties
      for (let f = 0; f < 8; f++) {
        const wc = wPawnFiles[f];
        if (wc > 0) {
          if (wc > 1) {
            mg -= (wc - 1) * 11;
            eg -= (wc - 1) * 20;
          }
          const hasLeft = f > 0 && wPawnFiles[f - 1] > 0;
          const hasRight = f < 7 && wPawnFiles[f + 1] > 0;
          if (!hasLeft && !hasRight) {
            mg -= 12 * wc;
            eg -= 16 * wc;
          }
        }

        const bc = bPawnFiles[f];
        if (bc > 0) {
          if (bc > 1) {
            mg += (bc - 1) * 11;
            eg += (bc - 1) * 20;
          }
          const hasLeft = f > 0 && bPawnFiles[f - 1] > 0;
          const hasRight = f < 7 && bPawnFiles[f + 1] > 0;
          if (!hasLeft && !hasRight) {
            mg += 12 * bc;
            eg += 16 * bc;
          }
        }
      }

      // Passed pawns & Connected phalanx/support
      for (let r = 16; r < 112; r += 16) {
        const rank = r >> 4;
        for (let f = 0; f < 8; f++) {
          const sq = r | f;
          const p = board[sq];
          if (p === WPAWN) {
            // Connected / defended by pawn
            if ((!((sq + 15) & 0x88) && board[sq + 15] === WPAWN) ||
                (!((sq + 17) & 0x88) && board[sq + 17] === WPAWN) ||
                (f > 0 && board[sq - 1] === WPAWN)) {
              mg += 7;
              eg += 9;
            }
            // Passed check: no black pawn strictly ahead (rank < current rank) on f-1, f, f+1
            let blocked = false;
            for (let df = -1; df <= 1; df++) {
              const nf = f + df;
              if (nf < 0 || nf > 7 || bPawnFiles[nf] === 0) continue;
              for (let cr = rank - 1; cr >= 1; cr--) {
                if (board[(cr << 4) | nf] === BPAWN) {
                  blocked = true;
                  break;
                }
              }
              if (blocked) break;
            }
            if (!blocked) {
              mg += PASSED_MG[rank];
              eg += PASSED_EG[rank];
              // Connected advanced passed pawn bonus (6th/7th rank phalanx/chain beats a Rook)
              if (rank <= 3) {
                if ((f > 0 && (board[sq - 1] === WPAWN || board[sq + 15] === WPAWN)) ||
                    (f < 7 && (board[sq + 1] === WPAWN || board[sq + 17] === WPAWN))) {
                  eg += (4 - rank) * 42;
                }
              }
            }
          } else if (p === BPAWN) {
            if ((!((sq - 15) & 0x88) && board[sq - 15] === BPAWN) ||
                (!((sq - 17) & 0x88) && board[sq - 17] === BPAWN) ||
                (f > 0 && board[sq - 1] === BPAWN)) {
              mg -= 7;
              eg -= 9;
            }
            let blocked = false;
            for (let df = -1; df <= 1; df++) {
              const nf = f + df;
              if (nf < 0 || nf > 7 || wPawnFiles[nf] === 0) continue;
              for (let cr = rank + 1; cr <= 6; cr++) {
                if (board[(cr << 4) | nf] === WPAWN) {
                  blocked = true;
                  break;
                }
              }
              if (blocked) break;
            }
            if (!blocked) {
              const dist = 7 - rank;
              mg -= PASSED_MG[dist];
              eg -= PASSED_EG[dist];
              if (dist <= 3) {
                if ((f > 0 && (board[sq - 1] === BPAWN || board[sq - 17] === BPAWN)) ||
                    (f < 7 && (board[sq + 1] === BPAWN || board[sq - 15] === BPAWN))) {
                  eg -= (4 - dist) * 42;
                }
              }
            }
          }
        }
      }

      pawnSig[idx] = sig;
      pawnMgVal[idx] = mg;
      pawnEgVal[idx] = eg;
      pawnValid[idx] = 1;
      return (mg << 16) | (eg & 0xFFFF);
    }

    function evaluate() {
      let mg = mgScore[WHITE] - mgScore[BLACK];
      let eg = egScore[WHITE] - egScore[BLACK];

      // 1. Bishop pair
      if (pieceCount[WBISHOP] >= 2) { mg += 30; eg += 52; }
      if (pieceCount[BBISHOP] >= 2) { mg -= 30; eg -= 52; }

      // 2. Pawn structure (cached via Pawn Hash Table)
      const packedPawn = evaluatePawnStructure();
      const pMg = packedPawn >> 16;
      const pEg = (packedPawn << 16) >> 16;
      mg += pMg;
      eg += pEg;

      // 3. Rook open/semi-open files & King pawn shield (when rooks or queens exist)
      if (pieceCount[WROOK] + pieceCount[BROOK] + pieceCount[WQUEEN] + pieceCount[BQUEEN] > 0) {
        // Compute file pawn masks fast
        let wFileMask = 0, bFileMask = 0;
        for (let r = 16; r < 112; r += 16) {
          for (let f = 0; f < 8; f++) {
            const p = board[r | f];
            if (p === WPAWN) wFileMask |= (1 << f);
            else if (p === BPAWN) bFileMask |= (1 << f);
          }
        }

        if (pieceCount[WROOK] > 0 || pieceCount[BROOK] > 0) {
          for (let r = 0; r < 128; r += 16) {
            for (let f = 0; f < 8; f++) {
              const p = board[r | f];
              if (p === WROOK) {
                const bit = 1 << f;
                if (!(wFileMask & bit)) {
                  if (!(bFileMask & bit)) { mg += 24; eg += 14; }
                  else { mg += 13; eg += 8; }
                }
                if (r === 0x10) { mg += 16; eg += 24; } // Rook on 7th rank
              } else if (p === BROOK) {
                const bit = 1 << f;
                if (!(bFileMask & bit)) {
                  if (!(wFileMask & bit)) { mg -= 24; eg -= 14; }
                  else { mg -= 13; eg -= 8; }
                }
                if (r === 0x60) { mg -= 16; eg -= 24; } // Rook on 2nd rank
              }
            }
          }
        }

        // King pawn shield in middlegame when castled to flank
        const wk = kingSq[WHITE];
        const wkFile = wk & 7;
        if ((wk >> 4) >= 6 && (wkFile <= 2 || wkFile >= 5)) {
          const fStart = wkFile <= 2 ? 0 : 5;
          for (let f = fStart; f < fStart + 3; f++) {
            if (board[0x60 | f] === WPAWN) mg += 12;
            else if (board[0x50 | f] === WPAWN) mg += 6;
            else mg -= 14;
          }
        }

        const bk = kingSq[BLACK];
        const bkFile = bk & 7;
        if ((bk >> 4) <= 1 && (bkFile <= 2 || bkFile >= 5)) {
          const fStart = bkFile <= 2 ? 0 : 5;
          for (let f = fStart; f < fStart + 3; f++) {
            if (board[0x10 | f] === BPAWN) mg -= 12;
            else if (board[0x20 | f] === BPAWN) mg -= 6;
            else mg += 14;
          }
        }
      }

      // Tapered interpolation
      const phase = gamePhase > 24 ? 24 : gamePhase;
      let score = ((mg * phase) + (eg * (24 - phase))) / 24 | 0;

      // 4. Endgame Mop-Up & Drawishness scaling
      if (phase <= 6) {
        const wk = kingSq[WHITE];
        const bk = kingSq[BLACK];
        const kingManhattan = Math.abs((wk >> 4) - (bk >> 4)) + Math.abs((wk & 7) - (bk & 7));

        if (score > 250 && pieceCount[BPAWN] === 0) {
          score += CENTER_DIST[bk] * 6 + (14 - kingManhattan) * 5;
        } else if (score < -250 && pieceCount[WPAWN] === 0) {
          score -= CENTER_DIST[wk] * 6 + (14 - kingManhattan) * 5;
        }

        // Bare single minor piece without pawns cannot force mate
        if (score > 0 && pieceCount[WPAWN] === 0 && pieceCount[WROOK] === 0 && pieceCount[WQUEEN] === 0) {
          if (pieceCount[WKNIGHT] + pieceCount[WBISHOP] <= 1) score = score >> 3;
          else if (pieceCount[WBISHOP] === 0 && pieceCount[WKNIGHT] === 2 && pieceCount[BPAWN] === 0) score = score >> 3;
        } else if (score < 0 && pieceCount[BPAWN] === 0 && pieceCount[BROOK] === 0 && pieceCount[BQUEEN] === 0) {
          if (pieceCount[BKNIGHT] + pieceCount[BBISHOP] <= 1) score = score >> 3;
          else if (pieceCount[BBISHOP] === 0 && pieceCount[BKNIGHT] === 2 && pieceCount[WPAWN] === 0) score = score >> 3;
        }
      }

      // Side-to-move perspective + small tempo bonus
      return (side === WHITE ? score : -score) + 10;
    }

    // =========================================================================
    // 12. MOVE ORDERING & TRANSPOSITION TABLE HELPERS
    // =========================================================================
    function scoreMoves(ply, count, ttBestMove, prevMove) {
      const base = ply << 8;
      const k1 = killer1[ply];
      const k2 = killer2[ply];
      const cm = prevMove ? counterMoves[((prevMove >>> 24) << 7) | ((prevMove >>> 7) & 0x7F)] : 0;
      const hBase = side << 14;

      for (let i = 0; i < count; i++) {
        const m = MOVE_STACK[base + i];
        if (m === ttBestMove) {
          SCORE_STACK[base + i] = 20000000;
          continue;
        }
        const cap = (m >>> 14) & 0xF;
        const promo = (m >>> 18) & 0x7;
        if (cap !== EMPTY || promo !== 0) {
          const moved = (m >>> 24) & 0xF;
          // MVV-LVA + promotion bonus
          SCORE_STACK[base + i] = 10000000 + (SEE_VAL[cap] * 16) - (SEE_VAL[moved] >> 4) + (promo ? SEE_VAL[promo] * 12 : 0);
        } else if (m === k1) {
          SCORE_STACK[base + i] = 9000000;
        } else if (m === k2) {
          SCORE_STACK[base + i] = 8500000;
        } else if (m === cm) {
          SCORE_STACK[base + i] = 8000000;
        } else {
          SCORE_STACK[base + i] = historyTable[hBase | ((m & 0x7F) << 7) | ((m >>> 7) & 0x7F)];
        }
      }
    }

    function pickNextMove(base, count, idx) {
      let bestIdx = idx;
      let bestScore = SCORE_STACK[base + idx];
      for (let j = idx + 1; j < count; j++) {
        const s = SCORE_STACK[base + j];
        if (s > bestScore) {
          bestScore = s;
          bestIdx = j;
        }
      }
      if (bestIdx !== idx) {
        const tmpM = MOVE_STACK[base + idx];
        MOVE_STACK[base + idx] = MOVE_STACK[base + bestIdx];
        MOVE_STACK[base + bestIdx] = tmpM;

        const tmpS = SCORE_STACK[base + idx];
        SCORE_STACK[base + idx] = SCORE_STACK[base + bestIdx];
        SCORE_STACK[base + bestIdx] = tmpS;
      }
      return MOVE_STACK[base + idx];
    }

    function storeTT(depth, score, flag, bestMove, ply) {
      const idx = hashLo & TT_MASK;
      const sig = ((hashHi ^ (hashLo >>> TT_BITS)) | 1) >>> 0; // non-zero signature

      const oldSig = ttSig[idx];
      // Depth-preferred or same-position replacement
      if (oldSig === 0 || oldSig === sig || depth >= ttDepth[idx]) {
        let adjScore = score;
        if (adjScore > MATE_THRESHOLD) adjScore += ply;
        else if (adjScore < -MATE_THRESHOLD) adjScore -= ply;

        ttSig[idx] = sig;
        if (bestMove !== 0 || oldSig !== sig) {
          ttMove[idx] = bestMove;
        }
        ttScore[idx] = adjScore;
        ttDepth[idx] = depth;
        ttFlag[idx] = flag;
      }
    }

    function updateHistory(us, m, bonus) {
      const clamped = bonus > 1600 ? 1600 : (bonus < -1600 ? -1600 : bonus);
      const idx = (us << 14) | ((m & 0x7F) << 7) | ((m >>> 7) & 0x7F);
      const cur = historyTable[idx];
      historyTable[idx] = cur + clamped - ((cur * Math.abs(clamped)) / 16384 | 0);
    }

    // Precompute LMR table
    const LMR_TABLE = new Uint8Array(64 * 64);
    for (let d = 1; d < 64; d++) {
      for (let m = 1; m < 64; m++) {
        LMR_TABLE[(d << 6) | m] = Math.max(0, Math.floor(0.75 + (Math.log(d) * Math.log(m)) / 2.25));
      }
    }

    // =========================================================================
    // 13. QUIESCENCE SEARCH & NEGAMAX PVS SEARCH
    // =========================================================================
    let nodes = 0;
    let selDepth = 0;
    let stopSearch = false;
    let hardDeadline = 0;

    function nowMs() {
      return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }

    function qsearch(alpha, beta, ply) {
      if ((nodes & 2047) === 0 && hardDeadline > 0 && nowMs() >= hardDeadline) {
        stopSearch = true;
        return 0;
      }
      nodes++;
      if (ply > selDepth) selDepth = ply;

      if (ply >= MAX_PLY - 1) return evaluate();
      if (fiftyMove >= 100 || countRepetitions() >= 1 || isInsufficientMaterial()) return 0;

      const isCheck = isSquareAttacked(kingSq[side], side ^ 1);
      let standPat = -INF;

      if (!isCheck) {
        standPat = evaluate();
        if (standPat >= beta) return beta;
        if (standPat > alpha) alpha = standPat;
      }

      // If in check, generate all evasions; otherwise only captures & queen promotions
      const count = generateMoves(ply, !isCheck);
      const base = ply << 8;

      // Score captures by MVV-LVA
      for (let i = 0; i < count; i++) {
        const m = MOVE_STACK[base + i];
        const cap = (m >>> 14) & 0xF;
        const promo = (m >>> 18) & 0x7;
        const moved = (m >>> 24) & 0xF;
        SCORE_STACK[base + i] = (SEE_VAL[cap] * 16) - (SEE_VAL[moved] >> 4) + (promo ? SEE_VAL[promo] * 12 : 0);
      }

      let legalMoves = 0;
      const bigDelta = gamePhase > 4 ? 200 : 120;

      for (let i = 0; i < count; i++) {
        const m = pickNextMove(base, count, i);

        // Delta pruning when not in check and not promoting
        if (!isCheck) {
          const promo = (m >>> 18) & 0x7;
          const cap = (m >>> 14) & 0xF;
          if (promo === 0 && standPat + SEE_VAL[cap] + bigDelta < alpha) {
            continue;
          }
        }

        if (!makeMove(m)) continue;
        legalMoves++;

        const score = -qsearch(-beta, -alpha, ply + 1);
        unmakeMove();

        if (stopSearch) return 0;
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }

      if (isCheck && legalMoves === 0) {
        return -MATE_SCORE + ply;
      }

      return alpha;
    }

    function negamax(depth, alpha, beta, ply, allowNull, prevMove) {
      pvLength[ply] = ply;

      if ((nodes & 2047) === 0 && hardDeadline > 0 && nowMs() >= hardDeadline) {
        stopSearch = true;
        return 0;
      }

      const isRoot = ply === 0;
      const isPV = (beta - alpha) > 1;

      if (!isRoot) {
        if (fiftyMove >= 100 || countRepetitions() >= 1 || isInsufficientMaterial()) {
          return 0;
        }
        // Mate Distance Pruning
        const rAlpha = Math.max(alpha, -MATE_SCORE + ply);
        const rBeta = Math.min(beta, MATE_SCORE - ply - 1);
        if (rAlpha >= rBeta) return rAlpha;
      }

      const isCheck = isSquareAttacked(kingSq[side], side ^ 1);
      if (isCheck && ply < MAX_PLY - 2) {
        depth++; // Check extension
      }

      if (depth <= 0 || ply >= MAX_PLY - 1) {
        return qsearch(alpha, beta, ply);
      }

      nodes++;
      if (ply > selDepth) selDepth = ply;

      // 1. Transposition Table Probe
      const ttIdx = hashLo & TT_MASK;
      const sig = ((hashHi ^ (hashLo >>> TT_BITS)) | 1) >>> 0;
      let ttBestMove = 0;

      if (ttSig[ttIdx] === sig) {
        ttBestMove = ttMove[ttIdx];
        if (!isPV && !isRoot && ttDepth[ttIdx] >= depth) {
          let ttVal = ttScore[ttIdx];
          if (ttVal > MATE_THRESHOLD) ttVal -= ply;
          else if (ttVal < -MATE_THRESHOLD) ttVal += ply;

          const flag = ttFlag[ttIdx];
          if (flag === TT_EXACT) return ttVal;
          if (flag === TT_ALPHA && ttVal <= alpha) return alpha;
          if (flag === TT_BETA && ttVal >= beta) return beta;
        }
      }

      // Static evaluation for pruning heuristics
      let staticEval = 0;
      let improving = false;
      if (!isCheck) {
        staticEval = evaluate();
        evalStack[ply] = staticEval;
        improving = ply >= 2 && staticEval > evalStack[ply - 2];

        // 2. Reverse Futility Pruning (Static Null Move Pruning)
        if (!isPV && depth <= 5 && Math.abs(beta) < MATE_THRESHOLD) {
          const margin = (improving ? 65 : 85) * depth;
          if (staticEval - margin >= beta) {
            return staticEval;
          }
        }

        // 3. Null-Move Pruning (disabled in very low-material endgames to avoid Zugzwang)
        if (allowNull && !isPV && depth >= 3 && gamePhase >= 4 && staticEval >= beta && hasNonPawnMaterial(side)) {
          const R = 2 + (depth >= 6 ? 1 : 0) + ((staticEval - beta) >= 200 ? 1 : 0);
          makeNullMove();
          const nullScore = -negamax(depth - 1 - R, -beta, -beta + 1, ply + 1, false, 0);
          unmakeNullMove();
          if (stopSearch) return 0;
          if (nullScore >= beta) {
            return nullScore >= MATE_THRESHOLD ? beta : nullScore;
          }
        }
      } else {
        evalStack[ply] = -INF;
      }

      // Internal Iterative Reduction if no TT move in PV/deep node
      if (depth >= 5 && ttBestMove === 0 && (isPV || depth >= 7)) {
        depth--;
      }

      // 4. Move Generation & Ordering
      const count = generateMoves(ply, false);
      scoreMoves(ply, count, ttBestMove, prevMove);

      const base = ply << 8;
      const origAlpha = alpha;
      let bestScore = -INF;
      let bestMove = 0;
      let legalMoves = 0;
      const quietTried = [];

      for (let i = 0; i < count; i++) {
        const m = pickNextMove(base, count, i);
        const isCapture = ((m >>> 14) & 0xF) !== EMPTY;
        const isPromo = ((m >>> 18) & 0x7) !== 0;
        const movedPiece = (m >>> 24) & 0xF;
        const toRank = ((m >>> 7) & 0x7F) >> 4;
        const isAdvancedPawn = (movedPiece & 7) === PAWN && (side === WHITE ? toRank <= 2 : toRank >= 5);
        const isQuiet = !isCapture && !isPromo;

        // Futility & Late Move Pruning for quiet moves in non-PV shallow nodes (never prune advanced pawn pushes!)
        if (!isRoot && !isPV && !isCheck && isQuiet && !isAdvancedPawn && bestScore > -MATE_THRESHOLD) {
          if (depth <= 2 && legalMoves >= 4 + depth * 4 && staticEval + 130 * depth <= alpha) {
            continue;
          }
          if (depth <= 3 && legalMoves >= 5 + depth * depth * (improving ? 2 : 1)) {
            continue;
          }
        }

        if (!makeMove(m)) continue;
        legalMoves++;

        let score = 0;

        if (legalMoves === 1) {
          // Full-window search on first legal move
          score = -negamax(depth - 1, -beta, -alpha, ply + 1, true, m);
        } else {
          // Late Move Reductions (LMR)
          let reduction = 0;
          if (depth >= 3 && legalMoves >= 3 && isQuiet && !isCheck && !isAdvancedPawn) {
            const dIdx = depth < 63 ? depth : 63;
            const mIdx = legalMoves < 63 ? legalMoves : 63;
            reduction = LMR_TABLE[(dIdx << 6) | mIdx];
            if (isPV) reduction--;
            if (m === killer1[ply] || m === killer2[ply]) reduction--;
            if (!improving) reduction++;
            if (reduction >= depth - 1) reduction = depth - 2;
            if (reduction < 0) reduction = 0;
          }

          // Zero-window PVS scout search (possibly reduced)
          score = -negamax(depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true, m);

          // Re-search at full depth if reduced search beat alpha
          if (reduction > 0 && score > alpha && !stopSearch) {
            score = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true, m);
          }

          // Full-window re-search in PV nodes if scout search was inside (alpha, beta)
          if (isPV && score > alpha && score < beta && !stopSearch) {
            score = -negamax(depth - 1, -beta, -alpha, ply + 1, true, m);
          }
        }

        unmakeMove();
        if (stopSearch) return 0;

        if (score > bestScore) {
          bestScore = score;
          bestMove = m;

          if (score > alpha) {
            alpha = score;

            // Update Triangular PV Table
            pvTable[ply * MAX_PLY + ply] = m;
            const nextLen = pvLength[ply + 1];
            for (let p = ply + 1; p < nextLen; p++) {
              pvTable[ply * MAX_PLY + p] = pvTable[(ply + 1) * MAX_PLY + p];
            }
            pvLength[ply] = nextLen;

            if (score >= beta) {
              // Beta Cutoff — update Killer, Countermove, and Gravity History
              if (isQuiet) {
                if (killer1[ply] !== m) {
                  killer2[ply] = killer1[ply];
                  killer1[ply] = m;
                }
                if (prevMove) {
                  counterMoves[((prevMove >>> 24) << 7) | ((prevMove >>> 7) & 0x7F)] = m;
                }
                const bonus = depth * depth * 16;
                updateHistory(side, m, bonus);
                for (let q = 0; q < quietTried.length; q++) {
                  updateHistory(side, quietTried[q], -bonus);
                }
              }
              break;
            }
          }
        }

        if (isQuiet && quietTried.length < 24) {
          quietTried.push(m);
        }
      }

      if (legalMoves === 0) {
        return isCheck ? (-MATE_SCORE + ply) : 0;
      }

      const flag = bestScore <= origAlpha ? TT_ALPHA : (bestScore >= beta ? TT_BETA : TT_EXACT);
      storeTT(depth, bestScore, flag, bestMove, ply);

      return bestScore;
    }

    // =========================================================================
    // 14. OPENING BOOK (Transposition-Aware Zobrist Book)
    // =========================================================================
    const OPENING_LINES = [
      // Ruy Lopez & Italian
      'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8',
      'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6e4 d2d4 f8e7 d1e2 e4d6 b5c6 b7c6 d4e5 d6b7',
      'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 a7a6 c4b3 c5a7',
      'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 c2c3 d7d6 e1g1 e8g8',
      'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5 f1d3 b8c6 e1g1 f8e7',
      'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6 e4e5 d8e7 d1e2 f6d5',
      // Sicilian Defense (Najdorf, Dragon, Scheveningen, Rossolimo, Alapin)
      'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 f1e2 e7e5 d4b3 f8e7 e1g1 e8g8',
      'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 f1e3 e7e5 d4b3 f8e6 f2f3 f8e7',
      'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6 f1e3 f8g7 f2f3 e8g8 d1d2 b8c6',
      'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5 d4b5 d7d6 c1g5 a7a6 b5a3 b7b5',
      'e2e4 c7c5 g1f3 b8c6 f1b5 g7g6 e1g1 f8g7 f1e1 g8f6 c2c3 e8g8 d2d4',
      'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6 b1c3 d8c7 f1d3 g8f6 e1g1',
      'e2e4 c7c5 c2c3 g8f6 e4e5 f6d5 d2d4 c5d4 g1f3 b8c6 c3d4 d7d6 f1c4',
      // French & Caro-Kann & Scandinavian
      'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 e4e5 f6d7 f2f4 c7c5 g1f3 b8c6 c1e3',
      'e2e4 e7e6 d2d4 d7d5 b1c3 f8b4 e4e5 c7c5 a2a3 b4c3 b2c3 g8e7',
      'e2e4 e7e6 d2d4 d7d5 b1d2 c7c5 e4d5 d8d5 g1f3 c5d4 f1c4 d5d6 e1g1',
      'e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6 g1f3 d8b6 a2a3',
      'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6 h2h4 h7h6 g1f3 b8d7',
      'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6 f1e2 b8d7 e1g1 g8e7',
      'e2e4 c7c6 d2d4 d7d5 e4d5 c6d5 c2c4 g8f6 b1c3 b8c6 g1f3 c8g4',
      'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6 g1f3 c7c6 f1c4 c8f5',
      // Queen's Gambit, Slav, Nimzo-Indian, Queen's Indian, King's Indian, Grunfeld, London
      'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c4d5 e6d5 c1g5 f8e7 e2e3 e8g8 f1d3 b8d7',
      'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4 c8f5 e2e3 e7e6 f1c4 f8b4',
      'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5 g1f3 c7c5 e1g1',
      'd2d4 g8f6 c2c4 e7e6 g1f3 d7d5 b1c3 f8e7 c1g5 e8g8 e2e3 h7h6 g5h4 b7b6',
      'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8 f1e2 e7e5 e1g1 b8c6',
      'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5 c4d5 f6d5 e2e4 d5c3 b2c3 f8g7 g1f3 c7c5',
      'd2d4 d7d5 c1f4 g8f6 e2e3 c7c5 c2c3 b8c6 b1d2 e7e6 g1f3 f8d6 f4g3 e8g8',
      'd2d4 g8f6 c1f4 d7d5 e2e3 c7c5 c2c3 b8c6 b1d2 e7e6 g1f3 f8d6',
      // English & Reti
      'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 g2g3 d7d5 c4d5 f6d5 f1g2 d5b6 e1g1 f8e7',
      'c2c4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7 g1f3 g8f6 e1g1 e8g8',
      'g1f3 d7d5 d2d4 g8f6 c2c4 e7e6 g2g3 f8e7 f1g2 e8g8 e1g1'
    ];

    const openingBook = new Map();

    function getLegalMoves() {
      const count = generateMoves(0, false);
      const res = [];
      for (let i = 0; i < count; i++) {
        const m = MOVE_STACK[i];
        if (makeMove(m)) {
          res.push(m);
          unmakeMove();
        }
      }
      return res;
    }

    function findLegalMoveByUCI(uci) {
      const moves = getLegalMoves();
      for (let i = 0; i < moves.length; i++) {
        if (moveToUCI(moves[i]) === uci) return moves[i];
      }
      return 0;
    }

    function buildOpeningBook() {
      openingBook.clear();
      for (let i = 0; i < OPENING_LINES.length; i++) {
        loadFEN(START_FEN);
        const tokens = OPENING_LINES[i].split(' ');
        for (let j = 0; j < tokens.length; j++) {
          const key = hashHi.toString(16) + ':' + hashLo.toString(16);
          const uci = tokens[j];
          const m = findLegalMoveByUCI(uci);
          if (!m) break;
          let list = openingBook.get(key);
          if (!list) {
            list = [];
            openingBook.set(key, list);
          }
          let found = false;
          for (let k = 0; k < list.length; k++) {
            if (list[k].uci === uci) {
              list[k].weight++;
              found = true;
              break;
            }
          }
          if (!found) list.push({ uci: uci, weight: 1 });
          makeMove(m);
        }
      }
      loadFEN(START_FEN);
    }

    function probeOpeningBook(bestOnly) {
      const key = hashHi.toString(16) + ':' + hashLo.toString(16);
      const list = openingBook.get(key);
      if (!list || list.length === 0) return 0;

      if (bestOnly) {
        let best = list[0];
        for (let i = 1; i < list.length; i++) {
          if (list[i].weight > best.weight) best = list[i];
        }
        return findLegalMoveByUCI(best.uci);
      }

      let total = 0;
      for (let i = 0; i < list.length; i++) total += list[i].weight;
      let r = Math.random() * total;
      for (let i = 0; i < list.length; i++) {
        r -= list[i].weight;
        if (r <= 0) {
          const m = findLegalMoveByUCI(list[i].uci);
          if (m) return m;
        }
      }
      return findLegalMoveByUCI(list[0].uci);
    }

    // =========================================================================
    // 15. SAN FORMATTING & GAME STATUS HELPERS
    // =========================================================================
    function moveToSAN(m) {
      if (!m) return '';
      const flag = moveFlag(m);
      let san = '';

      if (flag === FLAG_CASTLE_K) {
        san = 'O-O';
      } else if (flag === FLAG_CASTLE_Q) {
        san = 'O-O-O';
      } else {
        const from = moveFrom(m);
        const to = moveTo(m);
        const moved = moveMoved(m);
        const type = moved & 7;
        const captured = moveCaptured(m);
        const promo = movePromo(m);

        if (type === PAWN) {
          if (captured !== EMPTY) {
            san += String.fromCharCode(97 + (from & 7)) + 'x';
          }
          san += sqToAlgebraic(to);
          if (promo !== 0) {
            san += '=' + SAN_PIECE[promo];
          }
        } else {
          san += SAN_PIECE[type];

          // Disambiguation check among other legal moves
          const allLegal = getLegalMoves();
          let sameTarget = false;
          let sameFile = false;
          let sameRank = false;

          for (let i = 0; i < allLegal.length; i++) {
            const other = allLegal[i];
            if (other === m) continue;
            if (moveTo(other) === to && moveMoved(other) === moved) {
              sameTarget = true;
              const oFrom = moveFrom(other);
              if ((oFrom & 7) === (from & 7)) sameFile = true;
              if ((oFrom >> 4) === (from >> 4)) sameRank = true;
            }
          }

          if (sameTarget) {
            if (!sameFile) {
              san += String.fromCharCode(97 + (from & 7));
            } else if (!sameRank) {
              san += String.fromCharCode(56 - (from >> 4));
            } else {
              san += sqToAlgebraic(from);
            }
          }

          if (captured !== EMPTY) san += 'x';
          san += sqToAlgebraic(to);
        }
      }

      // Check / Checkmate suffix
      if (makeMove(m)) {
        if (inCheck()) {
          const replies = getLegalMoves();
          san += (replies.length === 0) ? '#' : '+';
        }
        unmakeMove();
      }
      return san;
    }

    function pvToSAN(pvMoves) {
      const sans = [];
      let pushed = 0;
      for (let i = 0; i < pvMoves.length; i++) {
        const m = pvMoves[i];
        const legal = getLegalMoves();
        if (legal.indexOf(m) === -1) break;
        sans.push(moveToSAN(m));
        makeMove(m);
        pushed++;
      }
      while (pushed > 0) {
        unmakeMove();
        pushed--;
      }
      return sans;
    }

    function getGameStatus() {
      const legal = getLegalMoves();
      const check = inCheck();
      if (legal.length === 0) {
        if (check) {
          return {
            over: true,
            result: side === WHITE ? 'black' : 'white',
            reason: 'checkmate'
          };
        }
        return { over: true, result: 'draw', reason: 'stalemate' };
      }
      if (fiftyMove >= 100) {
        return { over: true, result: 'draw', reason: 'fifty_move' };
      }
      if (countRepetitions() >= 2) {
        return { over: true, result: 'draw', reason: 'repetition' };
      }
      if (isInsufficientMaterial()) {
        return { over: true, result: 'draw', reason: 'insufficient_material' };
      }
      return { over: false, result: null, reason: null, inCheck: check, legalCount: legal.length };
    }

    // =========================================================================
    // 16. ITERATIVE DEEPENING TOP-LEVEL SEARCH
    // =========================================================================
    function search(searchOpts) {
      searchOpts = searchOpts || {};
      const maxDepth = Math.min(MAX_PLY - 4, searchOpts.maxDepth || 32);
      const timeMs = searchOpts.timeMs || 2000;
      const useBook = searchOpts.useBook !== false;
      const randomWeakness = searchOpts.randomBlunderCp || 0; // 0 for max strength
      const onInfo = searchOpts.onInfo || null;

      const legal = getLegalMoves();
      if (legal.length === 0) {
        return { bestMove: 0, bestUCI: '0000', bestSAN: '', score: inCheck() ? -MATE_SCORE : 0, depth: 0, nodes: 0, timeMs: 0, pv: [], pvSAN: [] };
      }

      // 1. Opening Book lookup
      if (useBook && histPly <= 20) {
        const bookMove = probeOpeningBook(false);
        if (bookMove) {
          const san = moveToSAN(bookMove);
          const uci = moveToUCI(bookMove);
          const info = {
            bestMove: bookMove,
            bestUCI: uci,
            bestSAN: san,
            score: side === WHITE ? 18 : -18,
            scorePov: 18,
            depth: 0,
            selDepth: 0,
            nodes: 1,
            nps: 0,
            timeMs: 1,
            fromBook: true,
            pv: [uci],
            pvSAN: [san]
          };
          if (onInfo) onInfo(info);
          return info;
        }
      }

      // Single forced move shortcut
      if (legal.length === 1 && !searchOpts.analyzeForced) {
        const m = legal[0];
        makeMove(m);
        const sc = -evaluate();
        unmakeMove();
        const san = moveToSAN(m);
        const uci = moveToUCI(m);
        return {
          bestMove: m,
          bestUCI: uci,
          bestSAN: san,
          score: side === WHITE ? sc : -sc,
          scorePov: sc,
          depth: 1,
          selDepth: 1,
          nodes: 1,
          nps: 1000,
          timeMs: 1,
          fromBook: false,
          pv: [uci],
          pvSAN: [san]
        };
      }

      // Age history table gently between moves so tactical memory persists
      for (let i = 0; i < historyTable.length; i++) {
        historyTable[i] = (historyTable[i] >> 1);
      }
      killer1.fill(0);
      killer2.fill(0);

      nodes = 0;
      selDepth = 0;
      stopSearch = false;

      const t0 = nowMs();
      const softLimit = timeMs * 0.48;
      hardDeadline = timeMs > 0 ? (t0 + timeMs) : 0;

      let bestMove = legal[0];
      let bestScore = 0;
      let completedDepth = 0;
      let bestPvMoves = [bestMove];

      for (let d = 1; d <= maxDepth; d++) {
        let alpha = -INF;
        let beta = INF;
        let delta = 32;

        if (d >= 5) {
          alpha = Math.max(-INF, bestScore - delta);
          beta = Math.min(INF, bestScore + delta);
        }

        let score = 0;
        while (true) {
          score = negamax(d, alpha, beta, 0, true, 0);
          if (stopSearch) break;

          if (score <= alpha) {
            beta = (alpha + beta) >> 1;
            alpha = Math.max(-INF, score - delta);
            delta += (delta >> 1) + 16;
          } else if (score >= beta) {
            beta = Math.min(INF, score + delta);
            delta += (delta >> 1) + 16;
          } else {
            break;
          }

          if (delta > 600) {
            alpha = -INF;
            beta = INF;
          }
        }

        if (stopSearch) {
          // Even if aborted mid-depth, if root PV move was updated cleanly at ply 0 with a higher score, keep completed depth
          break;
        }

        completedDepth = d;
        bestScore = score;
        if (pvLength[0] > 0 && pvTable[0] !== 0) {
          bestMove = pvTable[0];
          bestPvMoves = [];
          for (let p = 0; p < pvLength[0]; p++) {
            bestPvMoves.push(pvTable[p]);
          }
        }

        const elapsed = Math.max(1, nowMs() - t0);
        const nps = Math.round((nodes * 1000) / elapsed);
        const pvUCI = bestPvMoves.map(moveToUCI);
        const pvSAN = pvToSAN(bestPvMoves);

        if (onInfo) {
          onInfo({
            depth: completedDepth,
            selDepth: selDepth,
            score: side === WHITE ? bestScore : -bestScore,
            scorePov: bestScore,
            nodes: nodes,
            nps: nps,
            timeMs: Math.round(elapsed),
            bestMove: bestMove,
            bestUCI: moveToUCI(bestMove),
            bestSAN: moveToSAN(bestMove),
            pv: pvUCI,
            pvSAN: pvSAN,
            fromBook: false
          });
        }

        // Stop early if mate proven within searched depth
        if (bestScore > MATE_THRESHOLD && (MATE_SCORE - bestScore) <= d) {
          break;
        }

        // Soft time management stop
        if (timeMs > 0 && elapsed >= softLimit) {
          break;
        }
      }

      // Optional casual/beginner imperfection when randomBlunderCp > 0
      if (randomWeakness > 0 && legal.length > 1) {
        let pick = bestMove;
        let pickVal = -INF;
        for (let i = 0; i < legal.length; i++) {
          const m = legal[i];
          makeMove(m);
          const v = -evaluate() + (Math.random() - 0.5) * randomWeakness * 2;
          unmakeMove();
          if (v > pickVal) {
            pickVal = v;
            pick = m;
          }
        }
        bestMove = pick;
        bestPvMoves = [bestMove];
      }

      const totalElapsed = Math.max(1, nowMs() - t0);
      return {
        bestMove: bestMove,
        bestUCI: moveToUCI(bestMove),
        bestSAN: moveToSAN(bestMove),
        score: side === WHITE ? bestScore : -bestScore,
        scorePov: bestScore,
        depth: completedDepth,
        selDepth: selDepth,
        nodes: nodes,
        nps: Math.round((nodes * 1000) / totalElapsed),
        timeMs: Math.round(totalElapsed),
        fromBook: false,
        pv: bestPvMoves.map(moveToUCI),
        pvSAN: pvToSAN(bestPvMoves)
      };
    }

    // =========================================================================
    // 17. PERFT VERIFICATION UTILITY
    // =========================================================================
    function perft(depth) {
      if (depth === 0) return 1;
      const count = generateMoves(depth, false);
      const base = depth << 8;
      let total = 0;
      for (let i = 0; i < count; i++) {
        const m = MOVE_STACK[base + i];
        if (makeMove(m)) {
          total += perft(depth - 1);
          unmakeMove();
        }
      }
      return total;
    }

    // =========================================================================
    // 18. INITIALIZE & PUBLIC API
    // =========================================================================
    buildOpeningBook();
    loadFEN(START_FEN);

    return {
      WHITE: WHITE,
      BLACK: BLACK,
      PAWN: PAWN,
      KNIGHT: KNIGHT,
      BISHOP: BISHOP,
      ROOK: ROOK,
      QUEEN: QUEEN,
      KING: KING,
      START_FEN: START_FEN,
      MATE_SCORE: MATE_SCORE,
      MATE_THRESHOLD: MATE_THRESHOLD,

      loadFEN: loadFEN,
      getFEN: getFEN,
      clearTables: clearTables,
      getSide: function () { return side; },
      getKingSq: function (c) { return kingSq[c]; },
      getPieceAt: function (sq) { return board[sq]; },
      getBoard8x8: function () {
        const grid = [];
        for (let r = 0; r < 8; r++) {
          const row = [];
          for (let f = 0; f < 8; f++) {
            row.push(board[(r << 4) | f]);
          }
          grid.push(row);
        }
        return grid;
      },
      getHistPly: function () { return histPly; },
      getHistoryUCIs: function () {
        const arr = [];
        for (let i = 0; i < histPly; i++) {
          arr.push(moveToUCI(histMove[i]));
        }
        return arr;
      },

      inCheck: inCheck,
      isSquareAttacked: isSquareAttacked,
      getLegalMoves: getLegalMoves,
      getLegalMoveObjects: function () {
        const moves = getLegalMoves();
        return moves.map(function (m) {
          return {
            raw: m,
            from: moveFrom(m),
            to: moveTo(m),
            fromAlg: sqToAlgebraic(moveFrom(m)),
            toAlg: sqToAlgebraic(moveTo(m)),
            uci: moveToUCI(m),
            san: moveToSAN(m),
            captured: moveCaptured(m),
            promo: movePromo(m),
            flag: moveFlag(m),
            moved: moveMoved(m)
          };
        });
      },

      makeMove: makeMove,
      makeMoveUCI: function (uci) {
        const m = findLegalMoveByUCI(uci);
        if (!m) return null;
        const san = moveToSAN(m);
        const obj = {
          raw: m,
          from: moveFrom(m),
          to: moveTo(m),
          uci: uci,
          san: san,
          captured: moveCaptured(m),
          promo: movePromo(m),
          flag: moveFlag(m),
          moved: moveMoved(m)
        };
        makeMove(m);
        return obj;
      },
      unmakeMove: function () {
        if (histPly === 0) return false;
        unmakeMove();
        return true;
      },

      evaluate: evaluate,
      search: search,
      stop: function () { stopSearch = true; },
      perft: perft,
      getGameStatus: getGameStatus,

      algebraicToSq: algebraicToSq,
      sqToAlgebraic: sqToAlgebraic,
      moveToUCI: moveToUCI,
      moveToSAN: moveToSAN,
      unpackMove: function (m) {
        return {
          raw: m,
          from: moveFrom(m),
          to: moveTo(m),
          captured: moveCaptured(m),
          promo: movePromo(m),
          flag: moveFlag(m),
          moved: moveMoved(m),
          uci: moveToUCI(m)
        };
      },

      // Internal snapshot verification helper for tests
      _debugHashes: function () {
        return { hashLo: hashLo, hashHi: hashHi, pawnLo: pawnLo, pawnHi: pawnHi, mgW: mgScore[0], mgB: mgScore[1], egW: egScore[0], egB: egScore[1], phase: gamePhase };
      },
      _recomputeDerivedState: recomputeDerivedState
    };
  }

  /**
   * Builds a self-contained Blob Web Worker URL from createChessEngine.toString()
   * so background multi-threaded AI calculation works seamlessly even on offline file:// URLs!
   */
  function createEngineWorker() {
    const workerCode = [
      '"use strict";',
      createChessEngine.toString(),
      'const engine = createChessEngine({ ttBits: 20 });',
      'self.onmessage = function(e) {',
      '  const msg = e.data || {};',
      '  if (msg.type === "reset") {',
      '    engine.clearTables();',
      '    engine.loadFEN(msg.fen || engine.START_FEN);',
      '    self.postMessage({ type: "ready" });',
      '  } else if (msg.type === "search") {',
      '    engine.loadFEN(msg.fen || engine.START_FEN);',
      '    if (Array.isArray(msg.moves)) {',
      '      for (let i = 0; i < msg.moves.length; i++) {',
      '        engine.makeMoveUCI(msg.moves[i]);',
      '      }',
      '    }',
      '    const result = engine.search({',
      '      maxDepth: msg.maxDepth || 32,',
      '      timeMs: msg.timeMs || 2500,',
      '      useBook: msg.useBook !== false,',
      '      randomBlunderCp: msg.randomBlunderCp || 0,',
      '      onInfo: function(info) {',
      '        self.postMessage({ type: "info", requestId: msg.requestId, info: info });',
      '      }',
      '    });',
      '    self.postMessage({ type: "bestmove", requestId: msg.requestId, result: result });',
      '  }',
      '};'
    ].join('\n');

    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    return new Worker(url);
  }

  const exported = {
    createChessEngine: createChessEngine,
    createEngineWorker: createEngineWorker
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  root.NusantaraChess = exported;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));

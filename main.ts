// Rubik's Cube solver for make.fun bounty rubiks-cube-solver-01-run-20261206.
//
// Herbert Kociemba's two-phase algorithm, implemented from scratch in this
// single file (Node 22, standard library only). Phase 1 drives the cube into
// the subgroup <U, D, R2, F2, L2, B2> by iterative deepening; phase 2 then
// solves inside that subgroup. Unlike a first-solution-only driver, the
// search keeps going after its first solution and keeps the shortest one it
// finds until a deterministic node budget is spent, so the answers come out
// shorter than the house baseline's first-solution replies.
//
// Determinism: the search counts nodes, never the wall clock, and every
// decision (move order, table build, budget) is fixed, so two runs write
// byte-identical output. One program answers all ten instances in /input;
// it writes /output/<id>/solution.txt for each, creating the directory.
//
// Input:  /input/<id>/cube.txt  - 54-letter facelet string, Kociemba order
//                                  (faces U, R, F, D, L, B, nine each).
// Output: /output/<id>/solution.txt - moves separated by whitespace, each
//                                  U/R/F/D/L/B alone (quarter), '2' (half),
//                                  "'" (counter-quarter); half-turn metric.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ------------------------------------------------------------------ cube model

const FACES = 'URFDLB';

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB and edges UR, UF, UL, UB,
// DR, DF, DL, DB, FR, FL, BL, BR, numbered in that order.
const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7, FR = 8, FL = 9, BL = 10, BR = 11;

const slot = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_SLOTS: number[][] = [
  [slot('U', 9), slot('R', 1), slot('F', 3)], [slot('U', 7), slot('F', 1), slot('L', 3)],
  [slot('U', 1), slot('L', 1), slot('B', 3)], [slot('U', 3), slot('B', 1), slot('R', 3)],
  [slot('D', 3), slot('F', 9), slot('R', 7)], [slot('D', 1), slot('L', 9), slot('F', 7)],
  [slot('D', 7), slot('B', 9), slot('L', 7)], [slot('D', 9), slot('R', 9), slot('B', 7)],
];
const EDGE_SLOTS: number[][] = [
  [slot('U', 6), slot('R', 2)], [slot('U', 8), slot('F', 2)], [slot('U', 4), slot('L', 2)], [slot('U', 2), slot('B', 2)],
  [slot('D', 6), slot('R', 8)], [slot('D', 2), slot('F', 8)], [slot('D', 4), slot('L', 8)], [slot('D', 8), slot('B', 8)],
  [slot('F', 6), slot('R', 4)], [slot('F', 4), slot('L', 6)], [slot('B', 6), slot('L', 4)], [slot('B', 4), slot('R', 6)],
];
const CORNER_LETTERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_LETTERS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six face turns as cubie permutations with their orientation changes.
// A turn is read as: the cubie now at position `to` came from position
// `cp[to]` (corners) / `ep[to]` (edges), twisted by `co[to]` / `eo[to]`.
// This is the standard Kociemba face-turn data: U, R, F, D, L, B.
const TURNS = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

type Turn = { cp: number[]; co: number[]; ep: number[]; eo: number[] };

/** A cube as corner/edge permutations plus orientations. */
class CubieCube {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
  constructor(other?: CubieCube) {
    this.cp = other ? other.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = other ? other.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = other ? other.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = other ? other.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone(): CubieCube { return new CubieCube(this); }
  multiplyCorners(m: Turn): CubieCube {
    const cp = new Array<number>(8);
    const co = new Array<number>(8);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp = cp;
    this.co = co;
    return this;
  }
  multiplyEdges(m: Turn): CubieCube {
    const ep = new Array<number>(12);
    const eo = new Array<number>(12);
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.ep = ep;
    this.eo = eo;
    return this;
  }
  /** Move number m: face * 3 + power (0 quarter, 1 half, 2 counter-quarter). */
  turn(m: number): CubieCube {
    const face = TURNS[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.multiplyCorners(face).multiplyEdges(face);
    return this;
  }
  apply(moves: number[]): CubieCube {
    for (const m of moves) this.turn(m);
    return this;
  }
  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets(): string {
    const out = new Array<string>(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++)
      for (let n = 0; n < 3; n++)
        out[CORNER_SLOTS[i][(n + this.co[i]) % 3]] = CORNER_LETTERS[this.cp[i]][n];
    for (let i = 0; i < 12; i++)
      for (let n = 0; n < 2; n++)
        out[EDGE_SLOTS[i][(n + this.eo[i]) % 2]] = EDGE_LETTERS[this.ep[i]][n];
    return out.join('');
  }
  /** The cube a facelet string names, or null when it names no real cube. */
  static fromFacelets(s: string): CubieCube | null {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new CubieCube();
    const seenC = new Set<number>();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_SLOTS[i][ori]] !== 'U' && s[CORNER_SLOTS[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_SLOTS[i][(ori + 1) % 3]];
      const col2 = s[CORNER_SLOTS[i][(ori + 2) % 3]];
      const j = CORNER_LETTERS.findIndex(
        (cc) => cc[0] === s[CORNER_SLOTS[i][ori]] && cc[1] === col1 && cc[2] === col2,
      );
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_SLOTS[i][0]];
      const b = s[EDGE_SLOTS[i][1]];
      let j = EDGE_LETTERS.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) {
        j = EDGE_LETTERS.findIndex((ec) => ec[0] === b && ec[1] === a);
        o = 1;
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

/** The name of move number m: U, U2, U', R, ... */
const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ------------------------------------------------------------------ coordinates

const choose = (n: number, k: number): number => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const rotateLeft = (a: number[], l: number, r: number): void => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};
const rotateRight = (a: number[], l: number, r: number): void => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

/**
 * A coordinate for the cubies `start..end` of the corners or the edges: the
 * index packs (a) which positions those cubies occupy (a combination rank)
 * and (b) their order inside those positions (a Lehmer code). `fromEnd`
 * ranks the combination from the last position instead of the first.
 */
function permutationCoordinate(corners: boolean, start: number, end: number, fromEnd = false) {
  const span = end - start;
  const maxB = factorial(span + 1);
  const maxAll = corners ? 7 : 11;
  const field = corners ? 'cp' : 'ep';
  const ours = new Array<number>(span + 1).fill(0);
  return {
    set(cube: CubieCube, index: number): CubieCube {
      for (let i = 0; i <= span; i++) ours[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = (cube as unknown as Record<string, number[]>)[field];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= span; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(ours, 0, j);
          k--;
        }
      }
      let x = span;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = choose(maxAll - j, x + 1);
          if (a - c >= 0) {
            perm[j] = ours[span - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = choose(j, x + 1);
          if (a - c >= 0) {
            perm[j] = ours[x];
            a -= c;
            x--;
          }
        }
      }
      return cube;
    },
    get(cube: CubieCube): number {
      const perm = (cube as unknown as Record<string, number[]>)[field];
      for (let i = 0; i <= span; i++) ours[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += choose(maxAll - j, x + 1);
            ours[span - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += choose(j, x + 1);
            ours[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = span; j >= 0; j--) {
        let k = 0;
        while (ours[j] !== start + j) {
          rotateLeft(ours, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube: CubieCube, twist: number): CubieCube {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube: CubieCube): number {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube: CubieCube, flip: number): CubieCube {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube: CubieCube): number {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationCoordinate(true, 0, 5),
  URtoUL: permutationCoordinate(false, 0, 2),
  UBtoDF: permutationCoordinate(false, 3, 5),
  URtoDF: permutationCoordinate(false, 0, 5),
  FRtoBR: permutationCoordinate(false, 8, 11, true),
};

const cornerParity = (cube: CubieCube): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// ------------------------------------------------------------------ tables

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;
const N_PARITY = 2;

// How a move flips the corner parity, by current parity (0/1) and move.
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Moves allowed after a move of face `last` (6 = none yet): never the same
 *  face twice running; opposite faces only in the order U D, R L, F B. */
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++)
    if (last === 6 || (face !== last && face !== last - 3))
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))),
);

const T: Record<string, Int32Array | Uint8Array> = {};

function moveTable(corners: boolean, coord: keyof typeof COORD, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = new CubieCube();
  const apply = corners ? 'multiplyCorners' : 'multiplyEdges';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        (cube as unknown as Record<string, (m: Turn) => CubieCube>)[apply](TURNS[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      (cube as unknown as Record<string, (m: Turn) => CubieCube>)[apply](TURNS[j]);
    }
  }
  return table;
}

function pruningTable(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

function initTables(): void {
  if ((T as Record<string, unknown>).ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  // Merging the two 3-edge coordinates (URtoUL, UBtoDF) into URtoDF.
  T.merge = new Int32Array(336 * 336);
  const a = new CubieCube();
  const b = new CubieCube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      (T.merge as Int32Array)[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  const allMoves = Array.from({ length: 18 }, (_, m) => m);
  const twist = T.twist as Int32Array;
  const flip = T.flip as Int32Array;
  const frtobr = T.FRtoBR as Int32Array;
  const urftodlf = T.URFtoDLF as Int32Array;
  const urtodf = T.URtoDF as Int32Array;
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, allMoves, (i, m) => {
    const slice = i % N_SLICE1;
    const tw = (i / N_SLICE1) | 0;
    return twist[tw * 18 + m] * N_SLICE1 + ((frtobr[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, allMoves, (i, m) => {
    const slice = i % N_SLICE1;
    const fl = (i / N_SLICE1) | 0;
    return flip[fl * 18 + m] * N_SLICE1 + ((frtobr[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (urftodlf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (urtodf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  (T as Record<string, unknown>).ready = true;
}

// ------------------------------------------------------------------ the search

const NODES_PER_CUBE = 20000000;

/**
 * The shortest solution this search finds for `cube` within `maxLength`
 * moves and the node budget: phase 1 by iterative deepening into the
 * subgroup, then phase 2 inside the moves left. It keeps searching after
 * its first solution for shorter ones until the node budget is spent.
 * Returns { moves, nodes }; moves is null when nothing fits maxLength.
 */
export function solveCube(
  cube: CubieCube,
  { maxLength = 22, nodes = NODES_PER_CUBE }: { maxLength?: number; nodes?: number } = {},
): { moves: number[] | null; nodes: number } {
  initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);
  const sliceTwist = T.sliceTwist as Uint8Array;
  const sliceFlip = T.sliceFlip as Uint8Array;
  const sliceURFtoDLFParity = T.sliceURFtoDLFParity as Uint8Array;
  const sliceURtoDFParity = T.sliceURtoDFParity as Uint8Array;
  const twistTab = T.twist as Int32Array;
  const flipTab = T.flip as Int32Array;
  const frtobrTab = T.FRtoBR as Int32Array;
  const urftodlfTab = T.URFtoDLF as Int32Array;
  const urtodfTab = T.URtoDF as Int32Array;
  const urtoulTab = T.URtoUL as Int32Array;
  const ubtodfTab = T.UBtoDF as Int32Array;
  const mergeTab = T.merge as Int32Array;

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip: number, twist: number, slice: number): number =>
    Math.max(sliceFlip[N_SLICE1 * flip + slice], sliceTwist[N_SLICE1 * twist + slice]);
  const dist2 = (urtodf: number, urftodlf: number, frtobr: number, parity: number): number =>
    Math.max(
      sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
      sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity],
    );

  function phase2(depth: number, togo: number, urtodf: number, urftodlf: number, frtobr: number, parity: number, last: number): boolean {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, urtodfTab[urtodf * 18 + m], urftodlfTab[urftodlf * 18 + m], frtobrTab[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = urftodlfTab[urftodlf * 18 + m];
      frtobr = frtobrTab[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = urtoulTab[urtoul * 18 + m];
      ubtodf = ubtodfTab[ubtodf * 18 + m];
    }
    const urtodf = mergeTab[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, flipTab[flip * 18 + m], twistTab[twist * 18 + m], (frtobrTab[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// ------------------------------------------------------------------ driver

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();
for (const id of readdirSync(INPUT_DIR).sort()) {
  const cube = CubieCube.fromFacelets(readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const { moves } = solveCube(cube);
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}

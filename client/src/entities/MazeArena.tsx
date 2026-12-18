import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import {
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from '@react-three/rapier';
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
} from 'three';

/* -------------------------------------------------------------------------- */
/*  Jungle Cliff Village Arena (v25)                                          */
/*                                                                            */
/*  - Fixes misaligned, trunk-clipping, and lake-edge stair runs              */
/*  - Keeps 3-floor temple, tall towers, west/NW hollow & pillar structures,  */
/*    waterfall, small lake, jungle stilt houses, and trees                   */
/*  - Fixed per-block color (zero color shifting/flicker)                      */
/* -------------------------------------------------------------------------- */

interface MazeArenaProps {
  registerSyncedBody: (id: string, body: RapierRigidBody | null) => void;
}

type Vec3 = [number, number, number];

interface Block {
  p: Vec3;
  s: Vec3;
  c: Color;
}

const WALL_H = 24;
const STEP_H = 0.5;
const LAKE_TOP_Y = 1.1;

const PALETTE = {
  stone: ['#8f8b75', '#9b957a', '#857f6b', '#a39c80'],
  rock: ['#524d42', '#615b4d', '#454138'],
  wood: ['#8a5a2b', '#7c4d2b', '#6f4524'],
  crate: ['#a87038', '#b07b40', '#9a6630'],
  moss: ['#5d7d34', '#6b8a3a', '#53722e'],
  leaf: ['#2b6e2f', '#388537', '#235928'],
  water: ['#2da4bf', '#35b3cf', '#2691a8'],
  trim: '#b6ae90',
  torch: '#ffae42',
  trunk: '#735331',
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOVABLE_CRATES: { id: string; position: Vec3; size: number }[] = [
  { id: 'crate-0', position: [-6, 0.75, 12], size: 1.5 },
  { id: 'crate-1', position: [-4.2, 0.75, 12.6], size: 1.5 },
  { id: 'crate-2', position: [6, 0.75, -12], size: 1.5 },
  { id: 'crate-3', position: [10, 0.75, 22], size: 1.5 },
  { id: 'crate-4', position: [-12, 0.75, -12], size: 1.5 },
  { id: 'crate-5', position: [26, 0.75, 4], size: 1.5 },
];

const KEEP_CLEAR: {
  name: string;
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
}[] = [
  { name: 'spawn [0,2,0]', x: 0, z: 0, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [18,2,18]', x: 18, z: 18, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [-18,2,18]', x: -18, z: 18, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [18,2,-18]', x: 18, z: -18, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [-18,2,-18]', x: -18, z: -18, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'hp-plaza-north', x: 0, z: -9, r: 1.2, y0: 0.05, y1: 3 },
  { name: 'hp-east-ledge', x: 17, z: -2, r: 1.2, y0: 1.55, y1: 3.5 },
  { name: 'hp-west-shrine', x: -34, z: -12, r: 1.2, y0: 0.05, y1: 3 },
  { name: 'hp-south-plaza', x: 0, z: 18, r: 1.2, y0: 0.05, y1: 3 },
];

function buildArena() {
  const rand = mulberry32(2026);
  const pick = (arr: string[]) => arr[Math.floor(rand() * arr.length)];
  const fixedColor = (hex: string | string[]) =>
    new Color(Array.isArray(hex) ? pick(hex) : hex);

  const solids: Block[] = [];
  const glow: Block[] = [];
  const trunks: Block[] = [];
  const foliage: Block[] = [];

  const solid = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    baseY = 0,
    hex?: string | string[]
  ) => {
    const col = hex
      ? fixedColor(hex)
      : rand() < 0.25
        ? fixedColor(PALETTE.stone).lerp(fixedColor(PALETTE.moss), 0.4)
        : fixedColor(PALETTE.stone);
    solids.push({
      p: [x, baseY + h / 2, z],
      s: [w, h, d],
      c: col,
    });
  };

  const isClearForSmallTree = (
    x: number,
    z: number,
    baseY: number,
    trunkH: number,
    crownTopY: number,
    clearanceR = 2.6
  ) => {
    if (Math.abs(x) > 47.5 || Math.abs(z) > 47.5) return false;

    for (const k of KEEP_CLEAR) {
      const dist = Math.hypot(x - k.x, z - k.z);
      if (dist < k.r + clearanceR && baseY < k.y1 && crownTopY > k.y0) {
        return false;
      }
    }

    for (const c of MOVABLE_CRATES) {
      const dist = Math.hypot(x - c.position[0], z - c.position[2]);
      if (dist < c.size + clearanceR && baseY < c.position[1] + c.size) {
        return false;
      }
    }

    for (const b of solids) {
      const bMinY = b.p[1] - b.s[1] / 2;
      const bMaxY = b.p[1] + b.s[1] / 2;
      if (bMaxY <= baseY + 0.05 || bMinY >= crownTopY) continue;

      const hw = b.s[0] / 2 + clearanceR;
      const hd = b.s[2] / 2 + clearanceR;
      if (Math.abs(x - b.p[0]) < hw && Math.abs(z - b.p[2]) < hd) {
        return false;
      }
    }

    return trunkH >= 2.4;
  };

  const smallTree = (
    x: number,
    z: number,
    trunkH = 3.2,
    baseY = 0,
    clearanceR = 2.2
  ) => {
    const crownBase = baseY + trunkH;
    const crownTop = crownBase + 2.5;
    if (!isClearForSmallTree(x, z, baseY, trunkH, crownTop, clearanceR)) {
      return;
    }
    solid(x, z, 1.4, 1.4, trunkH, baseY, PALETTE.trunk);
    solid(x, z, 4.4, 4.4, 0.85, crownBase, PALETTE.leaf);
    solid(x, z, 3.0, 3.0, 0.9, crownBase + 0.85, PALETTE.moss);
    solid(x, z, 1.7, 1.7, 0.75, crownBase + 1.75, PALETTE.leaf);
  };

  const stairs = (
    startX: number,
    startZ: number,
    dir: [number, number],
    width: number,
    count: number,
    stepD: number,
    baseY = 0
  ) => {
    for (let i = 0; i < count; i++) {
      const along = i * stepD + stepD / 2;
      const alongX = dir[0] !== 0;
      solid(
        startX + dir[0] * along,
        startZ + dir[1] * along,
        alongX ? stepD : width,
        alongX ? width : stepD,
        (i + 1) * STEP_H,
        baseY
      );
    }
  };

  const connectStairs = (
    landingX: number,
    landingZ: number,
    dir: [number, number],
    width: number,
    stepD: number,
    baseY: number,
    targetTopY: number
  ) => {
    const count = Math.max(1, Math.round((targetTopY - baseY) / STEP_H));
    const totalRun = count * stepD;
    const startX = landingX - dir[0] * totalRun;
    const startZ = landingZ - dir[1] * totalRun;
    stairs(startX, startZ, dir, width, count, stepD, baseY);
  };

  const ladderStairs = (
    landingX: number,
    landingZ: number,
    dir: [number, number],
    width: number,
    baseY: number,
    targetTopY: number
  ) => {
    connectStairs(landingX, landingZ, dir, width, 0.22, baseY, targetTopY);
  };

  const trimBand = (
    x: number,
    z: number,
    w: number,
    d: number,
    topY: number
  ) => {
    if (topY < 3.0) return;
    solid(x, z, w + 0.25, d + 0.25, 0.22, topY, PALETTE.trim);
  };

  const brazier = (x: number, z: number, baseY = 0) => {
    solid(x, z, 1.15, 1.15, 1.2, baseY);
    solid(x, z, 1.4, 1.4, 0.24, baseY + 1.2, PALETTE.trim);
    glow.push({
      p: [x, baseY + 1.68, z],
      s: [0.55, 0.5, 0.55],
      c: fixedColor(PALETTE.torch),
    });
  };

  const canopyTree = (
    x: number,
    z: number,
    trunkH = 5.5,
    baseY = 0,
    landingEdge?: {
      landingX: number;
      landingZ: number;
      dir: [number, number];
      width: number;
      stepD: number;
    }
  ) => {
    solid(x, z, 2.8, 2.8, trunkH, baseY, PALETTE.trunk);
    const crownBase = baseY + trunkH;
    solid(x, z, 8.8, 8.8, 1.2, crownBase, PALETTE.leaf);
    solid(x, z, 6.4, 6.4, 1.3, crownBase + 1.2, PALETTE.moss);
    solid(x, z, 3.8, 3.8, 1.3, crownBase + 2.5, PALETTE.leaf);

    if (landingEdge) {
      connectStairs(
        landingEdge.landingX,
        landingEdge.landingZ,
        landingEdge.dir,
        landingEdge.width,
        landingEdge.stepD,
        baseY,
        crownBase
      );
    }
  };

  const miniStructure = (
    x: number,
    z: number,
    w: number,
    d: number,
    deckH: number,
    hasRoof = true,
    stairDir?: [number, number]
  ) => {
    solid(x, z, w, d, deckH, 0);
    if (deckH >= 3.0) trimBand(x, z, w, d, deckH);
    const postH = 2.6;
    const ox = w / 2 - 0.6;
    const oz = d / 2 - 0.6;
    for (const [px, pz] of [
      [x - ox, z - oz],
      [x + ox, z - oz],
      [x - ox, z + oz],
      [x + ox, z + oz],
    ]) {
      solid(px, pz, 0.55, 0.55, postH, deckH, PALETTE.wood);
    }
    if (hasRoof) {
      solid(x, z, w + 0.8, d + 0.8, 0.5, deckH + postH, PALETTE.wood);
    }
    if (stairDir) {
      const lx =
        stairDir[0] > 0
          ? x + w / 2
          : stairDir[0] < 0
            ? x - w / 2
            : x;
      const lz =
        stairDir[1] > 0
          ? z + d / 2
          : stairDir[1] < 0
            ? z - d / 2
            : z;
      connectStairs(
        lx,
        lz,
        stairDir,
        Math.min(3.4, Math.max(2.4, w * 0.5)),
        0.6,
        0,
        deckH
      );
    }
  };

  const jungleHouse = (
    x: number,
    z: number,
    w: number,
    d: number,
    stiltH: number,
    stairDir?: [number, number]
  ) => {
    const ox = w / 2 - 0.7;
    const oz = d / 2 - 0.7;
    for (const [px, pz] of [
      [x - ox, z - oz],
      [x + ox, z - oz],
      [x - ox, z + oz],
      [x + ox, z + oz],
    ]) {
      solid(px, pz, 0.7, 0.7, stiltH, 0, PALETTE.trunk);
    }
    const deckTop = stiltH + 0.55;
    solid(x, z, w, d, 0.55, stiltH, PALETTE.wood);

    const wallH = 2.8;
    for (const [px, pz] of [
      [x - ox, z - oz],
      [x + ox, z - oz],
      [x - ox, z + oz],
      [x + ox, z + oz],
    ]) {
      solid(px, pz, 0.55, 0.55, wallH, deckTop, PALETTE.wood);
    }
    const roofBase = deckTop + wallH;
    solid(x, z, w + 1.0, d + 1.0, 0.55, roofBase, PALETTE.wood);
    solid(x, z, w + 0.2, d + 0.2, 0.55, roofBase + 0.55, PALETTE.moss);

    if (stairDir) {
      const lx =
        stairDir[0] > 0
          ? x + w / 2
          : stairDir[0] < 0
            ? x - w / 2
            : x;
      const lz =
        stairDir[1] > 0
          ? z + d / 2
          : stairDir[1] < 0
            ? z - d / 2
            : z;
      connectStairs(lx, lz, stairDir, 3.0, 0.6, 0, deckTop);
    }
  };

  const splitWall = (
    center: number,
    totalLen: number,
    doorOffset: number | undefined,
    doorWidth: number
  ): [number, number][] => {
    if (doorOffset === undefined) return [[center, totalLen]];
    const start = center - totalLen / 2;
    const end = center + totalLen / 2;
    const gapStart = center + doorOffset - doorWidth / 2;
    const gapEnd = center + doorOffset + doorWidth / 2;
    const segments: [number, number][] = [];
    if (gapStart - start > 0.1) {
      segments.push([(start + gapStart) / 2, gapStart - start]);
    }
    if (end - gapEnd > 0.1) {
      segments.push([(gapEnd + end) / 2, end - gapEnd]);
    }
    return segments;
  };

  const hollowFloorRoom = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    wallH: number,
    baseY: number,
    doors: { N?: number; S?: number; E?: number; W?: number } = {},
    wallThick = 1.0,
    slabThick = 0.7,
    doorWidth = 3.2
  ) => {
    for (const [mx, len] of splitWall(cx, w, doors.N, doorWidth)) {
      solid(mx, cz - d / 2 + wallThick / 2, len, wallThick, wallH, baseY);
    }
    for (const [mx, len] of splitWall(cx, w, doors.S, doorWidth)) {
      solid(mx, cz + d / 2 - wallThick / 2, len, wallThick, wallH, baseY);
    }
    const innerD = Math.max(0.5, d - 2 * wallThick);
    for (const [mz, len] of splitWall(cz, innerD, doors.W, doorWidth)) {
      solid(cx - w / 2 + wallThick / 2, mz, wallThick, len, wallH, baseY);
    }
    for (const [mz, len] of splitWall(cz, innerD, doors.E, doorWidth)) {
      solid(cx + w / 2 - wallThick / 2, mz, wallThick, len, wallH, baseY);
    }
    const topY = baseY + wallH;
    solid(cx, cz, w, d, slabThick, topY, PALETTE.trim);
    return topY + slabThick;
  };

  const pillarFloor = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    pillarH: number,
    baseY: number,
    pillarThick = 0.85,
    deckThick = 0.65,
    hex?: string | string[]
  ) => {
    const ox = w / 2 - pillarThick / 2;
    const oz = d / 2 - pillarThick / 2;
    const colsX = w >= 12 ? [-ox, 0, ox] : [-ox, ox];
    const colsZ = d >= 12 ? [-oz, 0, oz] : [-oz, ox];
    for (const px of colsX) {
      for (const pz of colsZ) {
        solid(
          cx + px,
          cz + pz,
          pillarThick,
          pillarThick,
          pillarH,
          baseY,
          hex ?? PALETTE.stone
        );
      }
    }
    const topY = baseY + pillarH;
    solid(cx, cz, w, d, deckThick, topY, PALETTE.trim);
    return topY + deckThick;
  };

  const crate = (x: number, z: number, size: number, baseY = 0) =>
    solid(x, z, size, size, size, baseY, PALETTE.crate);

  /* -------------------- perimeter & background cliff walls --------------- */
  solid(0, -54, 116, 4, WALL_H, 0, PALETTE.rock);
  solid(0, 54, 116, 4, WALL_H, 0, PALETTE.rock);
  solid(-54, 0, 4, 104, WALL_H, 0, PALETTE.rock);
  solid(54, 0, 4, 104, WALL_H, 0, PALETTE.rock);

  solid(-38, -50.5, 16, 3, 18, 0, PALETTE.rock);
  solid(28, -50.5, 18, 3, 20, 0, PALETTE.rock);
  solid(50.5, -40, 3, 16, 19, 0, PALETTE.rock);
  solid(50.5, 12, 3, 16, 15, 0, PALETTE.rock);

  /* ------------------- kept: towering 3-floor main temple -------------- */
  solid(0, -39, 44, 22, 4.5, 0);
  trimBand(0, -39, 44, 22, 4.5);
  connectStairs(0, -28.0, [0, -1], 10, 0.75, 0, 4.5);
  connectStairs(22.0, -39, [-1, 0], 4.5, 0.7, 0, 4.5);
  connectStairs(-22.0, -39, [1, 0], 4.5, 0.7, 0, 4.5);

  solid(0, -43, 32, 14, 4.5, 4.5);
  trimBand(0, -43, 32, 14, 9.0);
  connectStairs(0, -36.0, [0, -1], 8, 0.7, 4.5, 9.0);

  solid(0, -46.5, 20, 7, 4.5, 9.0);
  trimBand(0, -46.5, 20, 7, 13.5);
  solid(0, -48.2, 10, 3.6, 4.5, 13.5);
  trimBand(0, -48.2, 10, 3.6, 18.0);
  connectStairs(0, -43.0, [0, -1], 5.5, 0.65, 9.0, 13.5);

  for (const px of [-18, -9, 9, 18]) {
    solid(px, -29.5, 2.2, 2.2, 4.5, 4.5);
  }
  brazier(-5.5, -29.5, 4.5);
  brazier(5.5, -29.5, 4.5);

  /* --------- natural cliffside waterfall & small connected lake --------- */
  solid(-38, -49.2, 11, 3.6, 8.5, 0, PALETTE.rock);
  solid(-38, -46.8, 9.5, 2.4, 5.5, 0, PALETTE.rock);
  solid(-43.2, -47.5, 2.2, 5.0, 9.5, 0, PALETTE.rock);
  solid(-32.8, -47.5, 2.2, 5.0, 9.5, 0, PALETTE.rock);

  solid(-38, -42.5, 5.5, 6.0, LAKE_TOP_Y, 0, PALETTE.water);
  solid(-33, -34, 8.0, 13.0, LAKE_TOP_Y, 0, PALETTE.water);
  solid(-26, -22, 14.0, 13.0, LAKE_TOP_Y, 0, PALETTE.water);

  const shoreStones: [number, number, number, number, number, string[]][] = [
    [-33.5, -16.2, 2.4, 1.4, 1.1, PALETTE.rock],
    [-28.5, -15.8, 3.2, 1.6, 1.2, PALETTE.moss],
    [-22.5, -16.5, 2.6, 1.5, 1.0, PALETTE.rock],
    [-19.2, -20.5, 1.5, 2.8, 1.1, PALETTE.moss],
    [-19.4, -25.8, 1.6, 2.4, 1.2, PALETTE.rock],
    [-23.5, -28.8, 2.8, 1.4, 1.0, PALETTE.moss],
    [-29.5, -28.6, 2.5, 1.5, 1.1, PALETTE.rock],
    [-37.5, -24.0, 1.6, 3.4, 1.2, PALETTE.moss],
    [-37.2, -31.5, 1.5, 3.0, 1.1, PALETTE.rock],
    [-28.5, -39.5, 2.6, 1.4, 1.2, PALETTE.moss],
  ];
  shoreStones.forEach(([sx, sz, sw, sd, sh, pal]) => {
    solid(sx, sz, sw, sd, sh, 0, pal);
  });

  /* --------- big & medium west/NW structures (hollow & pillar floors) -- */
  const westHallUpperY = hollowFloorRoom(
    -36,
    -4,
    18,
    14,
    4.0,
    0,
    { E: 0, S: 0 },
    1.1,
    0.7,
    3.4
  );
  connectStairs(-27.0, -4, [-1, 0], 3.8, 0.65, 0, westHallUpperY);
  const westHallTopY = pillarFloor(
    -36,
    -4,
    14,
    10,
    4.0,
    westHallUpperY,
    0.85,
    0.65
  );
  ladderStairs(-30.0, -4, [-1, 0], 2.5, westHallUpperY, westHallTopY);
  brazier(-36, -4, westHallTopY);

  const wswDeckY = hollowFloorRoom(
    -24,
    24,
    14,
    14,
    3.5,
    0,
    { N: 0, E: 0 },
    1.0,
    0.65,
    3.2
  );
  connectStairs(-17.0, 24, [-1, 0], 3.5, 0.65, 0, wswDeckY);
  pillarFloor(-24, 24, 10, 10, 3.5, wswDeckY, 0.8, 0.6);

  pillarFloor(-12, -24, 9, 9, 3.5, 0, 0.75, 0.6, PALETTE.wood);
  connectStairs(-7.5, -24, [1, 0], 2.8, 0.45, 0, 3.5);

  /* --------- jungle stilt houses in open sectors -------------------- */
  jungleHouse(-12, 34, 7.5, 7.5, 2.5, [0, -1]);
  jungleHouse(12, 34, 7.5, 7.5, 2.5, [0, -1]);
  jungleHouse(38, 6, 7.0, 7.0, 2.5, [-1, 0]);
  jungleHouse(-42, 36, 6.5, 6.5, 2.0, [1, 0]);

  /* --------- tall 4-floor east spire with steep ladder-like stairs ---- */
  solid(38, -24, 12, 12, 4.5, 0);
  trimBand(38, -24, 12, 12, 4.5);
  connectStairs(32.0, -24, [1, 0], 3.8, 0.65, 0, 4.5);

  solid(38, -24, 9.5, 9.5, 4.5, 4.5);
  trimBand(38, -24, 9.5, 9.5, 9.0);
  ladderStairs(35.0, -24, [1, 0], 2.4, 4.5, 9.0);

  solid(38, -24, 7.2, 7.2, 4.5, 9.0);
  trimBand(38, -24, 7.2, 7.2, 13.5);
  ladderStairs(38.0, -21.2, [0, -1], 2.4, 9.0, 13.5);

  solid(38, -24, 5.2, 5.2, 4.5, 13.5);
  trimBand(38, -24, 5.2, 5.2, 18.0);
  ladderStairs(41.5, -24, [-1, 0], 2.2, 13.5, 18.0);
  brazier(38.0, -24.0, 18.0);

  /* --------- tall 4-floor south-east tower with steep ladder stairs ---- */
  solid(36, 34, 11, 11, 4.5, 0);
  trimBand(36, 34, 11, 11, 4.5);
  connectStairs(30.5, 34, [1, 0], 3.5, 0.65, 0, 4.5);

  solid(36, 34, 8.5, 8.5, 4.5, 4.5);
  trimBand(36, 34, 8.5, 8.5, 9.0);
  ladderStairs(36.0, 30.5, [0, 1], 2.4, 4.5, 9.0);

  solid(36, 34, 6.2, 6.2, 4.5, 9.0);
  trimBand(36, 34, 6.2, 6.2, 13.5);
  ladderStairs(33.6, 34, [1, 0], 2.2, 9.0, 13.5);

  solid(36, 34, 4.4, 4.4, 3.5, 13.5);
  trimBand(36, 34, 4.4, 4.4, 17.0);
  ladderStairs(36.0, 37.0, [0, -1], 2.2, 13.5, 17.0);
  brazier(36.0, 34.0, 17.0);

  /* --------- multi-height elevation terraces & mini-structures -------- */
  solid(16, -12, 14, 12, 2.0, 0);
  connectStairs(9.0, -12, [1, 0], 3.5, 0.65, 0, 2.0);

  solid(24, 14, 16, 14, 3.5, 0);
  connectStairs(16.0, 14, [1, 0], 3.8, 0.65, 0, 3.5);
  solid(26, 14, 9, 8, 2.5, 3.5);
  ladderStairs(22.2, 14, [1, 0], 2.6, 3.5, 6.0);

  solid(-38, 14, 12, 12, 3.0, 0);
  connectStairs(-32.0, 14, [-1, 0], 3.4, 0.65, 0, 3.0);

  miniStructure(10, -24, 6.5, 6.5, 2.5, true, [0, 1]);
  miniStructure(8, 28, 6.0, 6.0, 1.5, false, [0, -1]);

  /* ------------------ jungle trees around lake & arena --------------- */
  canopyTree(-45, -35, 5.0, 0);
  canopyTree(-25, -44, 5.5, 0);
  canopyTree(-16, -15, 4.8, 0);
  canopyTree(-37, 10, 4.5, 3.0);
  canopyTree(16, -12, 4.5, 2.0);
  canopyTree(24, 14, 4.5, 3.5);
  canopyTree(-24, 42, 5.0, 0);
  canopyTree(24, 42, 5.0, 0);
  canopyTree(34, 22, 5.5, 0, {
    landingX: 35.4,
    landingZ: 22,
    dir: [1, 0],
    width: 3.4,
    stepD: 0.65,
  });

  /* ------------------ small trees in clear pockets ------------------- */
  const smallTreeSpots: [number, number, number, number][] = [
    [-44, -23, 3.1, 0],
    [-12, -33, 3.3, 0],
    [-10, 8, 3.0, 0],
    [11, 8, 3.2, 0],
    [25, -34, 3.4, 0],
    [43, -4, 3.1, 0],
    [43, 14, 3.0, 0],
    [22, 30, 3.2, 0],
    [0, 38, 3.3, 0],
    [-22, 38, 3.1, 0],
    [-44, 24, 3.2, 0],
    [28, -2, 3.0, 0],
  ];
  smallTreeSpots.forEach(([tx, tz, th, by]) => {
    smallTree(tx, tz, th, by, 2.1);
  });

  /* ------------------------------ cover & crates ----------------------- */
  solid(0, -17, 5, 5, 1.8);
  solid(-11, 1, 7, 1.4, 1.8);
  solid(11, -1, 7, 1.4, 1.8);
  solid(-8, 19, 6, 1.4, 1.6);
  solid(8, 19, 6, 1.4, 1.6);

  crate(-7, 6, 1.5);
  crate(7, 8, 1.5);
  crate(14, -12, 1.5);
  crate(22, 24, 1.5);
  crate(-28, 22, 1.5);

  /* ------------------- palms (outside the cliffs only) ------------------- */
  const palm = (x: number, z: number, h: number) => {
    trunks.push({
      p: [x, h / 2, z],
      s: [1, h, 1],
      c: fixedColor(PALETTE.trunk),
    });
    foliage.push({
      p: [x, h + 0.2, z],
      s: [3.6, 1, 3.6],
      c: fixedColor(PALETTE.leaf),
    });
    foliage.push({
      p: [x, h + 0.9, z],
      s: [2.2, 0.9, 2.2],
      c: fixedColor(PALETTE.leaf),
    });
  };
  const ring: [number, number][] = [
    [-50, -59], [-30, -60], [-10, -61], [12, -60], [32, -59], [50, -60],
    [59, -35], [60, -10], [59, 15], [60, 38], [48, 60], [22, 59],
    [-5, 61], [-28, 60], [-50, 59], [-60, 40], [-59, 15], [-60, -12],
    [-59, -38],
  ];
  ring.forEach(([x, z]) => palm(x, z, 10 + rand() * 5));

  return { solids, glow, trunks, foliage };
}

const ARENA = buildArena();

ARENA.solids.forEach((b) => {
  const hw = b.s[0] / 2;
  const hh = b.s[1] / 2;
  const hd = b.s[2] / 2;
  KEEP_CLEAR.forEach((k) => {
    const dx = Math.max(Math.abs(k.x - b.p[0]) - hw, 0);
    const dz = Math.max(Math.abs(k.z - b.p[2]) - hd, 0);
    if (
      dx * dx + dz * dz < k.r * k.r &&
      b.p[1] - hh < k.y1 &&
      b.p[1] + hh > k.y0
    ) {
      console.warn(
        `[MazeArena] block at [${b.p.map((n) => n.toFixed(1))}] blocks ${k.name}`
      );
    }
  });
});

interface InstancedProps {
  items: Block[];
  geometry: BufferGeometry;
  material: Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

function Instanced({
  items,
  geometry,
  material,
  castShadow = false,
  receiveShadow = true,
}: InstancedProps) {
  const ref = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    const q = new Quaternion();
    const e = new Euler();
    const pos = new Vector3();
    const scl = new Vector3();
    items.forEach((it, i) => {
      q.setFromEuler(e.set(0, 0, 0));
      m.compose(pos.set(...it.p), q, scl.set(...it.s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, it.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [items]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
}

interface MovableCrateProps {
  id: string;
  position: Vec3;
  size: number;
  material: Material;
  registerSyncedBody: (id: string, body: RapierRigidBody | null) => void;
}

function MovableCrate({
  id,
  position,
  size,
  material,
  registerSyncedBody,
}: MovableCrateProps) {
  const setRef = useCallback(
    (rb: RapierRigidBody | null) => registerSyncedBody(id, rb),
    [id, registerSyncedBody]
  );

  return (
    <RigidBody
      ref={setRef}
      name="movable-wall"
      type="dynamic"
      position={position}
      density={0.45}
      friction={0}
    >
      <mesh material={material} castShadow receiveShadow>
        <boxGeometry args={[size, size, size]} />
      </mesh>
    </RigidBody>
  );
}

export function MazeArena({ registerSyncedBody }: MazeArenaProps) {
  const geo = useMemo(
    () => ({
      box: new BoxGeometry(1, 1, 1),
      trunk: new CylinderGeometry(0.22, 0.38, 1, 6),
      leaf: new SphereGeometry(1, 6, 4),
    }),
    []
  );

  const mats = useMemo(
    () => ({
      stone: new MeshStandardMaterial({ roughness: 0.92, metalness: 0 }),
      trunk: new MeshStandardMaterial({ roughness: 0.95, metalness: 0 }),
      foliage: new MeshStandardMaterial({
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
      }),
      glow: new MeshBasicMaterial({ toneMapped: false }),
      crate: new MeshStandardMaterial({
        color: '#a87038',
        roughness: 0.85,
        metalness: 0.02,
      }),
      fall: new MeshBasicMaterial({
        color: '#8bd8eb',
        transparent: true,
        opacity: 0.78,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      Object.values(geo).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [geo, mats]);

  return (
    <group>
      <Instanced
        items={ARENA.solids}
        geometry={geo.box}
        material={mats.stone}
        castShadow
      />
      <Instanced
        items={ARENA.glow}
        geometry={geo.box}
        material={mats.glow}
        receiveShadow={false}
      />
      <Instanced
        items={ARENA.trunks}
        geometry={geo.trunk}
        material={mats.trunk}
        receiveShadow={false}
      />
      <Instanced
        items={ARENA.foliage}
        geometry={geo.leaf}
        material={mats.foliage}
        receiveShadow={false}
      />

      <RigidBody type="fixed" colliders={false} name="fixed-wall">
        {ARENA.solids.map((b, i) => (
          <CuboidCollider
            key={i}
            args={[b.s[0] / 2, b.s[1] / 2, b.s[2] / 2]}
            position={b.p}
            friction={0}
          />
        ))}
      </RigidBody>

      <mesh position={[-38, 4.75, -45.55]} material={mats.fall}>
        <planeGeometry args={[6.5, 8.2]} />
      </mesh>

      {MOVABLE_CRATES.map((c) => (
        <MovableCrate
          key={c.id}
          id={c.id}
          position={c.position}
          size={c.size}
          material={mats.crate}
          registerSyncedBody={registerSyncedBody}
        />
      ))}
    </group>
  );
}
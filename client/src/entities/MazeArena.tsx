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
/*  Jungle Cliff Village Arena — STRUCTURE MAP INDEX (#1 to #18)              */
/*  Orientation on top-down map (and spawning at [0, 2, 0] facing -Z):        */
/*    • Top / North   (-Z) : straight ahead toward #1 Main Temple             */
/*    • Bottom / South(+Z) : behind you toward #9, #10, #12, #17              */
/*    • Left / West   (-X) : left side (#2, #3, #4, #15)                      */
/*    • Right / East  (+X) : right side (#7, #8, #11, #13, #14)               */
/*                                                                            */
/*   #1  Main 3-Floor Temple      (center: [0, -39],    top y = 18.0)         */
/*   #2  Waterfall & Basin        (NW corner: [-38, -45.55] curtain)          */
/*   #3  Winding River            (west bank: [-38,-42.5] -> [-28,42])        */
/*   #4  West Hall (2-Story)      (mid-left: [-36, -4],  top y = 9.35)        */
/*   #5  WSW 2-Story Building     (back-left: [-24, 24], top y = 8.25)        */
/*   #6  Lakeside Pavilion        (front-left: [-12, -24], wood, y = 4.1)     */
/*   #7  Spire Tower (4 Floors)   (front-right: [38, -24], top y = 18.0)      */
/*   #8  SE Tower (4 Floors)      (back-right: [36, 34],   top y = 17.0)      */
/*   #9  Back-Left Stilt House    (south-left: [-12, 34])                     */
/*   #10 Back-Right Stilt House   (south-right: [12, 34])                     */
/*   #11 Mid-Right Stilt House    (east wall: [38, 6])                        */
/*   #12 Far Back-Left Stilt House(SW corner: [-42, 36])                      */
/*   #13 Front-Right Terrace      (NE mid: [16, -12], top y = 2.0 + tree)     */
/*   #14 Mid-Right Terrace        (SE mid: [24, 14],  top y = 3.5 / 6.0)      */
/*   #15 Far-Left Terrace         (west mid: [-38, 14], top y = 3.0 + tree)   */
/*   #16 Front-Right Gazebo       (near temple right: [10, -24], has roof)    */
/*   #17 Back-Right Platform      (south mid: [8, 28], no roof)               */
/*   #18 Central Spawn Plaza      (center: [0, 0] + surrounding low walls)    */
/* -------------------------------------------------------------------------- */

interface MazeArenaProps {
  /** Callback from App.tsx that registers movable physics crates for multiplayer sync. */
  registerSyncedBody: (id: string, body: RapierRigidBody | null) => void;
}

type Vec3 = [number, number, number];

/** Single rendered shape inside an InstancedMesh (center pos, box size/scale, color, optional Y rotation). */
interface Block {
  p: Vec3;
  s: Vec3;
  c: Color;
  yaw?: number;
}

// Global height constants shared by walls, stairs, and water
const WALL_H = 24;      // Outer cliff wall height around the whole map
const STEP_H = 0.5;     // Vertical height of each single stair step
const LAKE_TOP_Y = 1.1; // Top surface height of #3 Winding River segments

// Fixed color palettes picked deterministically during generation
const PALETTE = {
  stone: ['#8f8b75', '#9b957a', '#857f6b', '#a39c80'],
  rock: ['#524d42', '#615b4d', '#454138'],
  wood: ['#8a5a2b', '#7c4d2b', '#6f4524'],
  crate: ['#a87038', '#b07b40', '#9a6630'],
  moss: ['#5d7d34', '#6b8a3a', '#53722e'],
  leaf: ['#2b6e2f', '#388537', '#235928'],
  water: '#568c86', // Muted blue-green river color (from demoMaze)
  trim: '#b6ae90',
  torch: '#ffae42',
  trunk: '#735331',
};

/** Deterministic seeded PRNG (Mulberry32) so every player sees identical block colors and palm heights. */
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

/** Dynamic pushable/shootable crates (synced over multiplayer, separate from static arena blocks). */
const MOVABLE_CRATES: { id: string; position: Vec3; size: number }[] = [
  { id: 'crate-0', position: [-6, 0.75, 12], size: 1.5 },     // #18 south-west edge of central plaza
  { id: 'crate-1', position: [-4.2, 0.75, 12.6], size: 1.5 }, // #18 right beside crate-0
  { id: 'crate-2', position: [4, 0.75, -12], size: 1.5 },     // Between #18 and #16 Front-Right Gazebo
  { id: 'crate-3', position: [10, 0.75, 22], size: 1.5 },     // Between #18 cover wall and #17 Back-Right Platform
  { id: 'crate-4', position: [-12, 0.75, -12], size: 1.5 },   // Between #18 and #6 Lakeside Pavilion
  { id: 'crate-5', position: [26, 0.75, 4], size: 1.5 },      // East lane between #13, #14, and #11
];

/**
 * Protected zones for player spawns and health-pack pickups.
 * Small filler trees skip these zones, and dev console warns if any solid block overlaps them.
 */
const KEEP_CLEAR: {
  name: string;
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
}[] = [
  // Player spawn points
  { name: 'spawn [0,2,0]', x: 0, z: 0, r: 2.5, y0: 0.05, y1: 3.5 },        // #18 Central Spawn Plaza (main spawn)
  { name: 'spawn [18,2,18]', x: 18, z: 18, r: 2.5, y0: 0.05, y1: 3.5 },    // Near #14 Mid-Right Terrace (SW corner)
  { name: 'spawn [-18,2,18]', x: -18, z: 18, r: 2.5, y0: 0.05, y1: 3.5 },  // Just north of #5 WSW Building
  { name: 'spawn [18,2,-18]', x: 18, z: -18, r: 2.5, y0: 0.05, y1: 3.5 },  // North-east of #13 / right of #16
  { name: 'spawn [-18,2,-18]', x: -18, z: -18, r: 2.5, y0: 0.05, y1: 3.5 },// South-west of #6 Lakeside Pavilion
  // Health-pack pickup spots
  { name: 'hp-plaza-north', x: 0, z: -9, r: 1.2, y0: 0.05, y1: 3 },        // #18 north side facing #1 Main Temple
  { name: 'hp-east-ledge', x: 17, z: -2, r: 1.2, y0: 1.55, y1: 3.5 },      // Just south of #13 Front-Right Terrace
  { name: 'hp-west-shrine', x: -34, z: -12, r: 1.2, y0: 0.05, y1: 3 },     // Just south of #4 West Hall doorway
  { name: 'hp-south-plaza', x: 0, z: 18, r: 1.2, y0: 0.05, y1: 3 },        // #18 south side between back cover walls
];

/** Builds the entire static map layout once at module load, grouped into 4 InstancedMesh buckets. */
function buildArena() {
  const rand = mulberry32(2026);
  const pick = (arr: string[]) => arr[Math.floor(rand() * arr.length)];
  const fixedColor = (hex: string | string[]) =>
    new Color(Array.isArray(hex) ? pick(hex) : hex);

  const solids: Block[] = [];  // All collidable geometry (structures, stairs, trees, river, crates)
  const glow: Block[] = [];    // Bright unlit brazier flames (visual only)
  const trunks: Block[] = [];  // Distant skyline palm trunks outside the cliffs (visual only)
  const foliage: Block[] = []; // Distant skyline palm tops outside the cliffs (visual only)

  /** Places a solid collidable box using its bottom edge (`baseY`) instead of center Y. */
  const solid = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    baseY = 0,
    hex?: string | string[],
    yaw = 0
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
      yaw,
    });
  };

  /** Rejects optional small-tree spots that fall outside the walls or overlap spawns, crates, or buildings. */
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

  /** Helper: small decorative tree (trunk + 3 stacked leaf layers), skipped if blocked. */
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

  /** Helper: builds a solid filled staircase rising in direction `dir` from (`startX`, `startZ`). */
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

  /** Helper: places stairs so the top step ends flush against (`landingX`, `landingZ`) at `targetTopY`. */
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

  /** Helper: ultra-steep narrow-tread stairs (0.22 deep) used like ladders up tall towers. */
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

  /** Helper: light overhanging stone cornice rim along the top of ledges 3.0 units or taller. */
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

  /** Helper: stone pedestal topped with an orange glowing torch cube. */
  const brazier = (x: number, z: number, baseY = 0) => {
    solid(x, z, 1.15, 1.15, 1.2, baseY);
    solid(x, z, 1.4, 1.4, 0.24, baseY + 1.2, PALETTE.trim);
    glow.push({
      p: [x, baseY + 1.68, z],
      s: [0.55, 0.5, 0.55],
      c: fixedColor(PALETTE.torch),
    });
  };

  /** Helper: large walkable jungle tree (wide trunk + 3-tier flat canopy + optional stair climb). */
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

  /** Helper: small stone deck with 4 wooden corner posts, optional flat roof, and optional stairs. */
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

  /** Helper: open wooden hut raised on corner stilts with a flat mossy roof and stairs. */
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
      connectStairs(lx + 1, lz - 7.5, stairDir, 3.0, 0.6, 0, deckTop);
    }
  };

  /** Helper: splits a wall around a doorway gap (`doorOffset`) into left/right segments. */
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

  /** Helper: enterable hollow room with doorway openings on chosen walls (N/S/E/W) and a roof deck. */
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

  /** Helper: open colonnade floor supported by a grid of pillars with a flat walkable roof slab. */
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
    const colsZ = d >= 12 ? [-oz, 0, oz] : [-oz, oz];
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

  /** Helper: static (non-movable) decorative wooden crate box. */
  const crate = (x: number, z: number, size: number, baseY = 0) =>
    solid(x, z, size, size, size, baseY, PALETTE.crate);

  /* ========================================================================== */
  /*  ARENA BOUNDARY — Outer cliff walls (unnumbered border around entire map)  */
  /* ========================================================================== */
  solid(0, -54, 116, 4, WALL_H, 0, PALETTE.rock);  // North cliff wall (behind #1 Main Temple)
  solid(0, 54, 116, 4, WALL_H, 0, PALETTE.rock);   // South cliff wall (behind #9, #10, #12, #8)
  solid(-54, 0, 4, 104, WALL_H, 0, PALETTE.rock);  // West cliff wall (left of #3 Winding River)
  solid(54, 0, 4, 104, WALL_H, 0, PALETTE.rock);   // East cliff wall (right of #7, #11, #8)

  // Inner cliff rock ridges (visual depth around corners)
  solid(-38, -50.5, 16, 3, 18, 0, PALETTE.rock);   // NW cliff behind #2 Waterfall
  solid(28, -50.5, 18, 3, 20, 0, PALETTE.rock);    // NE cliff between #1 Main Temple and #7 Spire Tower
  solid(50.5, -40, 3, 16, 19, 0, PALETTE.rock);    // East cliff ridge north of #7 Spire Tower
  solid(50.5, 12, 3, 16, 15, 0, PALETTE.rock);     // East cliff ridge behind #11 Mid-Right Stilt House

  /* ========================================================================== */
  /*  #1 — MAIN 3-FLOOR TEMPLE (Top Center / Straight ahead on spawn)           */
  /*       Footprint: x -22..22, z -50..-28 | Height steps up to y = 18.0       */
  /* ========================================================================== */
  // #1 Floor 1 base deck (y = 0 -> 4.5)
  solid(0, -39, 44, 22, 4.5, 0);
  trimBand(0, -39, 44, 22, 4.5);
  connectStairs(0, -28.0, [0, -1], 10, 0.75, 0, 4.5);   // #1 main front center stairs facing #18
  connectStairs(22.0, -39, [-1, 0], 4.5, 0.7, 0, 4.5);  // #1 east-side stairs facing #7
  connectStairs(-22.0, -39, [1, 0], 4.5, 0.7, 0, 4.5);  // #1 west-side stairs facing #2 / #3

  // #1 Floor 2 deck (y = 4.5 -> 9.0)
  solid(0, -43, 32, 14, 4.5, 4.5);
  trimBand(0, -43, 32, 14, 9.0);
  connectStairs(0, -36.0, [0, -1], 8, 0.7, 4.5, 9.0);   // #1 second-floor center stairs facing spawn

  // #1 Floor 3 deck (y = 9.0 -> 13.5) and top sanctuary cap (y = 13.5 -> 18.0)
  solid(0, -46.5, 20, 7, 4.5, 9.0);
  trimBand(0, -46.5, 20, 7, 13.5);
  solid(0, -48.2, 10, 3.6, 4.5, 13.5);                  // #1 top crown block (no stairs above 13.5)
  trimBand(0, -48.2, 10, 3.6, 18.0);
  connectStairs(0, -43.0, [0, -1], 5.5, 0.65, 9.0, 13.5); // #1 third-floor center stairs

  // #1 front colonnade pillars & twin fire braziers on Floor 1 (y = 4.5)
  for (const px of [-18, -9, 9, 18]) {
    solid(px, -29.5, 2.2, 2.2, 4.5, 4.5);
  }
  brazier(-5.5, -29.5, 4.5); // #1 left torch above front stairs
  brazier(5.5, -29.5, 4.5);  // #1 right torch above front stairs

  /* ========================================================================== */
  /*  #2 — WATERFALL & BASIN (Top-Left / NW Corner)                             */
  /*       Translucent falling water plane is rendered in JSX at [-38,4.75,-45.55] */
  /* ========================================================================== */
  solid(-38, -49.2, 11, 3.6, 8.5, 0, PALETTE.rock);  // #2 back rock wall behind waterfall
  solid(-38, -46.8, 9.5, 2.4, 5.5, 0, PALETTE.rock); // #2 inner spillway ledge
  solid(-43.2, -47.5, 2.2, 5.0, 9.5, 0, PALETTE.rock); // #2 left rock side wall
  solid(-32.8, -47.5, 2.2, 5.0, 9.5, 0, PALETTE.rock); // #2 right rock side wall

  /* ========================================================================== */
  /*  #3 — WINDING RIVER (Flows down entire Left / West edge from #2 to #12)    */
  /* ========================================================================== */
  const riverPath: [number, number][] = [
    [-38, -42.5],  // #2 basin south of waterfall curtain (start of #3)
    [-41.5, -35],  // #3 curves west past NW tree
    [-44.5, -27],  // #3 follows west cliff wall
    [-46, -18],    // #3 approaches north edge of #4 West Hall
    [-45.5, -9],   // #3 passes along west side of #4 West Hall
    [-46, 0],      // #3 west midpoint directly left of #18
    [-45, 9],      // #3 passes west edge of #15 Far-Left Terrace
    [-42.5, 18],   // #3 curves back inward south of #15
    [-39, 27],     // #3 flows between #5 WSW Building and #12
    [-34, 35],     // #3 bends east toward bottom-left corner
    [-28, 42],     // #3 river mouth near #12 Far Back-Left Stilt House
  ];
  for (let i = 0; i < riverPath.length - 1; i++) {
    const [x0, z0] = riverPath[i];
    const [x1, z1] = riverPath[i + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const length = Math.hypot(dx, dz) + 0.02;
    const yaw = Math.atan2(dx, dz);
    const t = i / (riverPath.length - 2);
    const width = 5.0 + Math.sin(t * Math.PI) * 1.2;
    solid(
      (x0 + x1) / 2,
      (z0 + z1) / 2,
      width,
      length,
      LAKE_TOP_Y,
      0,
      PALETTE.water,
      yaw
    );
  }

  // Scattered low rocks originally framing an older lake layout (now sitting inland near #3 / #4 / #6)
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

  /* ========================================================================== */
  /*  #4 — WEST HALL (2-Story) (Mid-Left directly west of #18)                  */
  /*       Footprint: [-36, -4], 18x14 hollow room + 14x10 pillared top floor   */
  /* ========================================================================== */
  const westHallUpperY = hollowFloorRoom(
    -36,
    -4,
    18,
    14,
    4.0,
    0,
    { E: 0, S: 0 }, // Doorways face east (#18) and south (#15)
    1.1,
    0.7,
    3.4
  );
  connectStairs(-27.0, -4, [-1, 0], 3.8, 0.65, 0, westHallUpperY); // #4 east stairs up to Floor 2 (y = 4.7)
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
  ladderStairs(-30.0, -4, [-1, 0], 2.5, westHallUpperY, westHallTopY); // #4 steep stairs up to roof (y = 9.35)
  brazier(-36, -4, westHallTopY);                                      // #4 rooftop torch

  /* ========================================================================== */
  /*  #5 — WSW 2-STORY BUILDING (Back-Left between #15, #12, and #9)            */
  /*       Footprint: [-24, 24], 14x14 hollow room + 10x10 pillared upper level */
  /* ========================================================================== */
  const wswDeckY = hollowFloorRoom(
    -24,
    24,
    14,
    14,
    3.5,
    0,
    { N: 0, E: 0 }, // Doorways face north (#18) and east (#9)
    1.0,
    0.65,
    3.2
  );
  connectStairs(-17.0, 24, [-1, 0], 3.5, 0.65, 0, wswDeckY); // #5 east stairs up to Floor 2 (y = 4.15)
  pillarFloor(-24, 24, 10, 10, 3.5, wswDeckY, 0.8, 0.6);     // #5 open pillared second story (roof y = 8.25)

  /* ========================================================================== */
  /*  #6 — LAKESIDE PAVILION (Front-Left wood structure between #1 and #18)     */
  /*       Footprint: [-12, -24], 9x9 open wooden pillar deck                   */
  /* ========================================================================== */
  pillarFloor(-12, -24, 9, 9, 3.5, 0, 0.75, 0.6, PALETTE.wood);
  connectStairs(-9.5, -19.5, [0, -1], 2.8, 0.45, 0, 3.5); // #6 east-edge stairs (note: dir [1,0] climbs east)

  /* ========================================================================== */
  /*  #9, #10, #11, #12 — WOODEN JUNGLE STILT HOUSES                            */
  /* ========================================================================== */
  jungleHouse(-12, 34, 7.5, 7.5, 2.5, [0, 1]); // #9  Back-Left Stilt House (south-left, stairs face north)
  jungleHouse(12, 34, 7.5, 7.5, 2.5, [0, 1]);  // #10 Back-Right Stilt House (south-right, stairs face north)
  jungleHouse(38, 6, 7.0, 7.5, 2.5, [0, 1]);   // #11 Mid-Right Stilt House (east edge, stairs face west)
  jungleHouse(-42, 36, 6.5, 7.5, 2.0, [0, 1]);  // #12 Far Back-Left Stilt House (SW corner near #3 end)

  /* ========================================================================== */
  /*  #7 — SPIRE TOWER (4 FLOORS) (Top-Right / NE Corner at [38, -24])          */
  /*       Height climbs in 4 tiers from y = 0 to y = 18.0                      */
  /*       Spiral wrap-around stairs: flush on each ledge, zero overhang/clip   */
  /* ========================================================================== */
  // #7 Floor 1 (x: 30..46, z: -32..-16, y: 0 -> 4.5)
  solid(38, -24, 16.0, 16.0, 4.5, 0);
  trimBand(38, -24, 16.0, 16.0, 4.5);
  connectStairs(30.0, -24, [1, 0], 3.8, 0.65, 0, 4.5);       // West stairs up to Floor 1 (x: 24.15 -> 30.0)

  // #7 Floor 2 (x: 31.8..44.2, z: -30.2..-17.8, y: 4.5 -> 9.0) — 1.8-wide ledge all around
  solid(38, -24, 12.4, 12.4, 4.5, 4.5);
  trimBand(38, -24, 12.4, 12.4, 9.0);
  connectStairs(41.8, -16.9, [1, 0], 1.8, 0.65, 4.5, 9.0);   // South ledge stairs climbing East (x: 35.95 -> 41.8)
  solid(43.0, -16.9, 2.4, 1.8, 4.5, 4.5);                    // SE top landing (x: 41.8..44.2, z: -17.8..-16.0)

  // #7 Floor 3 (x: 33.6..42.4, z: -28.4..-19.6, y: 9.0 -> 13.5) — 1.8-wide ledge all around
  solid(38, -24, 8.8, 8.8, 4.5, 9.0);
  trimBand(38, -24, 8.8, 8.8, 13.5);
  connectStairs(43.3, -26.0, [0, -1], 1.8, 0.55, 9.0, 13.5); // East ledge stairs climbing North (z: -21.05 -> -26.0)
  solid(43.3, -27.2, 1.8, 2.4, 4.5, 9.0);                    // NE top landing (x: 42.4..44.2, z: -28.4..-26.0)

  // #7 Floor 4 top deck (x: 35.4..40.6, z: -26.6..-21.4, y: 13.5 -> 18.0) — 1.8-wide ledge all around
  solid(38, -24, 5.2, 5.2, 4.5, 13.5);
  trimBand(38, -24, 5.2, 5.2, 18.0);
  connectStairs(37.0, -27.5, [-1, 0], 1.8, 0.38, 13.5, 18.0);// North ledge stairs climbing West (x: 40.42 -> 37.0)
  solid(36.0, -27.5, 2.0, 1.8, 4.5, 13.5);                   // Top landing (x: 35.0..37.0, z: -28.4..-26.6)
  brazier(38.0, -24.0, 18.0);                                // #7 rooftop torch

/* ========================================================================== */
  /*  #8 — SE TOWER (4 FLOORS) (Bottom-Right / SE Corner at [36, 34])           */
  /*       Height climbs in 4 tiers from y = 0 to y = 17.0                      */
  /*       Spiral wrap-around stairs: flush on each ledge, zero overhang/clip   */
  /* ========================================================================== */
  // #8 Floor 1 (x: 28.4..43.6, z: 26.4..41.6, y: 0 -> 4.5)
  solid(36, 34, 15.2, 15.2, 4.5, 0);
  trimBand(36, 34, 15.2, 15.2, 4.5);
  connectStairs(28.4, 34, [1, 0], 3.5, 0.65, 0, 4.5);        // West stairs up to Floor 1 (x: 22.55 -> 28.4)

  // #8 Floor 2 (x: 30.2..41.8, z: 28.2..39.8, y: 4.5 -> 9.0) — 1.8-wide ledge all around
  solid(36, 34, 11.6, 11.6, 4.5, 4.5);
  trimBand(36, 34, 11.6, 11.6, 9.0);
  connectStairs(39.4, 40.7, [1, 0], 1.8, 0.65, 4.5, 9.0);    // South ledge stairs climbing East (x: 33.55 -> 39.4)
  solid(40.6, 40.7, 2.4, 1.8, 4.5, 4.5);                     // SE top landing (x: 39.4..41.8, z: 39.8..41.6)

  // #8 Floor 3 (x: 32.0..40.0, z: 30.0..38.0, y: 9.0 -> 13.5) — 1.8-wide ledge all around
  solid(36, 34, 8.0, 8.0, 4.5, 9.0);
  trimBand(36, 34, 8.0, 8.0, 13.5);
  connectStairs(40.9, 32.4, [0, -1], 1.8, 0.55, 9.0, 13.5);  // East ledge stairs climbing North (z: 37.35 -> 32.4)
  solid(40.9, 31.2, 1.8, 2.4, 4.5, 9.0);                     // NE top landing (x: 40.0..41.8, z: 30.0..32.4)

  // #8 Floor 4 top deck (x: 33.8..38.2, z: 31.8..36.2, y: 13.5 -> 17.0) — 1.8-wide ledge all around
  solid(36, 34, 4.4, 4.4, 3.5, 13.5);
  trimBand(36, 34, 4.4, 4.4, 17.0);
  connectStairs(35.4, 30.9, [-1, 0], 1.8, 0.4, 13.5, 17.0);  // North ledge stairs climbing West (x: 38.2 -> 35.4)
  solid(34.4, 30.9, 2.0, 1.8, 3.5, 13.5);                    // Top landing (x: 33.4..35.4, z: 30.0..31.8)
  brazier(36.0, 34.0, 17.0);                                 // #8 rooftop torch

  /* ========================================================================== */
  /*  #13, #14, #15 — ELEVATION TERRACES                                        */
  /* ========================================================================== */
  // #13 — Front-Right Terrace (y = 0 -> 2.0, hosts a canopy tree on top)
  solid(16, -12, 14, 12, 2.0, 0);
  connectStairs(9.0, -12, [1, 0], 3.5, 0.65, 0, 2.0);    // #13 west stairs facing #18

  // #14 — Mid-Right Terrace (2-tier block: y = 0 -> 3.5 -> 6.0, hosts a canopy tree)
  solid(24, 14, 16, 14, 3.5, 0);                         // #14 lower deck (y = 0 -> 3.5)
  connectStairs(16.0, 14, [1, 0], 3.8, 0.65, 0, 3.5);    // #14 west stairs facing #18
  solid(26, 14, 9, 8, 2.5, 3.5);                         // #14 upper raised block (y = 3.5 -> 6.0)
  ladderStairs(22.2, 14, [1, 0], 2.6, 3.5, 6.0);         // #14 steep stairs up to y = 6.0

  // #15 — Far-Left Terrace (y = 0 -> 3.0, south of #4 West Hall, hosts a canopy tree)
  solid(-38, 14, 12, 12, 3.0, 0);
  connectStairs(-32.0, 14, [-1, 0], 3.4, 0.65, 0, 3.0);  // #15 east stairs facing center

  /* ========================================================================== */
  /*  #16 — FRONT-RIGHT GAZEBO & #17 — BACK-RIGHT PLATFORM                      */
  /* ========================================================================== */
  miniStructure(10, -24, 6.5, 6.5, 2.5, true, [0, 1]);   // #16 Front-Right Gazebo (deck y = 2.5, solid roof cap)
  miniStructure(8, 28, 6.0, 6.0, 1.5, false, [0, -1]);   // #17 Back-Right Platform (deck y = 1.5, open / no roof)

  /* ========================================================================== */
  /*  UNNUMBERED: LARGE WALKABLE CANOPY TREES (mapped across #1–#18 zones)      */
  /* ========================================================================== */
  canopyTree(-45, -35, 5.0, 0);   // West bank of #3 near #2 Waterfall
  canopyTree(-25, -44, 5.5, 0);   // Gap between #2 Waterfall cliff and #1 Main Temple
  canopyTree(-16, -15, 4.8, 0);   // Courtyard triangle between #4, #6, and #18
  canopyTree(-37, 10, 4.5, 3.0);  // Sitting ON TOP of #15 Far-Left Terrace (y = 3.0)
  canopyTree(16, -12, 4.5, 2.0);  // Sitting ON TOP of #13 Front-Right Terrace (y = 2.0)
  canopyTree(24, 14, 4.5, 3.5);   // Sitting ON TOP of #14 Mid-Right Terrace (y = 3.5)
  canopyTree(-24, 42, 5.0, 0);    // South edge behind #5 and #9
  canopyTree(24, 42, 5.0, 0);     // South edge behind #10 and #8
  canopyTree(34, 22, 5.5, 0, {    // Climbable treehouse between #14 and #8 (only tree with stairs)
    landingX: 35.4,
    landingZ: 22,
    dir: [1, 0],
    width: 3.4,
    stepD: 0.65,
  });

  /* ========================================================================== */
  /*  UNNUMBERED: SMALL FILLER TREES (auto-skipped if blocked by spawns/builds) */
  /* ========================================================================== */
  const smallTreeSpots: [number, number, number, number][] = [
    [-44, -23, 3.1, 0],  // Near #3 Winding River bend north of #4
    [-12, -33, 3.3, 0],  // Inside/beside #1 Main Temple west wing (skipped if overlapping)
    [-10, 8, 3.0, 0],    // SW edge of #18 Central Spawn Plaza
    [11, 8, 3.2, 0],     // SE edge of #18 Central Spawn Plaza
    [25, -34, 3.4, 0],   // Between #1 Main Temple and #7 Spire Tower
    [43, -4, 3.1, 0],    // East wall between #7 Spire Tower and #11 Mid-Right Stilt House
    [43, 14, 3.0, 0],    // East wall south of #11 Mid-Right Stilt House
    [22, 30, 3.2, 0],    // Between #10 Back-Right Stilt House and #8 SE Tower
    [0, 38, 3.3, 0],     // Between #9 Back-Left and #10 Back-Right Stilt Houses
    [-22, 38, 3.1, 0],   // South behind #5 WSW 2-Story Building
    [-44, 24, 3.2, 0],   // Near #3 Winding River between #15 and #12
    [28, -2, 3.0, 0],    // Open east lane between #13, #7, and #11
  ];
  smallTreeSpots.forEach(([tx, tz, th, by]) => {
    smallTree(tx, tz, th, by, 2.1);
  });

  /* ========================================================================== */
  /*  #18 — CENTRAL SPAWN PLAZA COVER WALLS & STATIC WOODEN CRATES              */
  /* ========================================================================== */
  // Low stone barriers framing #18 Central Spawn Plaza (around [0, 0])
  solid(0, -17, 5, 5, 1.8);    // #18 north cover block (straight ahead toward #1)
  solid(-11, 1, 7, 1.4, 1.8);  // #18 west low flank wall (toward #4)
  solid(11, -1, 7, 1.4, 1.8);  // #18 east low flank wall (toward #13)
  solid(-8, 19, 6, 1.4, 1.6);  // #18 south-west cover wall (toward #9)
  solid(8, 19, 6, 1.4, 1.6);   // #18 south-east cover wall (toward #17 / #10)

  // Static (immovable) wooden crates
  crate(-7, 6, 1.5);    // #18 south-west corner near spawn
  crate(7, 8, 1.5);     // #18 south-east corner near spawn
  crate(14, -12, 1.5);  // Note: sits inside #13 Front-Right Terrace footprint (y 0..1.5 vs 0..2.0)
  crate(22, 24, 1.5);   // Open lane between #14 Mid-Right Terrace and #8 SE Tower
  crate(-28, 22, 1.5);  // Inside ground-floor room of #5 WSW 2-Story Building

  /* ========================================================================== */
  /*  UNNUMBERED: OUTER SKYLINE PALM TREES (outside ±54 cliff walls)            */
  /* ========================================================================== */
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

// Generated once on module load so React re-renders never rebuild the map
const ARENA = buildArena();

// Startup sanity check: logs a warning if any solid block intrudes into a spawn or health-pack spot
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

/** Draws all blocks of one type in a single InstancedMesh GPU call, applying position, scale, yaw, and color. */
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
      q.setFromEuler(e.set(0, it.yaw ?? 0, 0));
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

/** Dynamic physics crate that players can knock around and sync across clients. */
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

/**
 * Renders the whole arena:
 *  - 4 instanced visual meshes (structures #1–#18, flames, palm trunks, palm leaves)
 *  - 1 fixed physics body holding every solid CuboidCollider
 *  - #2 Waterfall curtain plane in the NW corner
 *  - Network-synced movable crates
 */
export function MazeArena({ registerSyncedBody }: MazeArenaProps) {
  // Shared unit shapes scaled up/down per block via matrix transforms
  const geo = useMemo(
    () => ({
      box: new BoxGeometry(1, 1, 1),
      trunk: new CylinderGeometry(0.22, 0.38, 1, 6),
      leaf: new SphereGeometry(1, 6, 4),
    }),
    []
  );

  // Shared materials reused across all instances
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

  // Clean up GPU geometries and materials when leaving the arena
  useEffect(() => {
    return () => {
      Object.values(geo).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [geo, mats]);

  return (
    <group>
      {/* Solid map geometry (#1–#18 structures, river, trees, and #18 cover walls) */}
      <Instanced
        items={ARENA.solids}
        geometry={geo.box}
        material={mats.stone}
        castShadow
      />
      {/* Glowing orange flames on top of braziers (#1 Main Temple, #4 West Hall, #7 Spire, #8 SE Tower) */}
      <Instanced
        items={ARENA.glow}
        geometry={geo.box}
        material={mats.glow}
        receiveShadow={false}
      />
      {/* Outer skyline palm trunks beyond the ±54 cliff walls */}
      <Instanced
        items={ARENA.trunks}
        geometry={geo.trunk}
        material={mats.trunk}
        receiveShadow={false}
      />
      {/* Outer skyline palm leaf canopies beyond the ±54 cliff walls */}
      <Instanced
        items={ARENA.foliage}
        geometry={geo.leaf}
        material={mats.foliage}
        receiveShadow={false}
      />

      {/* Combined static physics colliders matching every block in ARENA.solids */}
      <RigidBody type="fixed" colliders={false} name="fixed-wall">
        {ARENA.solids.map((b, i) => (
          <CuboidCollider
            key={i}
            args={[b.s[0] / 2, b.s[1] / 2, b.s[2] / 2]}
            position={b.p}
            rotation={[0, b.yaw ?? 0, 0]}
            friction={0}
          />
        ))}
      </RigidBody>

      {/* #2 — Waterfall translucent curtain in the NW rock alcove (walk-through, no collider) */}
      <mesh position={[-38, 4.75, -45.55]} material={mats.fall}>
        <planeGeometry args={[6.5, 8.2]} />
      </mesh>

      {/* Dynamic wooden crates synced between players (see MOVABLE_CRATES positions above) */}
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
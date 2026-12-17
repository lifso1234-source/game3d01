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
/*  Ancient jungle city arena (v3)                                            */
/*                                                                            */
/*  Top view, -Z is "north". Everything you can see is also solid, except     */
/*  the water, the waterfall and the palms outside the cliffs (all out of     */
/*  reach).                                                                   */
/*                                                                            */
/*   NW terraces | R1 hut | STEPPED TEMPLE + guardians | R2 yard | ZIGGURAT   */
/*   N platform + bridge + pool | pedestal, obelisks | WATCH TOWER             */
/*   shrine (2 tiers) | houses | plaza, step block, tunnels | houses, tunnels  */
/*   west aqueduct | R4 yard | serpent wall | south hut + portico | mound      */
/*   cliff ledge | SW ruin | BALL COURT | SE bunker | AMPHITHEATER | E aqueduct */
/*                                                                            */
/*  Performance: all stone = ONE InstancedMesh, all colliders = ONE fixed     */
/*  RigidBody. Only the 6 movable crates are separate bodies.                 */
/* -------------------------------------------------------------------------- */

interface MazeArenaProps {
  registerSyncedBody: (id: string, body: RapierRigidBody | null) => void;
}

type Vec3 = [number, number, number];

interface Block {
  p: Vec3; // center
  s: Vec3; // size
  c: Color;
}

const WALL_H = 12;
const STEP_H = 0.5; // height of one stair step

const PALETTE = {
  stone: ['#8f8b75', '#9b957a', '#857f6b', '#a39c80'],
  rock: ['#6e6a5c', '#7a7565', '#656150'],
  wood: ['#8a5a2b', '#7c4d2b', '#6f4524'],
  crate: ['#a87038', '#b07b40', '#9a6630'],
  moss: ['#5d7d34', '#6b8a3a', '#53722e'],
  leaf: ['#2f6b32', '#3c8238', '#2a5e30'],
  trim: '#b6ae90',
  banner: '#b3322c',
  doorDark: '#2a1c12',
  doorGlow: '#e8902c',
  torch: '#ffae42',
  trunk: '#7a5a36',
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

// Dynamic, network-synced crates (ids must stay identical on every client).
const MOVABLE_CRATES: { id: string; position: Vec3; size: number }[] = [
  { id: 'crate-0', position: [-6, 0.75, 12], size: 1.5 },
  { id: 'crate-1', position: [-4.2, 0.75, 12.6], size: 1.5 },
  { id: 'crate-2', position: [6, 0.75, -12], size: 1.5 },
  { id: 'crate-3', position: [10, 0.75, 22], size: 1.5 },
  { id: 'crate-4', position: [-12, 0.75, -12], size: 1.5 },
  { id: 'crate-5', position: [26, 0.75, 4], size: 1.5 },
];

/**
 * Places that must stay free of solid geometry (keep in sync with your spawn /
 * pickup lists). Checked once at load; a console warning names any block that
 * is in the way.
 */
const KEEP_CLEAR: {
  name: string;
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
}[] = [
  // player spawns
  { name: 'spawn [0,2,0]', x: 0, z: 0, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [18,2,18]', x: 18, z: 18, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [-18,2,18]', x: -18, z: 18, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [18,2,-18]', x: 18, z: -18, r: 2.5, y0: 0.05, y1: 3.5 },
  { name: 'spawn [-18,2,-18]', x: -18, z: -18, r: 2.5, y0: 0.05, y1: 3.5 },
  // health pickups
  { name: 'hp-plaza-north', x: 0, z: -9, r: 1.2, y0: 0.05, y1: 3 },
  { name: 'hp-east-ledge', x: 17, z: -2, r: 1.2, y0: 1.55, y1: 3.5 },
  { name: 'hp-west-shrine', x: -34, z: -12, r: 1.2, y0: 0.05, y1: 3 },
  { name: 'hp-south-plaza', x: 0, z: 18, r: 1.2, y0: 0.05, y1: 3 },
];

function buildArena() {
  const rand = mulberry32(1337);
  const pick = (arr: string[]) => arr[Math.floor(rand() * arr.length)];
  const tint = (hex: string | string[], spread = 0.05) =>
    new Color(Array.isArray(hex) ? pick(hex) : hex).offsetHSL(
      0,
      0,
      (rand() - 0.5) * spread * 2
    );
  // Mossy stone = some blocks are simply tinted green (no extra meshes).
  const stoneColor = () => {
    const c = tint(PALETTE.stone);
    return rand() < 0.2 ? c.lerp(new Color(pick(PALETTE.moss)), 0.4) : c;
  };

  const solids: Block[] = []; // visual + collider
  const decor: Block[] = []; // visual only, flush against solid faces
  const glow: Block[] = []; // visual only, unlit (door glow / torches)
  const trunks: Block[] = [];
  const foliage: Block[] = [];

  /** Solid box: x,z = center on the ground plane, baseY = bottom. */
  const solid = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    baseY = 0,
    hex?: string
  ) => {
    solids.push({
      p: [x, baseY + h / 2, z],
      s: [w, h, d],
      c: hex ? tint(hex) : stoneColor(),
    });
  };

  /** Stairs. x,z = LOW end, dir = ascending direction. */
  const stairs = (
    x: number,
    z: number,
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
        x + dir[0] * along,
        z + dir[1] * along,
        alongX ? stepD : width,
        alongX ? width : stepD,
        (i + 1) * STEP_H,
        baseY
      );
    }
  };

  /** Lighter lip on top of TALL blocks only (out of head height). */
  const trim = (x: number, z: number, w: number, d: number, topY: number) => {
    if (topY < 3.2) return;
    decor.push({
      p: [x, topY - 0.06, z],
      s: [w + 0.3, 0.16, d + 0.3],
      c: tint(PALETTE.trim, 0.03),
    });
  };

  /** Dark doorway painted flat on a wall. dir = +1 faces +Z, -1 faces -Z. */
  const door = (x: number, zFace: number, dir: 1 | -1, w = 3.2, h = 1.9) => {
    decor.push({
      p: [x, h / 2, zFace + dir * 0.02],
      s: [w, h, 0.04],
      c: new Color(PALETTE.doorDark),
    });
    decor.push({
      p: [x, h + 0.15, zFace + dir * 0.05],
      s: [w + 0.6, 0.3, 0.1],
      c: tint(PALETTE.trim, 0.03),
    });
    glow.push({
      p: [x, 0.8, zFace + dir * 0.045],
      s: [w * 0.5, 1.1, 0.03],
      c: new Color(PALETTE.doorGlow),
    });
    for (const sx of [-1, 1]) {
      glow.push({
        p: [x + sx * (w / 2 + 0.5), 1.5, zFace + dir * 0.05],
        s: [0.2, 0.3, 0.1],
        c: new Color(PALETTE.torch),
      });
    }
  };

  const banner = (
    x: number,
    y: number,
    z: number,
    dir: 1 | -1,
    w: number,
    h: number
  ) => {
    decor.push({
      p: [x, y, z + dir * 0.03],
      s: [w, h, 0.06],
      c: new Color(PALETTE.banner),
    });
  };

  const crate = (x: number, z: number, size: number, baseY = 0) =>
    solid(x, z, size, size, size, baseY, pick(PALETTE.crate));

  /** Splits a wall of length `len` around an optional doorway gap. */
  const split = (
    c: number,
    len: number,
    gap: number | undefined,
    gw: number
  ): [number, number][] => {
    if (gap === undefined) return [[c, len]];
    const a = c - len / 2;
    const b = c + len / 2;
    const g0 = c + gap - gw / 2;
    const g1 = c + gap + gw / 2;
    const out: [number, number][] = [];
    if (g0 - a > 0.05) out.push([(a + g0) / 2, g0 - a]);
    if (b - g1 > 0.05) out.push([(g1 + b) / 2, b - g1]);
    return out;
  };

  /**
   * Ruined room / courtyard. gaps = doorway offsets from the wall centre.
   * roof = walkable stone slab on top (add stairs to reach it).
   */
  const room = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    gaps: { N?: number; S?: number; E?: number; W?: number } = {},
    roof = false,
    t = 1
  ) => {
    const gw = 3.4;
    for (const [mx, len] of split(cx, w, gaps.N, gw))
      solid(mx, cz - d / 2 + t / 2, len, t, h);
    for (const [mx, len] of split(cx, w, gaps.S, gw))
      solid(mx, cz + d / 2 - t / 2, len, t, h);
    const inner = d - 2 * t;
    for (const [mz, len] of split(cz, inner, gaps.W, gw))
      solid(cx - w / 2 + t / 2, mz, t, len, h);
    for (const [mz, len] of split(cz, inner, gaps.E, gw))
      solid(cx + w / 2 - t / 2, mz, t, len, h);
    if (roof) solid(cx, cz, w, d, 0.6, h);
  };

  /** Covered passage: two walls + a walkable roof slab. */
  const tunnel = (
    cx: number,
    cz: number,
    len: number,
    innerW: number,
    h: number,
    axis: 'x' | 'z',
    t = 1.2
  ) => {
    const off = innerW / 2 + t / 2;
    if (axis === 'x') {
      solid(cx, cz - off, len, t, h);
      solid(cx, cz + off, len, t, h);
      solid(cx, cz, len, innerW + 2 * t, 0.8, h);
    } else {
      solid(cx - off, cz, t, len, h);
      solid(cx + off, cz, t, len, h);
      solid(cx, cz, innerW + 2 * t, len, 0.8, h);
    }
  };

  /* ------------------------------ perimeter ------------------------------ */
  const rock = () => pick(PALETTE.rock);
  solid(0, -54, 116, 4, WALL_H, 0, rock()); // north
  solid(0, 54, 116, 4, WALL_H, 0, rock()); // south
  solid(-54, 0, 4, 104, WALL_H, 0, rock()); // west
  solid(54, 0, 4, 104, WALL_H, 0, rock()); // east

  /* ---------------------------- central temple --------------------------- */
  solid(0, -41, 36, 22, 2.5); // tier 1  (z -52 .. -30)
  solid(0, -45.5, 26, 13, 5); // tier 2  (z -52 .. -39)
  solid(0, -49, 14, 6, 7.5); // tier 3  (z -52 .. -46)
  solid(0, -50.5, 8, 3, 2, 7.5); // crown
  trim(0, -45.5, 26, 13, 5);
  trim(0, -49, 14, 6, 7.5);

  stairs(0, -24, [0, -1], 9, 5, 1.2, 0); // plaza  -> tier 1
  stairs(0, -33, [0, -1], 7, 5, 1.2, 2.5); // tier 1 -> tier 2
  stairs(0, -40, [0, -1], 5, 5, 1.2, 5); // tier 2 -> tier 3
  stairs(22.5, -36, [-1, 0], 4, 5, 0.9, 0); // east side stairs -> tier 1
  stairs(-22.5, -36, [1, 0], 4, 5, 0.9, 0); // west side stairs -> tier 1

  solid(-16, -31.4, 2.4, 2.4, 3, 2.5); // front pillars on tier 1
  solid(16, -31.4, 2.4, 2.4, 3, 2.5);
  door(-12, -30, 1);
  door(12, -30, 1);
  banner(-8.5, 3.7, -39, 1, 1.6, 2.2);
  banner(8.5, 3.7, -39, 1, 1.6, 2.2);

  // Plaza pedestal
  solid(0, -17, 5, 5, 1.6);
  solid(0, -17, 3, 3, 0.8, 1.6);

  /* ------------------- west: shrine, bridge, pool, platform --------------- */
  solid(-45, -12, 14, 12, 4); // shrine base   (x -52 .. -38, z -18 .. -6)
  solid(-47.5, -12, 7, 7, 3, 4); // shrine upper tier (top = 7)
  trim(-45, -12, 14, 12, 4);
  stairs(-38, -12, [-1, 0], 3, 6, 1.0, 4); // shrine base -> upper tier
  stairs(-46, 1.2, [0, -1], 4, 8, 0.9, 0); // ground -> shrine base
  door(-40, -6, 1);

  // Bridge over the pool (deck top = 4.0 = shrine top = platform top)
  solid(-45, -26, 3, 16, 0.4, 3.6, pick(PALETTE.wood));
  solid(-46.4, -26, 0.2, 16, 0.9, 4, pick(PALETTE.wood)); // rails
  solid(-43.6, -26, 0.2, 16, 0.9, 4, pick(PALETTE.wood));

  // North platform at the far end of the bridge
  solid(-44.5, -38, 15, 8, 4);
  trim(-44.5, -38, 15, 8, 4);
  stairs(-29.8, -38, [-1, 0], 4, 8, 0.9, 0);

  // Stone rim closes the pool basin (shrine S, platform N, cliff W, rim E)
  solid(-37.5, -26, 1, 16, 1.2, 0, rock());

  /* ------------------------------ east: tower ---------------------------- */
  solid(40, -22, 14, 14, 4); // base (x 33 .. 47, z -29 .. -15)
  trim(40, -22, 14, 14, 4);
  stairs(25.8, -22, [1, 0], 5, 8, 0.9, 0); // ground -> base
  stairs(36, -16, [0, -1], 2.6, 12, 0.7, 4); // base -> lookout deck (top 10)
  solid(40, -26.5, 8, 5, 5.6, 4); // shaft
  solid(40, -28, 14, 8, 0.4, 9.6); // lookout deck (top = 10)
  for (const [px, pz] of [
    [33.5, -31.5],
    [46.5, -31.5],
    [33.5, -24.5],
    [46.5, -24.5],
  ]) {
    solid(px, pz, 0.5, 0.5, 3.2, 10, pick(PALETTE.wood));
  }
  solid(40, -28, 15, 9, 0.5, 13.2, pick(PALETTE.wood)); // roof
  solid(40, -28, 9, 5, 0.5, 13.7, pick(PALETTE.wood));
  solid(40, -31.75, 14, 0.5, 0.9, 10, pick(PALETTE.wood)); // deck rails
  solid(46.75, -28, 0.5, 8, 0.9, 10, pick(PALETTE.wood));
  solid(33.25, -28, 0.5, 8, 0.9, 10, pick(PALETTE.wood));
  solid(42.5, -24.25, 9, 0.5, 0.9, 10, pick(PALETTE.wood));
  solid(33.85, -24.25, 1.7, 0.5, 0.9, 10, pick(PALETTE.wood));
  door(40, -15, 1);
  banner(40, 7, -24, 1, 1.4, 3.2);

  /* -------------------- raised platform + step block --------------------- */
  solid(17, -2, 10, 8, 1.5); // top = 1.5 (health pickup sits here)
  stairs(17, 5.6, [0, -1], 4, 3, 1.2, 0);
  solid(25.5, -2, 7, 6, 3); // taller block east of it
  stairs(19.6, -2, [1, 0], 3, 3, 0.8, 1.5);

  /* ------------------------ tunnels (hide + roof) ------------------------ */
  tunnel(-28, 4, 10, 3.2, 3.2, 'x'); // T1, roof top 4.0
  stairs(-28, 14, [0, -1], 4, 8, 0.9, 0);
  crate(-31.2, 3.7, 1.4);

  tunnel(28, 12, 10, 3.2, 3.2, 'z'); // T2
  stairs(38, 12, [-1, 0], 4, 8, 0.9, 0);

  tunnel(42, 0, 8, 3.2, 3.2, 'z'); // T3
  stairs(42, 11.2, [0, -1], 4, 8, 0.9, 0);

  /* ----------------------------- rooms / yards --------------------------- */
  // R1: roofed hut NW of the temple, roof reached from the east
  room(-30, -28, 10, 10, 3.4, { S: 0, W: 0 }, true);
  stairs(-17.8, -28, [-1, 0], 4, 8, 0.9, 0);
  crate(-30, -28, 1.6);

  // R2: open courtyard NE of the temple
  room(32, -40, 10, 10, 3.4, { S: 0, W: 0 });
  crate(31, -41, 1.6);
  crate(33.2, -42.5, 1.4);

  // R4: open courtyard west of the plaza
  room(-42, 12, 10, 10, 3.4, { N: 0, E: 0 });
  crate(-42, 12, 1.6);

  // R5: roofed hut south of the plaza, roof reached from the east
  room(-2, 36, 16, 10, 3.4, { N: -4, S: 4 }, true);
  stairs(13.2, 36, [-1, 0], 4, 8, 0.9, 0);
  crate(-2, 36, 1.6);

  /* ------------------------------ step mound ----------------------------- */
  solid(16, 30, 8, 8, 1.5);
  solid(16, 31, 4, 4, 1.5, 1.5);
  stairs(16, 23, [0, 1], 3, 3, 1.0, 0);
  stairs(16, 26.9, [0, 1], 3, 3, 0.7, 1.5);

  /* ------------------------------ cliff ledges --------------------------- */
  solid(49.5, 20, 5, 20, 3); // east ledge
  stairs(41, 20, [1, 0], 4, 6, 1.0, 0);
  solid(-49.5, 28, 5, 20, 3.5); // south-west ledge
  stairs(-40.7, 28, [-1, 0], 4, 7, 0.9, 0);

  /* --------------------------- south structures -------------------------- */
  // SE bunker, 2 levels
  solid(34, 42, 16, 10, 3.5);
  trim(34, 42, 16, 10, 3.5);
  stairs(19.7, 42, [1, 0], 4, 7, 0.9, 0);
  solid(38, 42, 6, 6, 2, 3.5);
  stairs(31, 42, [1, 0], 3, 4, 1.0, 3.5);
  door(34, 37, -1, 3.4);

  // SW two-tier ruin
  solid(-30, 42, 16, 6, 2);
  solid(-35, 42, 6, 6, 2, 2);
  stairs(-26, 34.6, [0, 1], 3.5, 4, 1.1, 0);
  stairs(-28.8, 42, [-1, 0], 3, 4, 0.8, 2);

  /* ------------------------------ plaza cover ---------------------------- */
  solid(-12, 10, 10, 1.4, 1.6); // left L
  solid(-17.3, 6, 1.4, 8, 1.6);
  solid(12, 14, 8, 1.4, 1.6); // right L
  solid(8.3, 10, 1.4, 7, 1.6);
  solid(-10, -21, 6, 1.4, 1.8); // walls in front of the temple stairs
  solid(10, -21, 6, 1.4, 1.8);
  solid(-9, -14, 1.4, 5, 1.6);
  solid(9, -14, 1.4, 5, 1.6);
  solid(-9, 24, 6, 1.4, 1.4); // broken wall south of spawn
  solid(7, 24, 6, 1.4, 1.4);
  solid(-24, -8, 2, 2, 3); // pillars
  solid(24, -8, 2, 2, 2.5);
  solid(-9, -4, 2, 2, 2.4);
  solid(9, -4, 2, 2, 2.8);

  /* ------------------------------ static crates -------------------------- */
  crate(-10, 6, 1.6);
  crate(-8.4, 7.5, 1.4);
  crate(12, -14, 1.6);
  crate(12, -14, 1.4, 1.6); // stacked
  crate(22, -12, 1.5);
  crate(-24, 16, 1.6);
  crate(27, 26, 1.6);
  crate(-14, 34, 1.5);
  crate(13, 47, 1.6);


  /* ---------------------------- ball court ---------------------------- */
  // Two long walls with an alley between them, low blocks at the ends.
  solid(-6, 44, 20, 2, 3); // north wall (x -16 .. 4)
  solid(-6, 50, 20, 2, 3); // south wall
  solid(-17.5, 47, 2, 2.2, 1.2); // end blocks leave a gap at each side
  solid(5.5, 47, 2, 2.2, 1.2);
  stairs(-21.4, 44, [1, 0], 2, 6, 0.9, 0); // onto the north wall
  stairs(9.4, 50, [-1, 0], 2, 6, 0.9, 0); // onto the south wall

  /* ---------------------------- ziggurat NE --------------------------- */
  solid(45.5, -44, 13, 16, 2); // tier 1 (x 39 .. 52, z -52 .. -36)
  solid(47, -45, 8, 10, 2, 2); // tier 2 (top 4)
  solid(48, -46, 4, 5, 2, 4); // tier 3 (top 6)
  trim(47, -45, 8, 10, 4);
  trim(48, -46, 4, 5, 6);
  stairs(43, -32, [0, -1], 4, 4, 1.0, 0);
  stairs(47, -37, [0, -1], 3, 4, 0.75, 2);
  stairs(48, -40.1, [0, -1], 2.5, 4, 0.85, 4);
  door(49, -36, 1);
  banner(44.2, 3.2, -40, 1, 1.2, 1.6);
  banner(50, 3.2, -40, 1, 1.2, 1.6);

  /* --------------------------- obelisks/statues ----------------------- */
  const obelisk = (x: number, z: number) => {
    solid(x, z, 2.6, 2.6, 0.8);
    solid(x, z, 1.4, 1.4, 5.2, 0.8);
    solid(x, z, 1.9, 1.9, 0.5, 6);
  };
  obelisk(-27, -14);
  obelisk(28, -13);
  obelisk(-17, 27);
  obelisk(4, 13);

  const statue = (x: number, z: number) => {
    solid(x, z, 2.6, 2.6, 0.8);
    solid(x, z, 1.6, 1.6, 2.2, 0.8);
    solid(x, z, 1.2, 1.2, 1, 3);
  };
  statue(-8, -27); // guardians in front of the temple stairs
  statue(8, -27);

  /* ----------------------- portico (roof walkway) --------------------- */
  // Pillars + slab in front of the south hut; slab joins the hut roof (top 4).
  for (const px of [-9, -2, 2, 5]) solid(px, 30.2, 1.2, 1.2, 3.4);
  solid(-2, 30.2, 16, 1.6, 0.6, 3.4);

  /* ---------------------------- houses -------------------------------- */
  room(-39.5, -1, 6, 6, 3, { E: 0 });
  room(36, -9, 7, 6, 3, { W: 0 });
  room(43.5, -9.5, 6, 6, 3, { S: 0, N: 0 });
  crate(-39.5, -1, 1.4);
  crate(36, -9, 1.4);

  /* ------------------------ NW terraces ------------------------------- */
  solid(-30, -48, 16, 6, 2); // x -38 .. -22, z -51 .. -45
  solid(-33, -49.5, 8, 3, 2, 2); // top 4
  stairs(-30, -41, [0, -1], 4, 4, 1.0, 0);
  stairs(-26, -49.5, [-1, 0], 3, 4, 0.75, 2);
  banner(-33, 3, -48, 1, 1.4, 1.6);

  /* ------------------------ serpent wall (SW) ------------------------- */
  solid(-36, 21, 8, 1.4, 1.6);
  solid(-32, 24.5, 1.4, 7.4, 1.6);
  solid(-28, 27.8, 9, 1.4, 1.6);
  solid(-24, 31.2, 1.4, 6.8, 1.6);
  solid(-41.2, 21, 2.4, 2.4, 2.6); // head

  /* ------------------------ fallen columns ---------------------------- */
  solid(-14, -27, 5, 1.3, 1.3);
  solid(14, -27, 5, 1.3, 1.3);
  solid(-3, 8, 4.4, 1.3, 1.1);
  solid(22, 8, 1.3, 5, 1.2);

  /* ---------------------- amphitheater (SE) --------------------------- */
  // Open to the north. Three stepped rings (h 3 / 2 / 1) around a small pit.
  solid(30.8, 29.5, 1.6, 13, 3);
  solid(45.2, 29.5, 1.6, 13, 3);
  solid(38, 35.2, 12.8, 1.6, 3);
  solid(32.4, 28.7, 1.6, 11.4, 2);
  solid(43.6, 28.7, 1.6, 11.4, 2);
  solid(38, 33.6, 9.6, 1.6, 2);
  solid(34, 27.9, 1.6, 9.8, 1);
  solid(42, 27.9, 1.6, 9.8, 1);
  solid(38, 32, 6.4, 1.6, 1);

  /* -------------------- aqueduct walkways (W + E) --------------------- */
  // West: shrine roof -> south-west ledge. Walk under the arches or on top.
  solid(-50.2, 6, 3, 24, 0.5, 3.5);
  for (const pz of [-1, 5, 11, 17]) solid(-50.2, pz, 1, 1, 3.5);
  solid(-51.6, 6, 0.2, 24, 0.8, 4);
  solid(-48.8, 6, 0.2, 24, 0.8, 4);
  // East: east cliff ledge -> tower base.
  solid(48.2, -5, 2.4, 30, 0.5, 3);
  for (const pz of [-16, -8, 0, 8]) solid(48.2, pz, 1, 1, 3);
  solid(49.3, -5, 0.2, 30, 0.8, 3.5);
  solid(47.1, -2.5, 0.2, 25, 0.8, 3.5);

  /* ------------------- palms (outside the cliffs only) ------------------- */
  const palm = (x: number, z: number, h: number) => {
    trunks.push({ p: [x, h / 2, z], s: [1, h, 1], c: tint(PALETTE.trunk) });
    foliage.push({
      p: [x, h + 0.2, z],
      s: [3.6, 1, 3.6],
      c: tint(pick(PALETTE.leaf)),
    });
    foliage.push({
      p: [x, h + 0.9, z],
      s: [2.2, 0.9, 2.2],
      c: tint(pick(PALETTE.leaf)),
    });
  };
  const ring: [number, number][] = [
    [-50, -59], [-30, -60], [-10, -61], [12, -60], [32, -59], [50, -60],
    [59, -35], [60, -10], [59, 15], [60, 38], [48, 60], [22, 59],
    [-5, 61], [-28, 60], [-50, 59], [-60, 40], [-59, 15], [-60, -12],
    [-59, -38],
  ];
  ring.forEach(([x, z]) => palm(x, z, 10 + rand() * 5));

  return {
    solids,
    render: [...solids, ...decor],
    glow,
    trunks,
    foliage,
  };
}

const ARENA = buildArena();

// Warn if a structure blocks a spawn point or health pickup.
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

/* -------------------------------------------------------------------------- */
/*  Instanced helper                                                          */
/* -------------------------------------------------------------------------- */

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

/* -------------------------------------------------------------------------- */
/*  Dynamic crate (the only per-object physics bodies left)                   */
/* -------------------------------------------------------------------------- */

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

/* -------------------------------------------------------------------------- */
/*  Arena                                                                     */
/* -------------------------------------------------------------------------- */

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
      water: new MeshStandardMaterial({
        color: '#3aa6bd',
        roughness: 0.2,
        metalness: 0.1,
        transparent: true,
        opacity: 0.78,
      }),
      fall: new MeshBasicMaterial({
        color: '#d9f2f7',
        transparent: true,
        opacity: 0.8,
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
      {/* Visuals: a handful of draw calls for the whole map */}
      <Instanced
        items={ARENA.render}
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

      {/* Physics: ONE fixed body, many cuboid colliders */}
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

      {/* Pool + waterfall: sealed inside the basin, nobody can walk through */}
      <mesh
        position={[-45, 0.9, -26]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={mats.water}
      >
        <planeGeometry args={[13.8, 16]} />
      </mesh>
      <mesh
        position={[-51.8, 6, -26]}
        rotation={[0, Math.PI / 2, 0]}
        material={mats.fall}
      >
        <planeGeometry args={[7, 12]} />
      </mesh>

      {/* Movable, network-synced crates */}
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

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
/*  Jungle temple arena                                                       */
/*                                                                            */
/*  Layout (top view, -Z is "north", player spawns at 0,0 facing north):      */
/*                                                                            */
/*   waterfall + pool       STEPPED TEMPLE (3 tiers)        watch tower       */
/*   bridge + shrine        pedestal + stairs               stone base        */
/*   low ruin walls  .  .  open plaza  .  .  raised platform + crates         */
/*   SW ruin                                                SE bunker         */
/*                                                                            */
/*  Performance notes:                                                        */
/*   - ALL static geometry is ONE InstancedMesh  -> 1 draw call               */
/*   - ALL static colliders live in ONE fixed RigidBody (cuboid colliders)    */
/*   - No canvas textures: per-instance colour variation instead              */
/*   - Only 6 dynamic crates remain as separate bodies (still network-synced) */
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
const STEP_H = 0.5; // height of one stair step (easy to climb / jump)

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
  { id: 'crate-0', position: [-6, 0.75, 10], size: 1.5 },
  { id: 'crate-1', position: [-4.2, 0.75, 10.6], size: 1.5 },
  { id: 'crate-2', position: [6, 0.75, -10], size: 1.5 },
  { id: 'crate-3', position: [14, 0.75, 22], size: 1.5 },
  { id: 'crate-4', position: [-18, 0.75, -12], size: 1.5 },
  { id: 'crate-5', position: [26, 0.75, 2], size: 1.5 },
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

  const solids: Block[] = []; // visual + collider
  const decor: Block[] = []; // visual only (stone material)
  const glow: Block[] = []; // visual only (unlit, torches / doors)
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
    hex?: string,
    mossy = true
  ) => {
    solids.push({
      p: [x, baseY + h / 2, z],
      s: [w, h, d],
      c: tint(hex ?? pick(PALETTE.stone)),
    });
    if (mossy && baseY + h >= 1 && w >= 2 && d >= 2 && rand() < 0.45) {
      decor.push({
        p: [
          x + (rand() - 0.5) * w * 0.4,
          baseY + h + 0.04,
          z + (rand() - 0.5) * d * 0.4,
        ],
        s: [w * 0.45, 0.08, d * 0.4],
        c: tint(pick(PALETTE.moss)),
      });
    }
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
      const cx = x + dir[0] * along;
      const cz = z + dir[1] * along;
      const h = (i + 1) * STEP_H;
      const alongX = dir[0] !== 0;
      solid(
        cx,
        cz,
        alongX ? stepD : width,
        alongX ? width : stepD,
        h,
        baseY,
        undefined,
        false
      );
    }
  };

  /** Lighter stone lip around the top of a block. */
  const trim = (x: number, z: number, w: number, d: number, topY: number) => {
    decor.push({
      p: [x, topY - 0.08, z],
      s: [w + 0.4, 0.2, d + 0.4],
      c: tint(PALETTE.trim, 0.03),
    });
  };

  /** Dark doorway + warm glow + two torches. dir = +1 faces +Z, -1 faces -Z. */
  const door = (x: number, zFace: number, dir: 1 | -1, w = 3.2, h = 1.9) => {
    decor.push({
      p: [x, h / 2, zFace + dir * 0.06],
      s: [w, h, 0.12],
      c: new Color(PALETTE.doorDark),
    });
    decor.push({
      p: [x, h + 0.2, zFace + dir * 0.1],
      s: [w + 0.8, 0.4, 0.3],
      c: tint(PALETTE.trim, 0.03),
    });
    glow.push({
      p: [x, 0.8, zFace + dir * 0.13],
      s: [w * 0.5, 1.1, 0.04],
      c: new Color(PALETTE.doorGlow),
    });
    for (const sx of [-1, 1]) {
      const tx = x + sx * (w / 2 + 0.6);
      decor.push({
        p: [tx, 1.05, zFace + dir * 0.15],
        s: [0.1, 0.7, 0.1],
        c: tint(PALETTE.wood),
      });
      glow.push({
        p: [tx, 1.55, zFace + dir * 0.15],
        s: [0.22, 0.34, 0.22],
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
      p: [x, y, z + dir * 0.05],
      s: [w, h, 0.1],
      c: new Color(PALETTE.banner),
    });
  };

  const crate = (x: number, z: number, size: number) =>
    solid(x, z, size, size, size, 0, pick(PALETTE.crate), false);

  /* ------------------------------ perimeter ------------------------------ */
  const rock = () => pick(PALETTE.rock);
  solid(0, -54, 116, 4, WALL_H, 0, rock(), false); // north
  solid(0, 54, 116, 4, WALL_H, 0, rock(), false); // south
  solid(-54, 0, 4, 104, WALL_H, 0, rock(), false); // west
  solid(54, 0, 4, 104, WALL_H, 0, rock(), false); // east

  /* ---------------------------- central temple --------------------------- */
  solid(0, -41, 36, 22, 2.5); // tier 1  (z -52 .. -30)
  solid(0, -45.5, 26, 13, 5); // tier 2  (z -52 .. -39)
  solid(0, -49, 14, 6, 7.5); // tier 3  (z -52 .. -46)
  solid(0, -50.5, 8, 3, 2, 7.5); // crown
  trim(0, -41, 36, 22, 2.5);
  trim(0, -45.5, 26, 13, 5);
  trim(0, -49, 14, 6, 7.5);

  stairs(0, -24, [0, -1], 9, 5, 1.2, 0); // plaza  -> tier 1
  stairs(0, -33, [0, -1], 7, 5, 1.2, 2.5); // tier 1 -> tier 2
  stairs(0, -40, [0, -1], 5, 5, 1.2, 5); // tier 2 -> tier 3

  // Front pillars on tier 1
  solid(-16, -31, 2.4, 2.4, 3, 2.5);
  solid(16, -31, 2.4, 2.4, 3, 2.5);

  // Doorways in the tier-1 face, banners on the tier-2 face
  door(-12, -30, 1);
  door(12, -30, 1);
  banner(-8.5, 3.7, -39, 1, 1.6, 2.2);
  banner(8.5, 3.7, -39, 1, 1.6, 2.2);

  // Plaza pedestal
  solid(0, -15, 5, 5, 1.6);
  solid(0, -15, 3, 3, 0.8, 1.6);
  trim(0, -15, 5, 5, 1.6);

  /* ------------------------- left shrine + bridge ------------------------ */
  solid(-42, -12, 14, 12, 4); // shrine
  solid(-45, -12, 4, 4, 1.5, 4); // inner shrine block
  trim(-42, -12, 14, 12, 4);
  stairs(-27.8, -12, [-1, 0], 5, 8, 0.9, 0); // east side stairs
  door(-42, -6, 1);

  // Bridge over the pool (deck top = 4.0 = shrine top)
  solid(-44, -26, 3, 16, 0.4, 3.6, pick(PALETTE.wood), false);
  for (const rx of [-45.4, -42.6]) {
    decor.push({
      p: [rx, 4.45, -26],
      s: [0.15, 0.9, 16],
      c: tint(PALETTE.wood),
    });
  }
  // North platform at the far end of the bridge
  solid(-44, -38, 10, 8, 4);
  trim(-44, -38, 10, 8, 4);
  stairs(-31.8, -38, [-1, 0], 4, 8, 0.9, 0);

  /* ----------------------------- right tower ----------------------------- */
  solid(40, -22, 14, 14, 4); // base
  trim(40, -22, 14, 14, 4);
  stairs(25.8, -22, [1, 0], 5, 8, 0.9, 0);
  solid(41, -24, 6, 6, 7, 4); // shaft (y 4 .. 11)
  door(40, -15, 1);
  banner(41, 8.5, -21, 1, 1.4, 3.2);
  // wooden lookout (visual only)
  decor.push({
    p: [41, 11.2, -24],
    s: [9, 0.4, 9],
    c: tint(PALETTE.wood),
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      decor.push({
        p: [41 + sx * 4, 13, -24 + sz * 4],
        s: [0.35, 3.2, 0.35],
        c: tint(PALETTE.wood),
      });
    }
  }
  decor.push({ p: [41, 14.8, -24], s: [11, 0.4, 11], c: tint('#6a4a2a') });
  decor.push({ p: [41, 15.2, -24], s: [7, 0.4, 7], c: tint('#6a4a2a') });

  /* ------------------------------ plaza cover ---------------------------- */
  // Raised platform (right of spawn) with stairs
  solid(17, -2, 10, 8, 1.5);
  trim(17, -2, 10, 8, 1.5);
  stairs(17, 5.6, [0, -1], 4, 3, 1.2, 0);

  // Low L-shaped ruin walls
  solid(-20, 12, 14, 1.6, 1.6);
  solid(-26.2, 7.2, 1.6, 11, 1.6);
  solid(22, 18, 12, 1.6, 1.6);
  solid(27.2, 13, 1.6, 10, 1.6);
  // Broken wall south of spawn
  solid(-6, 26, 6, 1.6, 1.4);
  solid(6, 26, 6, 1.6, 1.4);
  // Broken pillars
  solid(-9, -8, 2, 2, 2.4);
  solid(9, -8, 2, 2, 2.8);

  /* --------------------------- south structures -------------------------- */
  // SE bunker with roof access
  solid(34, 42, 16, 10, 3.5);
  trim(34, 42, 16, 10, 3.5);
  stairs(19.7, 42, [1, 0], 4, 7, 0.9, 0);
  door(34, 37, -1, 3.4);

  // SW two-tier ruin
  solid(-30, 42, 16, 6, 2);
  solid(-35, 42, 6, 6, 2, 2);
  stairs(-26, 34.6, [0, 1], 3.5, 4, 1.1, 0);

  /* ------------------------------ static crates -------------------------- */
  crate(-10, 6, 1.6);
  crate(-8.2, 7.4, 1.4);
  crate(12, -14, 1.6);
  crate(23, -8, 1.5);
  crate(-24, 16, 1.6);
  crate(30, 24, 1.6);
  crate(-14, 34, 1.5);
  crate(8, 38, 1.6);

  /* ------------------------------- foliage ------------------------------- */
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

  // Palms outside the walls (visible above the cliffs)
  const ring: [number, number][] = [
    [-50, -59], [-30, -60], [-10, -61], [12, -60], [32, -59], [50, -60],
    [59, -35], [60, -10], [59, 15], [60, 38], [48, 60], [22, 59],
    [-5, 61], [-28, 60], [-50, 59], [-60, 40], [-59, 15], [-60, -12],
    [-59, -38],
  ];
  ring.forEach(([x, z]) => palm(x, z, 10 + rand() * 5));
  // A few inside the arena corners
  palm(-46, 46, 6);
  palm(46, -46, 7);
  palm(-47, 30, 6.5);
  palm(47, 8, 6.5);

  // Bushes along the inner walls
  for (let i = 0; i < 34; i++) {
    const edge = i % 4;
    const t = (rand() - 0.5) * 92;
    const off = 50.2 + rand() * 1.2;
    const s = 0.9 + rand() * 0.9;
    let x = 0;
    let z = 0;
    if (edge === 0) {
      x = t;
      z = -off;
    } else if (edge === 1) {
      x = t;
      z = off;
    } else if (edge === 2) {
      x = -off;
      z = t;
    } else {
      x = off;
      z = t;
    }
    if (edge === 0 && Math.abs(x) < 20) continue; // behind temple
    if (edge === 2 && z > -35 && z < -17) continue; // pool
    foliage.push({
      p: [x, s * 0.35, z],
      s: [s * 1.5, s * 0.8, s * 1.5],
      c: tint(pick(PALETTE.leaf)),
    });
  }

  return {
    solids,
    render: [...solids, ...decor],
    glow,
    trunks,
    foliage,
  };
}

const ARENA = buildArena();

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

      {/* Pool + waterfall (visual only) */}
      <mesh
        position={[-44, 0.04, -26]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={mats.water}
      >
        <planeGeometry args={[12, 16]} />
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
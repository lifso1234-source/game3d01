// import { useEffect, useRef, type ReactElement } from 'react';
// import {
//   BallCollider,
//   RigidBody,
//   type IntersectionEnterPayload,
//   type RapierRigidBody,
// } from '@react-three/rapier';
// import { socket } from '../network/socket';

// import { ActiveCollisionTypes } from '@dimforge/rapier3d-compat';

// export interface BulletProps {
//   id: number;
//   ownerId: string;
//   weaponId: number;
//   position: [number, number, number];
//   velocity: [number, number, number];
//   onExpire: (id: number) => void;
// }

// const BULLET_STYLES: Record<
//   number,
//   { radius: number; color: string; emissive: string }
// > = {
//   1: { radius: 0.13, color: '#38bdf8', emissive: '#0284c7' }, // Pistol (Cyan)
//   2: { radius: 0.10, color: '#f97316', emissive: '#ea580c' }, // Shotgun (Orange)
//   3: { radius: 0.25, color: '#ef4444', emissive: '#dc2626' }, // Bazooka (Red)
//   4: { radius: 0.09, color: '#facc15', emissive: '#ca8a04' }, // SMG (Yellow)
//   5: { radius: 0.14, color: '#14b8a6', emissive: '#0d9488' }, // Sniper (Teal)
//   6: { radius: 0.16, color: '#e879f9', emissive: '#c026d4' }, // Laser (Magenta)
// };

// const PROP_IMPULSE_BY_WEAPON: Record<number, number> = {
//   1: 6,  // Pistol
//   2: 10, // Shotgun (per pellet)
//   3: 32, // Bazooka
//   4: 3,  // SMG
//   5: 18, // Sniper
//   6: 9,  // Laser
// };

// export function Bullet({
//   id,
//   ownerId,
//   weaponId,
//   position,
//   velocity,
//   onExpire,
// }: BulletProps): ReactElement {
//   const bodyRef = useRef<RapierRigidBody | null>(null);
//   const consumedRef = useRef(false);

//   const style = BULLET_STYLES[weaponId] ?? BULLET_STYLES[1];

//   useEffect(() => {
//     if (bodyRef.current) {
//       bodyRef.current.setLinvel(
//         { x: velocity[0], y: velocity[1], z: velocity[2] },
//         true
//       );
//     }

//     const timer = setTimeout(() => {
//       onExpire(id);
//     }, 2200);

//     return () => clearTimeout(timer);
//   }, [id, velocity, onExpire]);

//   const handleIntersection = (payload: IntersectionEnterPayload) => {
//     if (consumedRef.current) return;

//     const localId = socket.id ?? 'local';
//     const hitName = payload.other.rigidBodyObject?.name;

//     // Ignore hitting the shooter's own body or other bullets
//     if (hitName === 'local-player' && ownerId === localId) return;
//     if (hitName === 'bullet') return;

//     // Check if we hit a RemotePlayer (userData.socketId)
//     const userData = (payload.other.rigidBody?.userData ??
//       payload.other.rigidBodyObject?.userData) as
//       | { socketId?: string }
//       | undefined;

//     if (userData?.socketId) {
//       if (userData.socketId === ownerId) return;

//       consumedRef.current = true;

//       if (ownerId === localId) {
//         const horizLen = Math.hypot(velocity[0], velocity[2]) || 1;
//         socket.emit('player:hit', {
//           targetSocketId: userData.socketId,
//           weaponId,
//           knockbackDir: [velocity[0] / horizLen, velocity[2] / horizLen],
//         });
//       }

//       onExpire(id);
//       return;
//     }

//     // Push movable DynamicProp bodies on impact
//     const otherBody = payload.other.rigidBody;
//     if (otherBody && otherBody.isDynamic()) {
//       const strength = PROP_IMPULSE_BY_WEAPON[weaponId] ?? 6;
//       const speed = Math.hypot(velocity[0], velocity[1], velocity[2]) || 1;

//       otherBody.wakeUp();
//       otherBody.applyImpulse(
//         {
//           x: (velocity[0] / speed) * strength,
//           y: Math.max(0.15, velocity[1] / speed) * strength * 0.5,
//           z: (velocity[2] / speed) * strength,
//         },
//         true
//       );
//     }

//     // Hit a wall, floor, or dynamic prop -> destroy bullet
//     consumedRef.current = true;
//     onExpire(id);
//   };

//   return (
//     <RigidBody
//       ref={bodyRef}
//       name="bullet"
//       type="dynamic"
//       gravityScale={0}
//       ccd={true}
//       position={position}
//       colliders={false}
//     >
//       <BallCollider
//         args={[style.radius + 0.08]}
//         sensor
//         activeCollisionTypes={ActiveCollisionTypes.ALL}
//         onIntersectionEnter={handleIntersection}
//       />
//       <mesh>
//         <sphereGeometry args={[style.radius, 10, 10]} />
//         <meshStandardMaterial
//           color={style.color}
//           emissive={style.emissive}
//           emissiveIntensity={1.6}
//         />
//       </mesh>
//     </RigidBody>
//   );
// }










import { memo, useEffect, useRef, type ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BallCollider,
  RigidBody,
  type IntersectionEnterPayload,
  type RapierRigidBody,
} from '@react-three/rapier';
import { ActiveCollisionTypes } from '@dimforge/rapier3d-compat';
import { MeshBasicMaterial, SphereGeometry } from 'three';
import { socket } from '../network/socket';

export interface BulletProps {
  id: number;
  ownerId: string;
  weaponId: number;
  position: [number, number, number];
  velocity: [number, number, number];
  onExpire: (id: number) => void;
}

const BULLET_STYLES: Record<
  number,
  { radius: number; color: string; emissive: string }
> = {
  1: { radius: 0.13, color: '#38bdf8', emissive: '#0284c7' },
  2: { radius: 0.10, color: '#f97316', emissive: '#ea580c' },
  3: { radius: 0.25, color: '#ef4444', emissive: '#dc2626' },
  4: { radius: 0.09, color: '#facc15', emissive: '#ca8a04' },
  5: { radius: 0.14, color: '#14b8a6', emissive: '#0d9488' },
  6: { radius: 0.16, color: '#e879f9', emissive: '#c026d4' },
};

const PROP_IMPULSE_BY_WEAPON: Record<number, number> = {
  1: 6,
  2: 10,
  3: 32,
  4: 3,
  5: 18,
  6: 9,
};

const WEAPON_MAX_RANGE: Record<number, number> = {
  1: 38,
  2: 18,
  3: 42,
  4: 26,
  5: 75,
  6: 55,
};

const BULLET_RESOURCES: Record<
  number,
  { radius: number; geometry: SphereGeometry; material: MeshBasicMaterial }
> = Object.fromEntries(
  Object.entries(BULLET_STYLES).map(([id, s]) => [
    Number(id),
    {
      radius: s.radius,
      geometry: new SphereGeometry(s.radius, 8, 8),
      material: new MeshBasicMaterial({ color: s.color, toneMapped: false }),
    },
  ])
);

function BulletComponent({
  id,
  ownerId,
  weaponId,
  position,
  velocity,
  onExpire,
}: BulletProps): ReactElement {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const consumedRef = useRef(false);
  const spawnPosRef = useRef<[number, number, number]>([
    position[0],
    position[1],
    position[2],
  ]);

  const res = BULLET_RESOURCES[weaponId] ?? BULLET_RESOURCES[1];
  const maxRange = WEAPON_MAX_RANGE[weaponId] ?? 38;
  const maxRangeSq = maxRange * maxRange;

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.setLinvel(
        { x: velocity[0], y: velocity[1], z: velocity[2] },
        true
      );
    }

    const timer = setTimeout(() => {
      if (!consumedRef.current) {
        consumedRef.current = true;
        onExpire(id);
      }
    }, 2200);

    return () => clearTimeout(timer);
    // Run once when the bullet spawns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, onExpire]);

  useFrame(() => {
    if (consumedRef.current) return;
    const rb = bodyRef.current;
    if (!rb || !rb.isValid()) return;

    const cur = rb.translation();
    const [sx, sy, sz] = spawnPosRef.current;
    const dx = cur.x - sx;
    const dy = cur.y - sy;
    const dz = cur.z - sz;
    if (dx * dx + dy * dy + dz * dz >= maxRangeSq) {
      consumedRef.current = true;
      onExpire(id);
    }
  });

  const handleIntersection = (payload: IntersectionEnterPayload) => {
    if (consumedRef.current) return;

    const localId = socket.id ?? 'local';
    const hitName = payload.other.rigidBodyObject?.name;

    if (hitName === 'local-player' && ownerId === localId) return;
    if (hitName === 'bullet') return;

    const userData = (payload.other.rigidBody?.userData ??
      payload.other.rigidBodyObject?.userData) as
      | { socketId?: string }
      | undefined;

    if (userData?.socketId) {
      if (userData.socketId === ownerId) return;

      consumedRef.current = true;

      if (ownerId === localId) {
        const horizLen = Math.hypot(velocity[0], velocity[2]) || 1;
        socket.emit('player:hit', {
          targetSocketId: userData.socketId,
          weaponId,
          knockbackDir: [velocity[0] / horizLen, velocity[2] / horizLen],
        });
      }

      onExpire(id);
      return;
    }

    const otherBody = payload.other.rigidBody;
    if (otherBody && otherBody.isDynamic()) {
      const strength = PROP_IMPULSE_BY_WEAPON[weaponId] ?? 6;
      const speed = Math.hypot(velocity[0], velocity[1], velocity[2]) || 1;

      otherBody.wakeUp();
      otherBody.applyImpulse(
        {
          x: (velocity[0] / speed) * strength,
          y: Math.max(0.15, velocity[1] / speed) * strength * 0.5,
          z: (velocity[2] / speed) * strength,
        },
        true
      );
    }

    consumedRef.current = true;
    onExpire(id);
  };

  return (
    <RigidBody
      ref={bodyRef}
      name="bullet"
      type="dynamic"
      gravityScale={0}
      ccd={true}
      position={position}
      colliders={false}
    >
      <BallCollider
        args={[res.radius + 0.08]}
        sensor
        activeCollisionTypes={ActiveCollisionTypes.ALL}
        onIntersectionEnter={handleIntersection}
      />
      <mesh geometry={res.geometry} material={res.material} />
    </RigidBody>
  );
}

export const Bullet = memo(BulletComponent);
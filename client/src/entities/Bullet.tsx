import { useEffect, useRef } from 'react';
import { ActiveCollisionTypes } from '@dimforge/rapier3d-compat';
import {
  BallCollider,
  RigidBody,
  type RapierRigidBody,
  type IntersectionEnterPayload,
} from '@react-three/rapier';
import { socket } from '../network/socket';

interface BulletProps {
  id: number;
  ownerId: string;
  weaponId: number;
  position: [number, number, number];
  velocity: [number, number, number];
  onExpire: (id: number) => void;
}

export function Bullet({
  id,
  ownerId,
  weaponId,
  position,
  velocity,
  onExpire,
}: BulletProps) {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const consumedRef = useRef(false);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.setLinvel(
        { x: velocity[0], y: velocity[1], z: velocity[2] },
        true
      );
    }
    const timer = setTimeout(() => onExpire(id), 2200);
    return () => clearTimeout(timer);
  }, [id, velocity, onExpire]);

  const handleIntersection = (payload: IntersectionEnterPayload) => {
    if (consumedRef.current) return;

    const localId = socket.id ?? 'local';
    const hitName = payload.other.rigidBodyObject?.name;

    // Ignore hitting the shooter's own body
    if (hitName === 'local-player' && ownerId === localId) {
      return;
    }

    // Check RemotePlayer's userData.socketId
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

    // Ignore hitting other bullets
    if (hitName === 'bullet') return;

    // Otherwise hit wall, floor, or prop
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
        args={[weaponId === 3 ? 0.32 : 0.22]}
        sensor
        activeCollisionTypes={ActiveCollisionTypes.ALL}
        onIntersectionEnter={handleIntersection}
      />
      <mesh>
        <sphereGeometry args={[weaponId === 3 ? 0.24 : 0.13, 10, 10]} />
        <meshStandardMaterial
          color={weaponId === 3 ? '#ef4444' : weaponId === 2 ? '#f59e0b' : '#38bdf8'}
          emissive={weaponId === 3 ? '#dc2626' : '#0284c7'}
          emissiveIntensity={1.5}
        />
      </mesh>
    </RigidBody>
  );
}
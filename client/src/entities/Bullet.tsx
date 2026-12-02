import { useEffect, useMemo, useRef } from 'react';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { socket } from '../network/socket';

interface BulletProps {
  id: number;
  ownerId: string;
  weaponId: number;
  position: [number, number, number];
  velocity: [number, number, number];
  onExpire: (id: number) => void;
}

export function Bullet({ id, ownerId, weaponId, position, velocity, onExpire }: BulletProps) {
  const expiredRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!expiredRef.current) {
        expiredRef.current = true;
        onExpire(id);
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [id, onExpire]);

  // Orient the tracer bolt along its velocity vector
  const rotation = useMemo<[number, number, number]>(() => {
    const dir = new THREE.Vector3(...velocity).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const euler = new THREE.Euler().setFromQuaternion(quat);
    return [euler.x, euler.y, euler.z];
  }, [velocity]);

  const isBazooka = weaponId === 3;
  const isShotgun = weaponId === 2;

  const radius = isBazooka ? 0.35 : isShotgun ? 0.16 : 0.2;
  const length = isBazooka ? 1.4 : isShotgun ? 0.8 : 1.1;
  const color = isBazooka ? '#ff3b30' : isShotgun ? '#ff9500' : '#fde047';
  const knockbackMultiplier = isBazooka ? 5.0 : isShotgun ? 1.4 : 2.0;

  return (
    <RigidBody
      name="bullet"
      position={position}
      linearVelocity={velocity}
      density={isBazooka ? 60 : 20}
      gravityScale={0}
      ccd
      onCollisionEnter={({ other }) => {
        if (expiredRef.current) return;
        const hitName = other.rigidBodyObject?.name ?? '';

        // Never self-destruct on the shooter or another bullet
        if (
          hitName === 'player' ||
          hitName === 'bullet' ||
          hitName === `remote-player-${ownerId}`
        ) {
          return;
        }

        if (ownerId === socket.id && hitName.startsWith('remote-player-')) {
          const targetId = hitName.replace('remote-player-', '');
          socket.emit('player:hit', { targetSocketId: targetId, weaponId });
        }

        if (other.rigidBody && hitName !== 'fixed-wall') {
          other.rigidBody.wakeUp();
          other.rigidBody.applyImpulse(
            {
              x: velocity[0] * knockbackMultiplier,
              y: isBazooka ? 7 : 3,
              z: velocity[2] * knockbackMultiplier,
            },
            true
          );
        }

        expiredRef.current = true;
        onExpire(id);
      }}
    >
      <group rotation={rotation}>
        {/* Glowing outer plasma tracer */}
        <mesh>
          <capsuleGeometry args={[radius, length, 8, 12]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>

        {/* White-hot inner core */}
        <mesh>
          <capsuleGeometry args={[radius * 0.45, length * 0.85, 6, 8]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      </group>
    </RigidBody>
  );
}
import { useEffect } from 'react';
import { RigidBody } from '@react-three/rapier';

interface BulletProps {
  id: number;
  position: [number, number, number];
  velocity: [number, number, number];
  onExpire: (id: number) => void;
}

export function Bullet({ id, position, velocity, onExpire }: BulletProps) {
  useEffect(() => {
    const timer = setTimeout(() => onExpire(id), 2000);
    return () => clearTimeout(timer);
  }, [id, onExpire]);

  return (
    <RigidBody
      name="bullet"
      position={position}
      linearVelocity={velocity}
      density={25}
      gravityScale={0.05}
      ccd
      onCollisionEnter={({ other }) => {
        const hitName = other.rigidBodyObject?.name;
        if (hitName === 'player') return;

        // Blast movable walls and dynamic props backward on impact
        if (other.rigidBody && hitName !== 'fixed-wall') {
          other.rigidBody.applyImpulse(
            { x: velocity[0] * 1.8, y: 3, z: velocity[2] * 1.8 },
            true
          );
        }

        onExpire(id);
      }}
    >
      <mesh castShadow>
        <sphereGeometry args={[0.25, 16, 16]} />
        <meshStandardMaterial color="#facc15" emissive="#eab308" emissiveIntensity={0.8} />
      </mesh>
    </RigidBody>
  );
}
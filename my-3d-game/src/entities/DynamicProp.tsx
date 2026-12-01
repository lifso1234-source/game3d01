import { memo } from 'react';
import { RigidBody } from '@react-three/rapier';
import type { SpawnedObject } from '../hooks/useSpawnedObjects';

export const DynamicProp = memo(function DynamicProp({ item }: { item: SpawnedObject }) {
  const { shape, position, color, density, size, isMovable } = item;

  const colliderType =
    shape === 'box' ? 'cuboid' : shape === 'sphere' ? 'ball' : 'hull';

  return (
    <RigidBody
      name="prop"
      type={isMovable ? 'dynamic' : 'fixed'}
      position={position}
      colliders={colliderType}
      density={density}
      restitution={shape === 'sphere' ? 0.75 : 0.2}
    >
      <mesh castShadow receiveShadow>
        {shape === 'box' && <boxGeometry args={[size, size, size]} />}
        {shape === 'sphere' && <sphereGeometry args={[size * 0.5, 24, 24]} />}
        {shape === 'cylinder' && <cylinderGeometry args={[size * 0.5, size * 0.5, size, 24]} />}
        {shape === 'cone' && <coneGeometry args={[size * 0.5, size * 1.2, 24]} />}
        <meshStandardMaterial color={color} roughness={0.35} />
      </mesh>
    </RigidBody>
  );
});
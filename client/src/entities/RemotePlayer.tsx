import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { WeaponModel } from './WeaponModel';

export interface RemotePlayerData {
  id: string;
  position: [number, number, number];
  rotationY: number;
  color: string;
  weaponId: number;
}

export function RemotePlayer({ data }: { data: RemotePlayerData }) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const targetPos = useRef(new THREE.Vector3(...data.position));
  const currentPos = useRef(new THREE.Vector3(...data.position));

  useFrame((_, delta) => {
    targetPos.current.set(...data.position);
    currentPos.current.lerp(targetPos.current, 1 - Math.exp(-15 * delta));

    if (bodyRef.current) {
      bodyRef.current.setNextKinematicTranslation({
        x: currentPos.current.x,
        y: currentPos.current.y,
        z: currentPos.current.z,
      });
    }

    if (meshRef.current) {
      meshRef.current.rotation.y = data.rotationY;
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="kinematicPosition"
      name={`remote-player-${data.id}`}
      position={data.position}
    >
      <mesh ref={meshRef} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={data.color} roughness={0.3} />

        <mesh position={[0, 0.15, 0.48]}>
          <boxGeometry args={[0.55, 0.22, 0.12]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.4} />
        </mesh>

        <WeaponModel weaponId={data.weaponId} />
      </mesh>
    </RigidBody>
  );
}
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';

export interface RemotePlayerData {
  id: string;
  position: [number, number, number];
  velocity?: [number, number, number];
  rotationY: number;
  color: string;
  weaponId?: number;
  respawnAt?: number;
}

export function RemotePlayer({ data }: { data: RemotePlayerData }) {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const meshRef = useRef<THREE.Group | null>(null);

  const targetPos = useRef(new THREE.Vector3(...data.position));
  const currentPos = useRef(new THREE.Vector3(...data.position));
  const targetVel = useRef(new THREE.Vector3(...(data.velocity ?? [0, 0, 0])));
  const targetRotY = useRef(data.rotationY);

  const bodyMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const visorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useEffect(() => {
    if (!data.respawnAt) return;
    currentPos.current.set(...data.position);
    targetPos.current.set(...data.position);
    targetVel.current.set(0, 0, 0);
  }, [data.respawnAt]);

  useEffect(() => {
    targetPos.current.set(...data.position);
    targetVel.current.set(...(data.velocity ?? [0, 0, 0]));
    targetRotY.current = data.rotationY;
  }, [data.position, data.velocity, data.rotationY]);

  useEffect(() => {
    if (!data.respawnAt) return;
    currentPos.current.set(...data.position);
    targetPos.current.set(...data.position);
    targetVel.current.set(0, 0, 0);

    if (bodyRef.current) {
      bodyRef.current.setNextKinematicTranslation({
        x: data.position[0],
        y: data.position[1],
        z: data.position[2],
      });
    }
  }, [data.respawnAt, data.position]);

  useFrame((_state, delta) => {
    const elapsedRespawn = data.respawnAt
      ? performance.now() - data.respawnAt
      : Infinity;
    const opacity =
      elapsedRespawn < 800
        ? Math.min(1, Math.max(0.08, elapsedRespawn / 800))
        : 1;

    if (bodyMatRef.current) {
      bodyMatRef.current.transparent = opacity < 1;
      bodyMatRef.current.opacity = opacity;
    }
    if (visorMatRef.current) {
      visorMatRef.current.transparent = opacity < 1;
      visorMatRef.current.opacity = opacity;
    }

    const dt = Math.min(delta, 0.05);

    // Dead reckoning: predict jump/fall arc between network packets
    targetPos.current.addScaledVector(targetVel.current, dt);
    if (targetPos.current.y > 0.5) {
      targetVel.current.y -= 9.81 * dt;
    } else {
      targetPos.current.y = Math.max(0.5, targetPos.current.y);
      targetVel.current.y = 0;
    }

    // Smooth 60FPS frame interpolation
    const smoothFactor = 1 - Math.exp(-18 * dt);
    currentPos.current.lerp(targetPos.current, smoothFactor);

    if (bodyRef.current) {
      bodyRef.current.setNextKinematicTranslation({
        x: currentPos.current.x,
        y: currentPos.current.y,
        z: currentPos.current.z,
      });
    }

    if (meshRef.current) {
      meshRef.current.rotation.y = THREE.MathUtils.lerp(
        meshRef.current.rotation.y,
        targetRotY.current,
        smoothFactor
      );
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="kinematicPosition"
      position={data.position}
      colliders={false}
      userData={{ socketId: data.id }}
    >
      <CuboidCollider args={[0.5, 0.5, 0.5]} />
      <group ref={meshRef}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color={data.color} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.2, 0.51]}>
          <boxGeometry args={[0.62, 0.18, 0.04]} />
          <meshStandardMaterial color="#0f172a" roughness={0.2} />
        </mesh>
      </group>
    </RigidBody>
  );
}
import {
  memo,
  useMemo,
  useRef,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { useFrame } from '@react-three/fiber';
import {
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import { DEFAULT_WEAPONS } from '../types/weapon';
import { WeaponModel } from './WeaponModel';

export interface RemotePlayerData {
  id: string;
  position: [number, number, number];
  rotationY: number;
  color: string;
  weaponId: number;
}

export interface RemoteMotionTarget {
  position: [number, number, number];
  velocity: [number, number, number];
  rotationY: number;
  respawnAt?: number;
}

interface RemotePlayerProps {
  data: RemotePlayerData;
  targetsRef?: MutableRefObject<Record<string, RemoteMotionTarget>>;
}

function RemotePlayerComponent({
  data,
  targetsRef,
}: RemotePlayerProps): ReactElement {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);

  const currentPosRef = useRef(new THREE.Vector3(...data.position));
  const currentYawRef = useRef(data.rotationY);
  const initializedRef = useRef(false);

  const weaponDesign = useMemo(() => {
    const found = DEFAULT_WEAPONS.find((w) => w.id === data.weaponId);
    return found ? found.design : 'compact-cyan';
  }, [data.weaponId]);

  useFrame((_state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    const dt = Math.min(delta, 0.05);
    const live = targetsRef?.current[data.id];

    const targetPos = live ? live.position : data.position;
    const targetVel = live ? live.velocity : [0, 0, 0];
    const targetYaw = live ? live.rotationY : data.rotationY;

    if (!initializedRef.current) {
      currentPosRef.current.set(targetPos[0], targetPos[1], targetPos[2]);
      currentYawRef.current = targetYaw;
      initializedRef.current = true;
    }

    const predX = targetPos[0] + targetVel[0] * dt * 0.5;
    const predY = targetPos[1] + targetVel[1] * dt * 0.5;
    const predZ = targetPos[2] + targetVel[2] * dt * 0.5;

    const dx = predX - currentPosRef.current.x;
    const dy = predY - currentPosRef.current.y;
    const dz = predZ - currentPosRef.current.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq > 36) {
      currentPosRef.current.set(targetPos[0], targetPos[1], targetPos[2]);
    } else {
      const alpha = 1 - Math.exp(-18 * dt);
      currentPosRef.current.x += dx * alpha;
      currentPosRef.current.y += dy * alpha;
      currentPosRef.current.z += dz * alpha;
    }

    body.setNextKinematicTranslation({
      x: currentPosRef.current.x,
      y: currentPosRef.current.y,
      z: currentPosRef.current.z,
    });

    let yawDiff = targetYaw - currentYawRef.current;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    currentYawRef.current += yawDiff * (1 - Math.exp(-20 * dt));

    if (meshGroupRef.current) {
      meshGroupRef.current.rotation.y = currentYawRef.current;
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="kinematicPosition"
      position={data.position}
      userData={{ socketId: data.id }}
      colliders={false}
    >
      <CuboidCollider args={[0.45, 0.5, 0.45]} />
      <group ref={meshGroupRef}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.9, 1, 0.9]} />
          <meshStandardMaterial color={data.color} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.2, -0.46]}>
          <boxGeometry args={[0.55, 0.2, 0.06]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive={data.color}
            emissiveIntensity={0.6}
          />
        </mesh>
        <WeaponModel design={weaponDesign} />
      </group>
    </RigidBody>
  );
}

export const RemotePlayer = memo(RemotePlayerComponent);
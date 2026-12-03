import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface LaserBeamData {
  id: number;
  start: [number, number, number];
  end: [number, number, number];
}

interface LaserBeamProps extends LaserBeamData {
  onExpire: (id: number) => void;
}

const BEAM_DURATION_SEC = 0.26;

export function LaserBeam({
  id,
  start,
  end,
  onExpire,
}: LaserBeamProps): ReactElement {
  const outerMeshRef = useRef<THREE.Mesh | null>(null);
  const coreMeshRef = useRef<THREE.Mesh | null>(null);
  const pulseRingRef = useRef<THREE.Mesh | null>(null);
  const impactFlashRef = useRef<THREE.Mesh | null>(null);

  const outerMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const coreMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const ringMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const impactMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const elapsedRef = useRef(0);

  const { midpoint, quaternion, length } = useMemo(() => {
    const startVec = new THREE.Vector3(...start);
    const endVec = new THREE.Vector3(...end);
    const dir = new THREE.Vector3().subVectors(endVec, startVec);
    const dist = Math.max(0.1, dir.length());

    const mid = new THREE.Vector3().addVectors(startVec, endVec).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize()
    );

    return {
      midpoint: [mid.x, mid.y, mid.z] as [number, number, number],
      quaternion: quat,
      length: dist,
    };
  }, [start, end]);

  useEffect(() => {
    const timer = setTimeout(() => onExpire(id), BEAM_DURATION_SEC * 1000);
    return () => clearTimeout(timer);
  }, [id, onExpire]);

  useFrame((_state, delta) => {
    elapsedRef.current += delta;
    const t = Math.min(1, elapsedRef.current / BEAM_DURATION_SEC);
    const fade = Math.max(0, 1 - t);

    // 1. Outer plasma sheath: expands quickly on fire, then shrinks thin as it fades
    if (outerMeshRef.current && outerMatRef.current) {
      const pulseScale = t < 0.2 ? 1 + (t / 0.2) * 0.9 : Math.max(0.1, 1.9 * fade);
      outerMeshRef.current.scale.set(pulseScale, 1, pulseScale);
      outerMatRef.current.opacity = fade * 0.7;
    }

    // 2. Inner core: high-frequency shimmer + razor-thin collapse
    if (coreMeshRef.current && coreMatRef.current) {
      const flicker = 0.85 + Math.sin(elapsedRef.current * 95) * 0.25;
      const coreScale = Math.max(0.05, fade * flicker);
      coreMeshRef.current.scale.set(coreScale, 1, coreScale);
      coreMatRef.current.opacity = fade;
    }

    // 3. Traveling energy ring: shoots from muzzle (-length/2) to target (+length/2)
    if (pulseRingRef.current && ringMatRef.current) {
      const travelT = Math.min(1, t / 0.45);
      pulseRingRef.current.position.y = -length * 0.5 + length * travelT;
      const ringScale = 1 + travelT * 0.8;
      pulseRingRef.current.scale.set(ringScale, ringScale, 1);
      ringMatRef.current.opacity = travelT < 1 ? 1 - travelT * 0.6 : 0;
    }

    // 4. Impact burst sphere at the end of the beam
    if (impactFlashRef.current && impactMatRef.current) {
      const burstScale = 0.35 + t * 1.4;
      impactFlashRef.current.scale.setScalar(burstScale);
      impactMatRef.current.opacity = fade * 0.9;
    }
  });

  return (
    <group position={midpoint} quaternion={quaternion}>
      {/* Outer magenta plasma sheath */}
      <mesh ref={outerMeshRef}>
        <cylinderGeometry args={[0.11, 0.11, length, 8, 1, true]} />
        <meshStandardMaterial
          ref={outerMatRef}
          color="#e879f9"
          emissive="#c026d4"
          emissiveIntensity={2.4}
          transparent
          opacity={0.7}
          depthWrite={false}
        />
      </mesh>

      {/* Inner bright white-pink core */}
      <mesh ref={coreMeshRef}>
        <cylinderGeometry args={[0.045, 0.045, length, 6, 1, true]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color="#fdf4ff"
          emissive="#f0abfc"
          emissiveIntensity={3.2}
          transparent
          opacity={1}
          depthWrite={false}
        />
      </mesh>

      {/* Traveling plasma ring along the beam */}
      <mesh ref={pulseRingRef} position={[0, -length * 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.16, 0.035, 6, 14]} />
        <meshStandardMaterial
          ref={ringMatRef}
          color="#ffffff"
          emissive="#e879f9"
          emissiveIntensity={3.5}
          transparent
          opacity={1}
          depthWrite={false}
        />
      </mesh>

      {/* Impact flash burst at hit point */}
      <mesh ref={impactFlashRef} position={[0, length * 0.5, 0]}>
        <sphereGeometry args={[0.28, 10, 10]} />
        <meshStandardMaterial
          ref={impactMatRef}
          color="#f5d0fe"
          emissive="#d946ef"
          emissiveIntensity={3.0}
          transparent
          opacity={0.9}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
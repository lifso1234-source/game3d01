import {
  useEffect,
  useMemo,
  useRef,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface HealthPackSpot {
  id: string;
  position: [number, number, number];
}

export const HEALTH_PACK_SPOTS: HealthPackSpot[] = [
  { id: 'hp-plaza-north', position: [0, 0.75, -9] },
  { id: 'hp-east-ledge', position: [17, 2.25, -2] },
  { id: 'hp-west-shrine', position: [-34, 0.75, -12] },
  { id: 'hp-south-plaza', position: [0, 0.75, 18] },
];

export const HEALTH_PACK_RESPAWN_MS = 60_000;
export const HEALTH_PACK_HEAL_AMOUNT = 50;
export const HEALTH_PACK_MAX_HP = 100;
const PICKUP_RADIUS_SQ = 1.65 * 1.65;
const CLAIM_RETRY_COOLDOWN_MS = 400;

interface HealthPackState {
  active: boolean;
  respawnAt: number;
  lastClaimAttemptAt: number;
}

interface HealthPacksManagerProps {
  playerPosRef: { current: [number, number, number] };
  getPlayerHp: () => number;
  onRequestClaim: (packId: string) => void;
  externalCooldownsRef?: MutableRefObject<Record<string, number>>;
}

export function HealthPacksManager({
  playerPosRef,
  getPlayerHp,
  onRequestClaim,
  externalCooldownsRef,
}: HealthPacksManagerProps): ReactElement {
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const statesRef = useRef<HealthPackState[]>(
    HEALTH_PACK_SPOTS.map(() => ({
      active: true,
      respawnAt: 0,
      lastClaimAttemptAt: 0,
    }))
  );
  const phaseRef = useRef(0);

  const assets = useMemo(() => {
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#5c5847',
      roughness: 0.85,
      metalness: 0.05,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#b6ae90',
      roughness: 0.7,
      metalness: 0.08,
    });
    const crossMat = new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: '#16a34a',
      emissiveIntensity: 0.55,
      roughness: 0.3,
      metalness: 0.1,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#4ade80',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });

    return { baseMat, trimMat, crossMat, ringMat };
  }, []);

  useEffect(() => {
    return () => {
      assets.baseMat.dispose();
      assets.trimMat.dispose();
      assets.crossMat.dispose();
      assets.ringMat.dispose();
    };
  }, [assets]);

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = performance.now();
    phaseRef.current += dt * 2.4;

    const extMap = externalCooldownsRef?.current;
    if (extMap) {
      for (let i = 0; i < HEALTH_PACK_SPOTS.length; i++) {
        const id = HEALTH_PACK_SPOTS[i].id;
        const remainingMs = extMap[id];
        if (typeof remainingMs === 'number' && remainingMs > 0) {
          statesRef.current[i].active = false;
          statesRef.current[i].respawnAt = Math.max(
            statesRef.current[i].respawnAt,
            now + remainingMs
          );
          delete extMap[id];
        }
      }
    }

    const [px, py, pz] = playerPosRef.current;
    const currentHp = getPlayerHp();

    for (let i = 0; i < HEALTH_PACK_SPOTS.length; i++) {
      const spot = HEALTH_PACK_SPOTS[i];
      const st = statesRef.current[i];
      const grp = groupRefs.current[i];

      if (!st.active && now >= st.respawnAt) {
        st.active = true;
        st.respawnAt = 0;
      }

      if (
        st.active &&
        currentHp < HEALTH_PACK_MAX_HP &&
        now - st.lastClaimAttemptAt >= CLAIM_RETRY_COOLDOWN_MS
      ) {
        const dx = px - spot.position[0];
        const dz = pz - spot.position[2];
        const dy = Math.abs(py - spot.position[1]);
        const distSq = dx * dx + dz * dz;

        if (distSq <= PICKUP_RADIUS_SQ && dy <= 2.2) {
          st.lastClaimAttemptAt = now;
          onRequestClaim(spot.id);
        }
      }

      if (grp) {
        grp.visible = st.active;
        if (st.active) {
          grp.position.y =
            spot.position[1] + Math.sin(phaseRef.current + i) * 0.12;
          grp.rotation.y += dt * 1.35;
        }
      }
    }
  });

  return (
    <group>
      {HEALTH_PACK_SPOTS.map((spot, idx) => (
        <group key={spot.id}>
          <mesh
            position={[spot.position[0], spot.position[1] - 0.68, spot.position[2]]}
            rotation={[-Math.PI / 2, 0, 0]}
            material={assets.ringMat}
          >
            <ringGeometry args={[0.55, 0.82, 24]} />
          </mesh>

          <mesh
            position={[spot.position[0], spot.position[1] - 0.71, spot.position[2]]}
            material={assets.baseMat}
            receiveShadow
          >
            <cylinderGeometry args={[0.68, 0.78, 0.14, 6]} />
          </mesh>

          <group
            ref={(el) => {
              groupRefs.current[idx] = el;
            }}
            position={spot.position}
          >
            <mesh material={assets.baseMat} castShadow>
              <boxGeometry args={[0.62, 0.46, 0.62]} />
            </mesh>
            <mesh position={[0, 0.25, 0]} material={assets.trimMat}>
              <boxGeometry args={[0.68, 0.08, 0.68]} />
            </mesh>
            <mesh position={[0, 0.46, 0]} material={assets.crossMat}>
              <boxGeometry args={[0.14, 0.36, 0.14]} />
            </mesh>
            <mesh position={[0, 0.46, 0]} material={assets.crossMat}>
              <boxGeometry args={[0.36, 0.14, 0.14]} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}
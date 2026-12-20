import {
  useEffect,
  useMemo,
  useRef,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { getSightConfig } from '../types/weapon';

interface AimSightProps {
  weaponId: number;
  bodyRef: { current: RapierRigidBody | null };
  yawRef: { current: number };
  pitchRef: { current: number };
  updateRef?: MutableRefObject<(() => void) | null>;
}

interface WeaponAimLimit {
  maxRange: number;
  maxPitchOffset: number;
}

export const WEAPON_AIM_LIMITS: Record<number, WeaponAimLimit> = {
  1: { maxRange: 38, maxPitchOffset: 0.7 },
  2: { maxRange: 20, maxPitchOffset: 0.7 },
  3: { maxRange: 50, maxPitchOffset: 0.7 },
  4: { maxRange: 28, maxPitchOffset: 0.7 },
  5: { maxRange: 95, maxPitchOffset: 0.7 },
  6: { maxRange: 90, maxPitchOffset: 0.7 },
};

export function AimSight({
  weaponId,
  bodyRef,
  yawRef,
  pitchRef,
  updateRef,
}: AimSightProps): ReactElement {
  const { rapier, world } = useRapier();
  const sight = getSightConfig(weaponId);
  const limit = WEAPON_AIM_LIMITS[weaponId] ?? WEAPON_AIM_LIMITS[1];
  const effectiveRange = Math.min(sight.range || limit.maxRange, limit.maxRange);
  const showConeLines = Boolean(sight.spreadAngle && sight.spreadAngle > 0);
  const coneHalfAngle = sight.spreadAngle ?? 0;

  const rayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const impactDotRef = useRef<THREE.Mesh | null>(null);
  const aimDirRef = useRef(new THREE.Vector3());
  const sideDirRef = useRef(new THREE.Vector3());
  const upAxisRef = useRef(new THREE.Vector3(0, 1, 0));

  const { centerLine, leftConeLine, rightConeLine } = useMemo(() => {
    const buildLine = (opacity: number) => {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(6);
      const lineDistances = new Float32Array(2);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute(
        'lineDistance',
        new THREE.BufferAttribute(lineDistances, 1)
      );
      const mat = new THREE.LineDashedMaterial({
        color: sight.color,
        dashSize: sight.dashSize,
        gapSize: sight.gapSize,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      return line;
    };

    return {
      centerLine: buildLine(0.88),
      leftConeLine: showConeLines ? buildLine(0.45) : null,
      rightConeLine: showConeLines ? buildLine(0.45) : null,
    };
  }, [sight, showConeLines]);

  useEffect(() => {
    return () => {
      [centerLine, leftConeLine, rightConeLine].forEach((line) => {
        if (line) {
          line.geometry.dispose();
          (line.material as THREE.Material).dispose();
        }
      });
    };
  }, [centerLine, leftConeLine, rightConeLine]);

  const updateSightRef = useRef<() => void>(() => {});
  updateSightRef.current = () => {
    const body = bodyRef.current;
    if (!body) return;

    if (!rayRef.current) {
      rayRef.current = new rapier.Ray(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: -1 }
      );
    }

    const pos = body.translation();
    const lookYaw = yawRef.current;
    // Match useWeaponFire.ts aim direction exactly (pitch * 0.45, +0.04 lift).
    const aimPitch = pitchRef.current * 0.45;

    const aimDir = aimDirRef.current
      .set(
        -Math.sin(lookYaw) * Math.cos(aimPitch),
        -Math.sin(aimPitch) + 0.04,
        -Math.cos(lookYaw) * Math.cos(aimPitch)
      )
      .normalize();

    const muzzleOffset = 1.15;
    const originX = pos.x;
    const originY = pos.y + 0.25;
    const originZ = pos.z;

    const ray = rayRef.current;
    ray.origin.x = originX;
    ray.origin.y = originY;
    ray.origin.z = originZ;
    ray.dir.x = aimDir.x;
    ray.dir.y = aimDir.y;
    ray.dir.z = aimDir.z;

    // Cast from player center so walls closer than the muzzle don't get skipped.
    const hit = world.castRay(
      ray,
      muzzleOffset + effectiveRange,
      true,
      undefined,
      undefined,
      undefined,
      body
    );
    const totalDist = hit
      ? Math.min(hit.timeOfImpact, muzzleOffset + effectiveRange)
      : muzzleOffset + effectiveRange;
    const startOffset = Math.min(muzzleOffset, totalDist);
    const startX = originX + aimDir.x * startOffset;
    const startY = originY + aimDir.y * startOffset;
    const startZ = originZ + aimDir.z * startOffset;
    const dist = Math.max(0, totalDist - startOffset);

    const updateSegment = (
      line: THREE.Line,
      dir: THREE.Vector3,
      len: number
    ) => {
      const posAttr = line.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      arr[0] = startX;
      arr[1] = startY;
      arr[2] = startZ;
      arr[3] = startX + dir.x * len;
      arr[4] = startY + dir.y * len;
      arr[5] = startZ + dir.z * len;
      posAttr.needsUpdate = true;

      const distAttr = line.geometry.getAttribute(
        'lineDistance'
      ) as THREE.BufferAttribute;
      const distArr = distAttr.array as Float32Array;
      distArr[0] = 0;
      distArr[1] = len;
      distAttr.needsUpdate = true;
    };

    updateSegment(centerLine, aimDir, dist);

    if (impactDotRef.current) {
      impactDotRef.current.visible = Boolean(hit);
      if (hit) {
        impactDotRef.current.position.set(
          originX + aimDir.x * totalDist,
          originY + aimDir.y * totalDist,
          originZ + aimDir.z * totalDist
        );
      }
    }

    if (showConeLines && coneHalfAngle > 0 && leftConeLine && rightConeLine) {
      const castConeDist = (dir: THREE.Vector3): number => {
        if (dist <= 0.001) return 0;
        ray.origin.x = startX;
        ray.origin.y = startY;
        ray.origin.z = startZ;
        ray.dir.x = dir.x;
        ray.dir.y = dir.y;
        ray.dir.z = dir.z;
        const coneHit = world.castRay(
          ray,
          effectiveRange,
          true,
          undefined,
          undefined,
          undefined,
          body
        );
        return coneHit
          ? Math.min(coneHit.timeOfImpact, effectiveRange)
          : effectiveRange;
      };

      sideDirRef.current
        .copy(aimDir)
        .applyAxisAngle(upAxisRef.current, coneHalfAngle);
      updateSegment(leftConeLine, sideDirRef.current, castConeDist(sideDirRef.current));

      sideDirRef.current
        .copy(aimDir)
        .applyAxisAngle(upAxisRef.current, -coneHalfAngle);
      updateSegment(rightConeLine, sideDirRef.current, castConeDist(sideDirRef.current));
    }
  };

  useEffect(() => {
    if (!updateRef) return;
    updateRef.current = () => updateSightRef.current();
    return () => {
      updateRef.current = null;
    };
  }, [updateRef]);

  useFrame(() => {
    // When driven by usePlayerPhysics via updateRef, skip the child useFrame
    // so the sight always updates after player movement & camera in the same frame.
    if (updateRef) return;
    updateSightRef.current();
  });

  return (
    <group>
      <primitive object={centerLine} />
      {leftConeLine && <primitive object={leftConeLine} />}
      {rightConeLine && <primitive object={rightConeLine} />}
      <mesh ref={impactDotRef} visible={false}>
        <sphereGeometry args={[0.09, 6, 6]} />
        <meshBasicMaterial color={sight.color} transparent opacity={0.9} />
      </mesh>
    </group>
  );
}
import {
  useEffect,
  useMemo,
  useRef,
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
}

export function AimSight({
  weaponId,
  bodyRef,
  yawRef,
  pitchRef,
}: AimSightProps): ReactElement {
  const { rapier, world } = useRapier();
  const sight = getSightConfig(weaponId);

  const rayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const impactDotRef = useRef<THREE.Mesh | null>(null);
  const aimDirRef = useRef(new THREE.Vector3());
  const sideDirRef = useRef(new THREE.Vector3());
  const upAxisRef = useRef(new THREE.Vector3(0, 1, 0));

  const { centerLine, leftConeLine, rightConeLine } = useMemo(() => {
    const buildLine = (opacity: number) => {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(6);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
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
      leftConeLine: sight.spreadAngle ? buildLine(0.45) : null,
      rightConeLine: sight.spreadAngle ? buildLine(0.45) : null,
    };
  }, [sight]);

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

  useFrame(() => {
    const body = bodyRef.current;
    if (!body) return;

    if (!rayRef.current) {
      rayRef.current = new rapier.Ray(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: -1 }
      );
    }

    const pos = body.translation();
    const yaw = yawRef.current;
    const pitch = pitchRef.current;

    const aimDir = aimDirRef.current
      .set(
        -Math.sin(yaw) * Math.cos(pitch * 0.45),
        -Math.sin(pitch * 0.45) + 0.04,
        -Math.cos(yaw) * Math.cos(pitch * 0.45)
      )
      .normalize();

    const startX = pos.x + aimDir.x * 1.15;
    const startY = pos.y + 0.25;
    const startZ = pos.z + aimDir.z * 1.15;

    const ray = rayRef.current;
    ray.origin.x = startX;
    ray.origin.y = startY;
    ray.origin.z = startZ;
    ray.dir.x = aimDir.x;
    ray.dir.y = aimDir.y;
    ray.dir.z = aimDir.z;

    const hit = world.castRay(
      ray,
      sight.range,
      true,
      undefined,
      undefined,
      undefined,
      body
    );
    const dist = hit ? hit.timeOfImpact : sight.range;

    const updateSegment = (
      line: THREE.Line,
      dir: THREE.Vector3,
      len: number
    ) => {
      const attr = line.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      arr[0] = startX;
      arr[1] = startY;
      arr[2] = startZ;
      arr[3] = startX + dir.x * len;
      arr[4] = startY + dir.y * len;
      arr[5] = startZ + dir.z * len;
      attr.needsUpdate = true;
      line.computeLineDistances();
    };

    updateSegment(centerLine, aimDir, dist);

    if (impactDotRef.current) {
      impactDotRef.current.visible = Boolean(hit);
      if (hit) {
        impactDotRef.current.position.set(
          startX + aimDir.x * dist,
          startY + aimDir.y * dist,
          startZ + aimDir.z * dist
        );
      }
    }

    if (sight.spreadAngle && leftConeLine && rightConeLine) {
      sideDirRef.current
        .copy(aimDir)
        .applyAxisAngle(upAxisRef.current, sight.spreadAngle);
      updateSegment(leftConeLine, sideDirRef.current, dist);

      sideDirRef.current
        .copy(aimDir)
        .applyAxisAngle(upAxisRef.current, -sight.spreadAngle);
      updateSegment(rightConeLine, sideDirRef.current, dist);
    }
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
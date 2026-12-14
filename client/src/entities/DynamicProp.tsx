import { memo, useCallback, useEffect, useMemo } from 'react';
import {
  ConvexHullCollider,
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import type { SpawnedObject } from '../hooks/useSpawnedObjects';

interface DynamicPropProps {
  item: SpawnedObject;
  registerSyncedBody: (id: string, body: RapierRigidBody | null) => void;
}

interface RampCacheEntry {
  geom: THREE.BufferGeometry;
  vertices: Float32Array;
}

const SHARED_UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const rampCache = new Map<string, RampCacheEntry>();
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

function createRampGeometry(
  width: number,
  height: number,
  length: number
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hl = length * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(-hl, -hh);
  shape.lineTo(hl, -hh);
  shape.lineTo(hl, hh);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
  });

  geom.rotateY(-Math.PI / 2);
  geom.translate(hw, 0, 0);
  geom.computeVertexNormals();
  return geom;
}

function getRampData(size: number): RampCacheEntry {
  const key = `ramp:${size}`;
  let entry = rampCache.get(key);
  if (!entry) {
    const geom = createRampGeometry(size, size, size * 1.5);
    const posAttr = geom.getAttribute('position');
    const vertices = new Float32Array(posAttr.array);
    entry = { geom, vertices };
    rampCache.set(key, entry);
  }
  return entry;
}

function getPropMaterial(
  color: string,
  roughness: number
): THREE.MeshStandardMaterial {
  const key = `${color}:${roughness}`;
  let mat = materialCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness: 0.04,
    });
    materialCache.set(key, mat);
  }
  return mat;
}

export const DynamicProp = memo(function DynamicProp({
  item,
  registerSyncedBody,
}: DynamicPropProps) {
  const { id, shape, position, rotationY, color, density, size, isMovable } =
    item;

  const handleRef = useCallback(
    (rb: RapierRigidBody | null) => {
      if (isMovable) {
        registerSyncedBody(id, rb);
      }
    },
    [id, isMovable, registerSyncedBody]
  );

  useEffect(() => {
    return () => {
      if (isMovable) {
        registerSyncedBody(id, null);
      }
    };
  }, [id, isMovable, registerSyncedBody]);

  const wallW = size * 1.4;
  const wallH = size * 0.8;
  const wallD = 0.7;

  const bridgeW = size;
  const bridgeH = 0.45;
  const bridgeL = size * 1.65;

  const armLength = size * 1.25;
  const armThickness = size * 0.28;

  const rampData = useMemo(
    () => (shape === 'ramp' ? getRampData(size) : null),
    [shape, size]
  );

  const material = useMemo(
    () => getPropMaterial(color, shape === 'tetrapod' ? 0.45 : 0.4),
    [color, shape]
  );

  return (
    <RigidBody
      ref={handleRef}
      name="prop"
      type={isMovable ? 'dynamic' : 'fixed'}
      position={position}
      rotation={[0, rotationY, 0]}
      colliders={false}
      density={density}
      friction={0}
      restitution={0.1}
    >
      {shape === 'ramp' && rampData && (
        <>
          <ConvexHullCollider args={[rampData.vertices]} />
          <mesh
            geometry={rampData.geom}
            material={material}
            receiveShadow
          />
        </>
      )}

      {shape === 'wall' && (
        <>
          <CuboidCollider args={[wallW * 0.5, wallH * 0.5, wallD * 0.5]} />
          <mesh
            geometry={SHARED_UNIT_BOX}
            scale={[wallW, wallH, wallD]}
            material={material}
            receiveShadow
          />
        </>
      )}

      {shape === 'bridge' && (
        <>
          <CuboidCollider
            args={[bridgeW * 0.5, bridgeH * 0.5, bridgeL * 0.5]}
          />
          <mesh
            geometry={SHARED_UNIT_BOX}
            scale={[bridgeW, bridgeH, bridgeL]}
            material={material}
            receiveShadow
          />
        </>
      )}

      {shape === 'tetrapod' && (
        <>
          <CuboidCollider
            args={[armLength * 0.5, armThickness * 0.5, armThickness * 0.5]}
          />
          <CuboidCollider
            args={[armThickness * 0.5, armLength * 0.5, armThickness * 0.5]}
          />
          <CuboidCollider
            args={[armThickness * 0.5, armThickness * 0.5, armLength * 0.5]}
          />

          <group>
            <mesh
              geometry={SHARED_UNIT_BOX}
              scale={[armLength, armThickness, armThickness]}
              material={material}
              receiveShadow
            />
            <mesh
              geometry={SHARED_UNIT_BOX}
              scale={[armThickness, armLength, armThickness]}
              material={material}
              receiveShadow
            />
            <mesh
              geometry={SHARED_UNIT_BOX}
              scale={[armThickness, armThickness, armLength]}
              material={material}
              receiveShadow
            />
          </group>
        </>
      )}
    </RigidBody>
  );
});
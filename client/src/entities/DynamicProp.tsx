import { memo, useCallback, useMemo } from 'react';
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

function createRampGeometry(width: number, height: number, length: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hl = length * 0.5;

  // Low edge faces -Z (toward player), high edge faces +Z (away from player)
  const shape = new THREE.Shape();
  shape.moveTo(-hl, -hh);
  shape.lineTo(hl, -hh);
  shape.lineTo(hl, hh);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
  });

  // Align extrusion width along X and slope along Z
  geom.rotateY(-Math.PI / 2);
  geom.translate(hw, 0, 0);
  geom.computeVertexNormals();
  return geom;
}

export const DynamicProp = memo(function DynamicProp({
  item,
  registerSyncedBody,
}: DynamicPropProps) {
  const { id, shape, position, rotationY, color, density, size, isMovable } = item;

  const handleRef = useCallback(
    (rb: RapierRigidBody | null) => {
      if (isMovable) registerSyncedBody(id, rb);
    },
    [id, isMovable, registerSyncedBody]
  );

  // Dimensions tuned to the 3.6m maze walls and 1.2m-3.6m climb tiers
  const rampW = size;
  const rampH = size;
  const rampL = size * 1.5;

  const wallW = size * 1.4;
  const wallH = size * 0.8;
  const wallD = 0.7;

  const bridgeW = size;
  const bridgeH = 0.45;
  const bridgeL = size * 1.65;

  const armLength = size * 1.25;
  const armThickness = size * 0.28;

  const rampData = useMemo(() => {
    const geom = createRampGeometry(rampW, rampH, rampL);
    const posAttr = geom.getAttribute('position');
    const vertices = new Float32Array(posAttr.array);
    return { geom, vertices };
  }, [rampW, rampH, rampL]);

  return (
    <RigidBody
      ref={handleRef}
      name="prop"
      type={isMovable ? 'dynamic' : 'fixed'}
      position={position}
      rotation={[0, rotationY, 0]}
      colliders={false}
      density={density}
      friction={0.85}
      restitution={0.1}
    >
      {shape === 'ramp' && (
        <>
          <ConvexHullCollider args={[rampData.vertices]} />
          <mesh geometry={rampData.geom} castShadow receiveShadow>
            <meshStandardMaterial color={color} roughness={0.4} />
          </mesh>
        </>
      )}

      {shape === 'wall' && (
        <>
          <CuboidCollider args={[wallW * 0.5, wallH * 0.5, wallD * 0.5]} />
          <mesh castShadow receiveShadow>
            <boxGeometry args={[wallW, wallH, wallD]} />
            <meshStandardMaterial color={color} roughness={0.4} />
          </mesh>
        </>
      )}

      {shape === 'bridge' && (
        <>
          <CuboidCollider args={[bridgeW * 0.5, bridgeH * 0.5, bridgeL * 0.5]} />
          <mesh castShadow receiveShadow>
            <boxGeometry args={[bridgeW, bridgeH, bridgeL]} />
            <meshStandardMaterial color={color} roughness={0.4} />
          </mesh>
        </>
      )}

      {shape === 'tetrapod' && (
        <>
          {/* Compound 3D cross colliders (X, Y, Z beams) */}
          <CuboidCollider args={[armLength * 0.5, armThickness * 0.5, armThickness * 0.5]} />
          <CuboidCollider args={[armThickness * 0.5, armLength * 0.5, armThickness * 0.5]} />
          <CuboidCollider args={[armThickness * 0.5, armThickness * 0.5, armLength * 0.5]} />

          <group>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[armLength, armThickness, armThickness]} />
              <meshStandardMaterial color={color} roughness={0.45} />
            </mesh>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[armThickness, armLength, armThickness]} />
              <meshStandardMaterial color={color} roughness={0.45} />
            </mesh>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[armThickness, armThickness, armLength]} />
              <meshStandardMaterial color={color} roughness={0.45} />
            </mesh>
          </group>
        </>
      )}
    </RigidBody>
  );
});
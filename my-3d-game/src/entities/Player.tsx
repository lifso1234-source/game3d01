import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';

const SPEED = 9;
const JUMP_FORCE = 8;
const BULLET_SPEED = 32;
const MIN_ZOOM = 4;
const MAX_ZOOM = 35;

interface PlayerProps {
  onShoot: (
    position: [number, number, number],
    velocity: [number, number, number]
  ) => void;
}

export function Player({ onShoot }: PlayerProps) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const keys = useRef<Record<string, boolean>>({});
  const facingDir = useRef(new THREE.Vector3(0, 0, -1));

  // True ground state + jump lock to prevent apex double-jumps
  const isGrounded = useRef(false);
  const jumpQueued = useRef(false);

  const yaw = useRef(0);
  const pitch = useRef(0.5);
  const cameraDistance = useRef(12);
  const isDragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const cameraTarget = useRef(new THREE.Vector3());

  const { gl } = useThree();

  useEffect(() => {
    const canvas = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== canvas) return;
      isDragging.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging.current) return;
      const dx = e.clientX - lastPointer.current.x;
      const dy = e.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.clientX, y: e.clientY };

      yaw.current -= dx * 0.006;
      pitch.current = THREE.MathUtils.clamp(pitch.current + dy * 0.005, 0.12, 1.35);
    };

    const onPointerUp = () => {
      isDragging.current = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraDistance.current = THREE.MathUtils.clamp(
        cameraDistance.current + e.deltaY * 0.015,
        MIN_ZOOM,
        MAX_ZOOM
      );
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [gl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keys.current[e.code] = true;

      // Queue a jump only on fresh Space press (not key-hold repeat)
      if (e.code === 'Space' && !e.repeat) {
        jumpQueued.current = true;
      }

      if (e.code === 'KeyE' && !e.repeat && bodyRef.current) {
        const pos = bodyRef.current.translation();
        const dir = facingDir.current;

        onShoot(
          [pos.x + dir.x * 1.2, pos.y, pos.z + dir.z * 1.2],
          [dir.x * BULLET_SPEED, 0, dir.z * BULLET_SPEED]
        );
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
      if (e.code === 'Space') {
        jumpQueued.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onShoot]);

  useFrame((state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    let forwardInput = 0;
    let rightInput = 0;
    if (keys.current['KeyW'] || keys.current['ArrowUp']) forwardInput += 1;
    if (keys.current['KeyS'] || keys.current['ArrowDown']) forwardInput -= 1;
    if (keys.current['KeyD'] || keys.current['ArrowRight']) rightInput += 1;
    if (keys.current['KeyA'] || keys.current['ArrowLeft']) rightInput -= 1;

    const forward = new THREE.Vector3(-Math.sin(yaw.current), 0, -Math.cos(yaw.current));
    const right = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current));

    const moveDir = new THREE.Vector3()
      .addScaledVector(forward, forwardInput)
      .addScaledVector(right, rightInput)
      .normalize();

    if (moveDir.lengthSq() > 0) {
      facingDir.current.copy(moveDir);
    }

    if (meshRef.current) {
      meshRef.current.rotation.y = Math.atan2(facingDir.current.x, facingDir.current.z);
    }

    const vel = body.linvel();
    let nextY = vel.y;

    // Only allow jump when physically touching a floor/top surface
    if (jumpQueued.current && isGrounded.current) {
      nextY = JUMP_FORCE;
      isGrounded.current = false;
      jumpQueued.current = false;
    }

    body.setLinvel({ x: moveDir.x * SPEED, y: nextY, z: moveDir.z * SPEED }, true);

    const pos = body.translation();
    if (pos.y < -6) {
      body.setTranslation({ x: 0, y: 2, z: 0 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      isGrounded.current = false;
      return;
    }

    const horizDist = Math.cos(pitch.current) * cameraDistance.current;
    const vertDist = Math.sin(pitch.current) * cameraDistance.current;

    cameraTarget.current.set(
      pos.x + Math.sin(yaw.current) * horizDist,
      pos.y + vertDist,
      pos.z + Math.cos(yaw.current) * horizDist
    );

    state.camera.position.lerp(cameraTarget.current, 1 - Math.exp(-12 * delta));
    state.camera.lookAt(pos.x, pos.y + 0.6, pos.z);
  });

  return (
    <RigidBody
      ref={bodyRef}
      name="player"
      position={[-1, 2, 0]}
      enabledRotations={[false, false, false]}
      onCollisionEnter={({ other, manifold }) => {
        if (other.rigidBodyObject?.name === 'bullet') return;
        // Check contact normal so brushing side walls doesn't reset jump
        const normal = manifold.normal();
        if (Math.abs(normal.y) > 0.5) {
          isGrounded.current = true;
        }
      }}
    >
      <mesh ref={meshRef} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.3} />

        <mesh position={[0, 0.15, 0.48]}>
          <boxGeometry args={[0.55, 0.22, 0.12]} />
          <meshStandardMaterial color="#facc15" emissive="#eab308" emissiveIntensity={0.5} />
        </mesh>
      </mesh>
    </RigidBody>
  );
}
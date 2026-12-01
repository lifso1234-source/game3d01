import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { MobileInputState } from '../ui/MobileControls';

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
  mobileInputRef: MutableRefObject<MobileInputState>;
  registerMobileActions: (actions: { jump: () => void; shoot: () => void }) => void;
}

export function Player({
  onShoot,
  mobileInputRef,
  registerMobileActions,
}: PlayerProps) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const keys = useRef<Record<string, boolean>>({});
  const facingDir = useRef(new THREE.Vector3(0, 0, -1));

  const isGrounded = useRef(false);
  const jumpQueued = useRef(false);

  const yaw = useRef(0);
  const pitch = useRef(0.5);
  const cameraDistance = useRef(12);
  const lookPointerId = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const pinchStartDist = useRef<number | null>(null);
  const cameraTarget = useRef(new THREE.Vector3());

  const { gl } = useThree();

  const fireBullet = useCallback(() => {
    if (!bodyRef.current) return;
    const pos = bodyRef.current.translation();
    const dir = facingDir.current;

    onShoot(
      [pos.x + dir.x * 1.2, pos.y, pos.z + dir.z * 1.2],
      [dir.x * BULLET_SPEED, 0, dir.z * BULLET_SPEED]
    );
  }, [onShoot]);

  const queueJump = useCallback(() => {
    jumpQueued.current = true;
  }, []);

  // Expose jump & shoot callbacks to MobileControls
  useEffect(() => {
    registerMobileActions({ jump: queueJump, shoot: fireBullet });
  }, [registerMobileActions, queueJump, fireBullet]);

  // 1. Multi-touch drag orbit, mouse wheel zoom, and two-finger pinch zoom
  useEffect(() => {
    const canvas = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== canvas || lookPointerId.current !== null) return;
      lookPointerId.current = e.pointerId;
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (lookPointerId.current !== e.pointerId) return;
      const dx = e.clientX - lastPointer.current.x;
      const dy = e.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.clientX, y: e.clientY };

      yaw.current -= dx * 0.0065;
      pitch.current = THREE.MathUtils.clamp(pitch.current + dy * 0.0055, 0.12, 1.35);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (lookPointerId.current === e.pointerId) {
        lookPointerId.current = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraDistance.current = THREE.MathUtils.clamp(
        cameraDistance.current + e.deltaY * 0.015,
        MIN_ZOOM,
        MAX_ZOOM
      );
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        if (pinchStartDist.current !== null) {
          const delta = pinchStartDist.current - dist;
          cameraDistance.current = THREE.MathUtils.clamp(
            cameraDistance.current + delta * 0.04,
            MIN_ZOOM,
            MAX_ZOOM
          );
        }
        pinchStartDist.current = dist;
      }
    };

    const onTouchEnd = () => {
      pinchStartDist.current = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });
    canvas.addEventListener('touchend', onTouchEnd);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [gl]);

  // 2. Desktop Keyboard Controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      if (e.code === 'Space' && !e.repeat) queueJump();
      if (e.code === 'KeyE' && !e.repeat) fireBullet();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
      if (e.code === 'Space') jumpQueued.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [queueJump, fireBullet]);

  useFrame((state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    // Combine keyboard WASD and mobile analog joystick inputs
    let forwardInput = mobileInputRef.current.moveY;
    let rightInput = mobileInputRef.current.moveX;

    if (keys.current['KeyW'] || keys.current['ArrowUp']) forwardInput += 1;
    if (keys.current['KeyS'] || keys.current['ArrowDown']) forwardInput -= 1;
    if (keys.current['KeyD'] || keys.current['ArrowRight']) rightInput += 1;
    if (keys.current['KeyA'] || keys.current['ArrowLeft']) rightInput -= 1;

    const forward = new THREE.Vector3(-Math.sin(yaw.current), 0, -Math.cos(yaw.current));
    const right = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current));

    const moveDir = new THREE.Vector3()
      .addScaledVector(forward, forwardInput)
      .addScaledVector(right, rightInput);

    if (moveDir.length() > 1) {
      moveDir.normalize();
    }

    if (moveDir.lengthSq() > 0.001) {
      facingDir.current.copy(moveDir).normalize();
    }

    if (meshRef.current) {
      meshRef.current.rotation.y = Math.atan2(facingDir.current.x, facingDir.current.z);
    }

    const vel = body.linvel();
    let nextY = vel.y;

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
      position={[0, 2, 0]}
      enabledRotations={[false, false, false]}
      onCollisionEnter={({ other, manifold }) => {
        if (other.rigidBodyObject?.name === 'bullet') return;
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
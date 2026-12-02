import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { MobileInputState } from '../ui/MobileControls';
import type { WeaponConfig } from '../types/weapon';
import { WeaponModel } from './WeaponModel';
import { socket } from '../network/socket';

const MOVE_SPEED = 9.5;
const TURN_SPEED = 2.6;
const JUMP_FORCE = 8;
const FOLLOW_DISTANCE = 11;
const FOLLOW_HEIGHT = 6;

export interface ProjectileSpawn {
  position: [number, number, number];
  velocity: [number, number, number];
}

interface PlayerProps {
  activeWeapon: WeaponConfig;
  onConsumeAmmo: () => boolean;
  onReload: () => void;
  onSelectWeapon: (weaponId: number) => void;
  onShoot: (weaponId: number, projectiles: ProjectileSpawn[], cooldownMs: number) => void;
  mobileInputRef: MutableRefObject<MobileInputState>;
  registerMobileActions: (actions: { jump: () => void; shoot: () => void }) => void;
  playerTransformRef: MutableRefObject<{
    position: [number, number, number];
    direction: [number, number, number];
  }>;
}

export function Player({
  activeWeapon,
  onConsumeAmmo,
  onReload,
  onSelectWeapon,
  onShoot,
  mobileInputRef,
  registerMobileActions,
  playerTransformRef
}: PlayerProps) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const keys = useRef<Record<string, boolean>>({});

  const heading = useRef(0);
  const facingDir = useRef(new THREE.Vector3(0, 0, -1));

  const isGrounded = useRef(false);
  const jumpQueued = useRef(false);
  const nextAllowedShotTime = useRef(0);
  const lastNetSync = useRef(0);

  const cameraTargetPos = useRef(new THREE.Vector3());
  const cameraLookTarget = useRef(new THREE.Vector3());

  const fireWeapon = useCallback(() => {
    if (!bodyRef.current) return;

    const now = performance.now();
    // 1. Check cooldown FIRST
    if (now < nextAllowedShotTime.current) return;

    // 2. Lock cooldown immediately before consuming ammo
    nextAllowedShotTime.current = now + activeWeapon.cooldown;

    if (!onConsumeAmmo()) {
      nextAllowedShotTime.current = 0; // Reset lock if out of ammo
      return;
    }

    const pos = bodyRef.current.translation();
    const dir = facingDir.current;
    const spawnOrigin: [number, number, number] = [
      pos.x + dir.x * 2.2,
      pos.y + 0.15,
      pos.z + dir.z * 2.2,
    ];

    const projectiles: ProjectileSpawn[] = [];

    if (activeWeapon.id === 1) {
      const speed = 34;
      projectiles.push({
        position: spawnOrigin,
        velocity: [dir.x * speed, 0, dir.z * speed],
      });
    } else if (activeWeapon.id === 2) {
      const speed = 28;
      const spreadAngles = [-0.22, -0.11, 0, 0.11, 0.22];
      const baseAngle = Math.atan2(dir.x, dir.z);

      for (const offset of spreadAngles) {
        const angle = baseAngle + offset;
        projectiles.push({
          position: spawnOrigin,
          velocity: [Math.sin(angle) * speed, 0, Math.cos(angle) * speed],
        });
      }
    } else {
      const speed = 24;
      projectiles.push({
        position: spawnOrigin,
        velocity: [dir.x * speed, 0, dir.z * speed],
      });
    }

    onShoot(activeWeapon.id, projectiles, activeWeapon.cooldown);
  }, [activeWeapon, onConsumeAmmo, onShoot]);

  const queueJump = useCallback(() => {
    jumpQueued.current = true;
  }, []);

  useEffect(() => {
    registerMobileActions({ jump: queueJump, shoot: fireWeapon });
  }, [registerMobileActions, queueJump, fireWeapon]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      if (e.code === 'Space' && !e.repeat) queueJump();
      if (e.code === 'KeyE' && !e.repeat) fireWeapon();
      if (e.code === 'KeyR' && !e.repeat) onReload();
      if (e.code === 'Digit1') onSelectWeapon(1);
      if (e.code === 'Digit2') onSelectWeapon(2);
      if (e.code === 'Digit3') onSelectWeapon(3);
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
  }, [queueJump, fireWeapon, onReload, onSelectWeapon]);

  useFrame((state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    let throttle = mobileInputRef.current.moveY;
    let turnInput = mobileInputRef.current.moveX;

    if (keys.current['KeyW'] || keys.current['ArrowUp']) throttle += 1;
    if (keys.current['KeyS'] || keys.current['ArrowDown']) throttle -= 1;
    if (keys.current['KeyD'] || keys.current['ArrowRight']) turnInput += 1;
    if (keys.current['KeyA'] || keys.current['ArrowLeft']) turnInput -= 1;

    throttle = THREE.MathUtils.clamp(throttle, -1, 1);
    turnInput = THREE.MathUtils.clamp(turnInput, -1, 1);

    heading.current -= turnInput * TURN_SPEED * delta;
    facingDir.current.set(-Math.sin(heading.current), 0, -Math.cos(heading.current)).normalize();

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

    body.setLinvel(
      {
        x: facingDir.current.x * throttle * MOVE_SPEED,
        y: nextY,
        z: facingDir.current.z * throttle * MOVE_SPEED,
      },
      true
    );

    const pos = body.translation();
    playerTransformRef.current = {
      position: [pos.x, pos.y, pos.z],
      direction: [facingDir.current.x, 0, facingDir.current.z],
    };

    if (pos.y < -6) {
      body.setTranslation({ x: 0, y: 2, z: 0 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      isGrounded.current = false;
      return;
    }

    cameraTargetPos.current.set(
      pos.x - facingDir.current.x * FOLLOW_DISTANCE,
      pos.y + FOLLOW_HEIGHT,
      pos.z - facingDir.current.z * FOLLOW_DISTANCE
    );

    cameraLookTarget.current.set(
      pos.x + facingDir.current.x * 3,
      pos.y + 0.8,
      pos.z + facingDir.current.z * 3
    );

    state.camera.position.lerp(cameraTargetPos.current, 1 - Math.exp(-8 * delta));
    state.camera.lookAt(cameraLookTarget.current);

    const now = performance.now();
    if (now - lastNetSync.current > 50) {
      lastNetSync.current = now;
      socket.emit('player:move', {
        position: [pos.x, pos.y, pos.z],
        rotationY: meshRef.current ? meshRef.current.rotation.y : 0,
      });
    }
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

        <WeaponModel weaponId={activeWeapon.id} />
      </mesh>
    </RigidBody>
  );
}
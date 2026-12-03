import {
  useCallback,
  useEffect,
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
import { useThirdPersonCamera } from '../hooks/useThirdPersonCamera';
import type { MobileInputState } from '../ui/MobileControls';
import type { WeaponConfig } from '../types/weapon';
import { socket } from '../network/socket';

export interface ProjectileSpawn {
  position: [number, number, number];
  velocity: [number, number, number];
}

interface PlayerProps {
  activeWeapon: WeaponConfig;
  onConsumeAmmo: () => boolean;
  onReload: () => void;
  onSelectWeapon: (weaponId: number) => void;
  onShoot: (
    weaponId: number,
    projectiles: ProjectileSpawn[],
    cooldownMs: number
  ) => void;
  mobileInputRef: MutableRefObject<MobileInputState>;
  registerMobileActions: (actions: { jump: () => void; shoot: () => void }) => void;
  playerTransformRef: MutableRefObject<{
    position: [number, number, number];
    direction: [number, number, number];
  }>;
}

const MOVE_SPEED = 9.5;
const JUMP_FORCE = 8.5;

export function Player({
  activeWeapon,
  onConsumeAmmo,
  onReload,
  onSelectWeapon,
  onShoot,
  mobileInputRef,
  registerMobileActions,
  playerTransformRef,
}: PlayerProps): ReactElement {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const meshRef = useRef<THREE.Group | null>(null);
  const keys = useRef<Record<string, boolean>>({});
  const isGrounded = useRef(false);
  const jumpQueued = useRef(false);
  const facingDir = useRef(new THREE.Vector3(0, 0, -1));
  const lastShotTime = useRef(0);
  const lastNetSync = useRef(0);

  const { updateCamera } = useThirdPersonCamera();

  const triggerJump = useCallback(() => {
    if (isGrounded.current) {
      jumpQueued.current = true;
    }
  }, []);

  const triggerShoot = useCallback(() => {
    const body = bodyRef.current;
    if (!body) return;

    const now = performance.now();
    if (now - lastShotTime.current < activeWeapon.cooldown) return;
    if (!onConsumeAmmo()) return;

    lastShotTime.current = now;

    const pos = body.translation();
    const dir = facingDir.current.clone().normalize();
    const muzzleOrigin = new THREE.Vector3(pos.x, pos.y + 0.15, pos.z).addScaledVector(
      dir,
      1.05
    );

    const projectiles: ProjectileSpawn[] = [];

    if (activeWeapon.id === 2) {
      // Shotgun: 5-pellet horizontal spread
      const pelletSpeed = 34;
      const spreadAngles = [-0.14, -0.07, 0, 0.07, 0.14];
      for (const angle of spreadAngles) {
        const pelletDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        projectiles.push({
          position: [muzzleOrigin.x, muzzleOrigin.y, muzzleOrigin.z],
          velocity: [
            pelletDir.x * pelletSpeed,
            0.6,
            pelletDir.z * pelletSpeed,
          ],
        });
      }
    } else if (activeWeapon.id === 3) {
      // Bazooka: heavy rocket
      const rocketSpeed = 24;
      projectiles.push({
        position: [muzzleOrigin.x, muzzleOrigin.y + 0.05, muzzleOrigin.z],
        velocity: [dir.x * rocketSpeed, 1.2, dir.z * rocketSpeed],
      });
    } else {
      // Pistol: fast single shot
      const bulletSpeed = 42;
      projectiles.push({
        position: [muzzleOrigin.x, muzzleOrigin.y, muzzleOrigin.z],
        velocity: [dir.x * bulletSpeed, 0.3, dir.z * bulletSpeed],
      });
    }

    onShoot(activeWeapon.id, projectiles, activeWeapon.cooldown);
  }, [activeWeapon, onConsumeAmmo, onShoot]);

  useEffect(() => {
    registerMobileActions({
      jump: triggerJump,
      shoot: triggerShoot,
    });
  }, [registerMobileActions, triggerJump, triggerShoot]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keys.current[e.code] = true;

      if (e.code === 'Space') {
        e.preventDefault();
        triggerJump();
      } else if (e.code === 'KeyF' || e.code === 'Enter') {
        triggerShoot();
      } else if (e.code === 'KeyR') {
        onReload();
      } else if (e.code === 'Digit1') {
        onSelectWeapon(1);
      } else if (e.code === 'Digit2') {
        onSelectWeapon(2);
      } else if (e.code === 'Digit3') {
        onSelectWeapon(3);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onReload, onSelectWeapon, triggerJump, triggerShoot]);

  const knockbackVel = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    const onHp = ({
      socketId,
      knockback,
    }: {
      socketId: string;
      hp: number;
      knockback?: [number, number, number];
    }) => {
      if (socketId === socket.id && knockback) {
        knockbackVel.current.set(knockback[0], knockback[1], knockback[2]);
      }
    };

    const onKilled = ({
      victimId,
      spawnPosition,
    }: {
      victimId: string;
      spawnPosition?: [number, number, number];
      knockback?: [number, number, number];
    }) => {
      if (victimId !== socket.id) return;

      const target = spawnPosition ?? [0, 2, 0];
      knockbackVel.current.set(0, 0, 0);
      jumpQueued.current = false;

      if (bodyRef.current) {
        bodyRef.current.setTranslation(
          { x: target[0], y: target[1], z: target[2] },
          true
        );
        bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
        bodyRef.current.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }

      socket.emit('player:move', {
        position: target,
        velocity: [0, 0, 0],
        rotationY: 0,
      });
    };

    socket.on('player:hp', onHp);
    socket.on('player:killed', onKilled);
    return () => {
      socket.off('player:hp', onHp);
      socket.off('player:killed', onKilled);
    };
  }, []);

  useFrame((_state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    const pos = body.translation();

    // Respawn if fallen out of bounds
    if (pos.y < -6) {
      body.setTranslation({ x: 0, y: 2, z: 0 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      isGrounded.current = false;
      return;
    }

    // 1. Update fair third-person camera (pitch clamp & wall occlusion) and get aim vectors
    const { yaw, forwardX, forwardZ } = updateCamera(pos, body);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // 2. Gather forward/back (throttle) and left/right (strafe) inputs
    let forwardInput = mobileInputRef.current.moveY;
    let strafeInput = mobileInputRef.current.moveX;

    if (keys.current['KeyW'] || keys.current['ArrowUp']) forwardInput += 1;
    if (keys.current['KeyS'] || keys.current['ArrowDown']) forwardInput -= 1;
    if (keys.current['KeyD'] || keys.current['ArrowRight']) strafeInput += 1;
    if (keys.current['KeyA'] || keys.current['ArrowLeft']) strafeInput -= 1;

    // Normalize diagonal input so diagonal movement isn't 1.41x faster
    const moveVec = new THREE.Vector2(strafeInput, forwardInput);
    if (moveVec.length() > 1) {
      moveVec.normalize();
    }

    const moveX = forwardX * moveVec.y + rightX * moveVec.x;
    const moveZ = forwardZ * moveVec.y + rightZ * moveVec.x;

    // 3. Orient player mesh and facingDir toward camera aim direction
    facingDir.current.set(forwardX, 0, forwardZ).normalize();
    const targetRotY = Math.atan2(facingDir.current.x, facingDir.current.z);
    if (meshRef.current) {
      meshRef.current.rotation.y = targetRotY;
    }

    const vel = body.linvel();
    let nextY = vel.y;

    if (jumpQueued.current && isGrounded.current) {
      nextY = JUMP_FORCE;
      isGrounded.current = false;
      jumpQueued.current = false;
    }

    // Apply upward knockback pop if hit
    if (knockbackVel.current.y > 0.1) {
      nextY = Math.max(nextY, knockbackVel.current.y);
      isGrounded.current = false;
      knockbackVel.current.y = 0;
    }

    body.setLinvel(
      {
        x: moveX * MOVE_SPEED + knockbackVel.current.x,
        y: nextY,
        z: moveZ * MOVE_SPEED + knockbackVel.current.z,
      },
      true
    );

    // Smoothly decay horizontal knockback impulse
    knockbackVel.current.x *= Math.exp(-10 * delta);
    knockbackVel.current.z *= Math.exp(-10 * delta);

    // 5. Sync transform ref for shooting & building in front of player
    playerTransformRef.current = {
      position: [pos.x, pos.y, pos.z],
      direction: [facingDir.current.x, 0, facingDir.current.z],
    };

    // 6. Broadcast position and aim rotation to other players at ~25Hz
    const now = performance.now();
    if (now - lastNetSync.current > 40) {
      lastNetSync.current = now;
      const currentVel = body.linvel();
      socket.emit('player:move', {
        position: [pos.x, pos.y, pos.z],
        velocity: [currentVel.x, currentVel.y, currentVel.z],
        rotationY: targetRotY,
      });
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      name="local-player"
      position={[0, 2, 0]}
      colliders={false}
      enabledRotations={[false, false, false]}
      friction={0.2}
      restitution={0}
      onCollisionEnter={() => {
        if (bodyRef.current && Math.abs(bodyRef.current.linvel().y) < 0.5) {
          isGrounded.current = true;
        }
      }}
    >
      <CuboidCollider args={[0.5, 0.5, 0.5]} />

      <group ref={meshRef}>
        {/* Player body cube */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#38bdf8" roughness={0.35} />
        </mesh>

        {/* Visor / Eyes facing +Z in local mesh space */}
        <mesh position={[0, 0.2, 0.51]}>
          <boxGeometry args={[0.62, 0.18, 0.04]} />
          <meshStandardMaterial color="#0f172a" roughness={0.2} />
        </mesh>

        {/* Weapon barrel */}
        <mesh position={[0.32, 0.08, 0.68]} castShadow>
          <boxGeometry
            args={
              activeWeapon.id === 3
                ? [0.22, 0.22, 0.85]
                : activeWeapon.id === 2
                  ? [0.18, 0.16, 0.68]
                  : [0.12, 0.12, 0.52]
            }
          />
          <meshStandardMaterial
            color={
              activeWeapon.id === 3
                ? '#ef4444'
                : activeWeapon.id === 2
                  ? '#f59e0b'
                  : '#94a3b8'
            }
            metalness={0.6}
            roughness={0.3}
          />
        </mesh>
      </group>
    </RigidBody>
  );
}
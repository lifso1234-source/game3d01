import {
  memo,
  useCallback,
  useEffect,
  useRef,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import type { WeaponConfig } from '../types/weapon';
import type { PotionId } from '../types/potion';
import type { MobileInputState } from '../ui/MobileControls';
import { socket } from '../network/socket';
import { WeaponModel } from './WeaponModel';
import { AimSight } from './AimSight';
import { usePlayerInput } from '../hooks/usePlayerInput';
import {
  useWeaponFire,
  type LaserBeamSpawn,
  type ProjectileSpawn,
} from '../hooks/useWeaponFire';
import { usePlayerPhysics } from '../hooks/usePlayerPhysics';

export type { ProjectileSpawn, LaserBeamSpawn };

const JUMP_BUFFER_MS = 130;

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
  onLaserFire?: (beam: LaserBeamSpawn) => void;
  onEmptyFire?: (weaponId: number) => void;
  emptyShakeUntilRef?: MutableRefObject<number>;
  mobileInputRef: MutableRefObject<MobileInputState>;
  mobileLookDeltaRef?: MutableRefObject<{ dx: number; dy: number }>;
  registerMobileActions: (actions: {
    jump: () => void;
    shoot: () => void;
  }) => void;
  playerTransformRef: MutableRefObject<{
    position: [number, number, number];
    direction: [number, number, number];
  }>;
  spawnClampRef?: MutableRefObject<
    ((maxDist: number, halfDepth: number) => number | null) | null
  >;
  equippedWeaponIds?: number[];
  activePotionRef?: MutableRefObject<{ id: PotionId; activeUntil: number }>;
  onUsePotion?: () => void;
}

function PlayerComponent({
  activeWeapon,
  onConsumeAmmo,
  onReload,
  onSelectWeapon,
  onShoot,
  onLaserFire,
  onEmptyFire,
  emptyShakeUntilRef,
  mobileInputRef,
  mobileLookDeltaRef,
  registerMobileActions,
  playerTransformRef,
  spawnClampRef,
  equippedWeaponIds,
  activePotionRef,
  onUsePotion,
}: PlayerProps): ReactElement {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const bodyMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const visorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const isGrounded = useRef(true);
  const jumpQueued = useRef(false);
  const jumpBufferUntilRef = useRef(0);
  const knockbackVel = useRef(new THREE.Vector3(0, 0, 0));
  const lastNetSync = useRef(0);
  const voidDeathSentAt = useRef(0);
  const aimSightUpdateRef = useRef<(() => void) | null>(null);

  const { gl } = useThree();

  const triggerJump = useCallback(() => {
    const until = performance.now() + JUMP_BUFFER_MS;
    jumpBufferUntilRef.current = until;
    if (isGrounded.current) {
      jumpQueued.current = true;
    }
  }, []);

  const markGrounded = useCallback(() => {
    isGrounded.current = true;
    if (performance.now() <= jumpBufferUntilRef.current) {
      jumpQueued.current = true;
    }
  }, []);

  const { keysPressed, yawRef, pitchRef } = usePlayerInput({
    domElement: gl.domElement,
    equippedWeaponIds,
    onTriggerJump: triggerJump,
    onFireWeapon: () => fireWeaponRef.current(),
    onReload,
    onSelectWeapon,
    onUsePotion,
  });

  useFrame(() => {
    const activePotion = activePotionRef?.current;
    const isInvisible =
      activePotion?.id === 'invisibility' &&
      performance.now() < activePotion.activeUntil;
    const targetOpacity = isInvisible ? 0.25 : 1;
    if (bodyMatRef.current && bodyMatRef.current.opacity !== targetOpacity) {
      bodyMatRef.current.transparent = isInvisible;
      bodyMatRef.current.opacity = targetOpacity;
      bodyMatRef.current.needsUpdate = true;
    }
    if (visorMatRef.current && visorMatRef.current.opacity !== targetOpacity) {
      visorMatRef.current.transparent = isInvisible;
      visorMatRef.current.opacity = targetOpacity;
      visorMatRef.current.needsUpdate = true;
    }

    const delta = mobileLookDeltaRef?.current;
    if (!delta || (delta.dx === 0 && delta.dy === 0)) return;

    yawRef.current -= delta.dx * 0.0055;
    pitchRef.current = Math.max(
      -1.53,
      Math.min(1.53, pitchRef.current + delta.dy * 0.0045)
    );
    delta.dx = 0;
    delta.dy = 0;
  });

  const fireWeapon = useWeaponFire({
    bodyRef,
    yawRef,
    pitchRef,
    activeWeapon,
    emptyShakeUntilRef,
    onEmptyFire,
    onConsumeAmmo,
    onShoot,
    onLaserFire,
  });

  const fireWeaponRef = useRef(fireWeapon);
  useEffect(() => {
    fireWeaponRef.current = fireWeapon;
  }, [fireWeapon]);

  usePlayerPhysics({
    bodyRef,
    meshGroupRef,
    keysPressed,
    yawRef,
    pitchRef,
    isGrounded,
    jumpQueued,
    knockbackVel,
    lastNetSync,
    voidDeathSentAt,
    mobileInputRef,
    playerTransformRef,
    spawnClampRef,
    emptyShakeUntilRef,
    aimSightUpdateRef,
    activePotionRef,
    onFireWeapon: fireWeapon,
  });

  useEffect(() => {
    registerMobileActions({
      jump: triggerJump,
      shoot: fireWeapon,
    });
  }, [registerMobileActions, triggerJump, fireWeapon]);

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
    }) => {
      if (victimId !== socket.id) return;

      const target: [number, number, number] = spawnPosition ?? [0, 2, 0];
      knockbackVel.current.set(0, 0, 0);
      jumpQueued.current = false;
      jumpBufferUntilRef.current = 0;
      voidDeathSentAt.current = 0;

      if (bodyRef.current) {
        bodyRef.current.setTranslation(
          { x: target[0], y: target[1], z: target[2] },
          true
        );
        bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
        bodyRef.current.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }

      lastNetSync.current = performance.now();
      socket.emit('player:move', {
        position: target,
        velocity: [0, 0, 0],
        rotationY: yawRef.current,
      });
    };

    socket.on('player:hp', onHp);
    socket.on('player:killed', onKilled);
    return () => {
      socket.off('player:hp', onHp);
      socket.off('player:killed', onKilled);
    };
  }, [yawRef]);

  return (
    <>
      <AimSight
        weaponId={activeWeapon.id}
        bodyRef={bodyRef}
        yawRef={yawRef}
        pitchRef={pitchRef}
        updateRef={aimSightUpdateRef}
      />
      <RigidBody
        ref={bodyRef}
        name="local-player"
        type="dynamic"
        position={[0, 2, 0]}
        enabledRotations={[false, false, false]}
        linearDamping={0}
        friction={0}
        colliders={false}
        onCollisionEnter={markGrounded}
      >
        <CuboidCollider args={[0.45, 0.5, 0.45]} />
        <group ref={meshGroupRef}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.9, 1, 0.9]} />
            <meshStandardMaterial
              ref={bodyMatRef}
              color="#38bdf8"
              roughness={0.35}
            />
          </mesh>
          <mesh position={[0, 0.2, -0.46]}>
            <boxGeometry args={[0.55, 0.2, 0.06]} />
            <meshStandardMaterial
              ref={visorMatRef}
              color="#f8fafc"
              emissive="#38bdf8"
              emissiveIntensity={0.6}
            />
          </mesh>
          <WeaponModel design={activeWeapon.design} />
        </group>
      </RigidBody>
    </>
  );
}

export const Player = memo(PlayerComponent);
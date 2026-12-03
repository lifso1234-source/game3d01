import {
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
  useRapier,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import type { WeaponConfig } from '../types/weapon';
import type { MobileInputState } from '../ui/MobileControls';
import { socket } from '../network/socket';
import { WeaponModel } from './WeaponModel';

export interface ProjectileSpawn {
  position: [number, number, number];
  velocity: [number, number, number];
}

export interface LaserBeamSpawn {
  start: [number, number, number];
  end: [number, number, number];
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
  onLaserFire?: (beam: LaserBeamSpawn) => void;
  mobileInputRef: MutableRefObject<MobileInputState>;
  registerMobileActions: (actions: {
    jump: () => void;
    shoot: () => void;
  }) => void;
  playerTransformRef: MutableRefObject<{
    position: [number, number, number];
    direction: [number, number, number];
  }>;
  equippedWeaponIds?: number[];
}

const MOVE_SPEED = 9.5;
const JUMP_FORCE = 8.2;
const NET_SYNC_INTERVAL_MS = 40;

export function Player({
  activeWeapon,
  onConsumeAmmo,
  onReload,
  onSelectWeapon,
  onShoot,
  onLaserFire,
  mobileInputRef,
  registerMobileActions,
  playerTransformRef,
  equippedWeaponIds,
}: PlayerProps): ReactElement {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);

  const keysPressed = useRef<Set<string>>(new Set());
  const isGrounded = useRef(true);
  const jumpQueued = useRef(false);

  const yawRef = useRef(0);
  const pitchRef = useRef(0.28);
  const isDraggingLook = useRef(false);
  const activeLookPointerId = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });

  const lastShotAt = useRef(0);
  const lastNetSync = useRef(0);
  const knockbackVel = useRef(new THREE.Vector3(0, 0, 0));

  // Reusable math vectors (zero per-frame allocations)
  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const camTarget = useRef(new THREE.Vector3());
  const camOffset = useRef(new THREE.Vector3());
  const upAxis = useRef(new THREE.Vector3(0, 1, 0));

  const { camera, gl } = useThree();
  const { rapier, world } = useRapier();

  const triggerJump = useCallback(() => {
    if (isGrounded.current) {
      jumpQueued.current = true;
    }
  }, []);

  const fireWeapon = useCallback(() => {
    const body = bodyRef.current;
    if (!body) return;

    const now = performance.now();
    if (now - lastShotAt.current < activeWeapon.cooldown) return;
    if (!onConsumeAmmo()) return;

    lastShotAt.current = now;

    const pos = body.translation();
    const yaw = yawRef.current;
    const pitch = pitchRef.current;

    const aimDir = new THREE.Vector3(
      -Math.sin(yaw) * Math.cos(pitch * 0.45),
      -Math.sin(pitch * 0.45) + 0.04,
      -Math.cos(yaw) * Math.cos(pitch * 0.45)
    ).normalize();

    const muzzle = new THREE.Vector3(
      pos.x + aimDir.x * 1.15,
      pos.y + 0.25,
      pos.z + aimDir.z * 1.15
    );

    // Laser (id === 6): instant hitscan raycast + fixed animated beam line
    if (activeWeapon.id === 6) {
      const maxRange = 90;
      const ray = new rapier.Ray(
        { x: muzzle.x, y: muzzle.y, z: muzzle.z },
        { x: aimDir.x, y: aimDir.y, z: aimDir.z }
      );

      const hit = world.castRay(
        ray,
        maxRange,
        true,
        undefined,
        undefined,
        undefined,
        body
      );

      let endPoint: [number, number, number] = [
        muzzle.x + aimDir.x * maxRange,
        muzzle.y + aimDir.y * maxRange,
        muzzle.z + aimDir.z * maxRange,
      ];

      if (hit) {
        const hitDist = hit.timeOfImpact;
        endPoint = [
          muzzle.x + aimDir.x * hitDist,
          muzzle.y + aimDir.y * hitDist,
          muzzle.z + aimDir.z * hitDist,
        ];

        const hitRb = hit.collider.parent();
        const userData = hitRb?.userData as { socketId?: string } | undefined;

        if (userData?.socketId && userData.socketId !== socket.id) {
          const horizLen = Math.hypot(aimDir.x, aimDir.z) || 1;
          socket.emit('player:hit', {
            targetSocketId: userData.socketId,
            weaponId: 6,
            knockbackDir: [aimDir.x / horizLen, aimDir.z / horizLen],
          });
        } else if (hitRb && hitRb.isDynamic()) {
          hitRb.wakeUp();
          hitRb.applyImpulse(
            {
              x: aimDir.x * 9,
              y: Math.max(0.15, aimDir.y) * 4.5,
              z: aimDir.z * 9,
            },
            true
          );
        }
      }

      onLaserFire?.({
        start: [muzzle.x, muzzle.y, muzzle.z],
        end: endPoint,
      });
      onShoot(activeWeapon.id, [], activeWeapon.cooldown);
      return;
    }

    const batch: ProjectileSpawn[] = [];

    if (activeWeapon.id === 2) {
      // Shotgun: 5-pellet spread
      const spreadAngles = [-0.22, -0.11, 0, 0.11, 0.22];
      const speed = 36;
      for (const angle of spreadAngles) {
        const dir = aimDir.clone().applyAxisAngle(upAxis.current, angle);
        batch.push({
          position: [muzzle.x, muzzle.y, muzzle.z],
          velocity: [dir.x * speed, dir.y * speed, dir.z * speed],
        });
      }
    } else if (activeWeapon.id === 3) {
      // Bazooka: heavy rocket
      const speed = 28;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [aimDir.x * speed, aimDir.y * speed, aimDir.z * speed],
      });
    } else if (activeWeapon.id === 4) {
      // SMG: rapid fire with slight recoil spread
      const jitter = (Math.random() - 0.5) * 0.08;
      const dir = aimDir.clone().applyAxisAngle(upAxis.current, jitter);
      const speed = 48;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [dir.x * speed, dir.y * speed, dir.z * speed],
      });
    } else if (activeWeapon.id === 5) {
      // Sniper: ultra-fast high-damage shot
      const speed = 85;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [aimDir.x * speed, aimDir.y * speed, aimDir.z * speed],
      });
    } else {
      // Pistol (id === 1): balanced semi-auto
      const speed = 42;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [aimDir.x * speed, aimDir.y * speed, aimDir.z * speed],
      });
    }

    onShoot(activeWeapon.id, batch, activeWeapon.cooldown);
  }, [activeWeapon, onConsumeAmmo, onLaserFire, onShoot, rapier, world]);

  // Register mobile Shoot/Jump button callbacks
  useEffect(() => {
    registerMobileActions({
      jump: triggerJump,
      shoot: fireWeapon,
    });
  }, [registerMobileActions, triggerJump, fireWeapon]);

  // Listen for knockback on hits and instant spawn teleport on death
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
  }, []);

  // Keyboard (E to shoot, Space to jump, R to reload, 1-3 weapons) & multi-touch-safe camera rotation
  useEffect(() => {
    const slots =
      equippedWeaponIds && equippedWeaponIds.length === 3
        ? equippedWeaponIds
        : [1, 2, 3];

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      keysPressed.current.add(e.code);

      if (e.code === 'Space') {
        triggerJump();
      } else if (e.code === 'KeyE') {
        fireWeapon();
      } else if (e.code === 'KeyR') {
        onReload();
      } else if (e.code === 'Digit1') {
        onSelectWeapon(slots[0]);
      } else if (e.code === 'Digit2') {
        onSelectWeapon(slots[1]);
      } else if (e.code === 'Digit3') {
        onSelectWeapon(slots[2]);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed.current.delete(e.code);
    };

    const dom = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      // Ignore secondary touches if a camera look finger is already active
      if (activeLookPointerId.current !== null) return;
      activeLookPointerId.current = e.pointerId;
      isDraggingLook.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      // Only process movement from the exact pointer that started the camera drag
      if (
        !isDraggingLook.current ||
        e.pointerId !== activeLookPointerId.current
      ) {
        return;
      }

      const dx = e.clientX - lastPointer.current.x;
      const dy = e.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.clientX, y: e.clientY };

      yawRef.current -= dx * 0.0055;
      pitchRef.current = Math.max(
        -0.35,
        Math.min(1.05, pitchRef.current + dy * 0.0045)
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== activeLookPointerId.current) return;
      activeLookPointerId.current = null;
      isDraggingLook.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [gl.domElement, equippedWeaponIds, fireWeapon, onReload, onSelectWeapon, triggerJump]);

  useFrame((_state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    const dt = Math.min(delta, 0.05);
    const keys = keysPressed.current;
    const yaw = yawRef.current;

    // Continuous fire while holding E
    if (keys.has('KeyE')) {
      fireWeapon();
    }

    // Horizontal forward & right vectors derived from camera yaw
    forwardVec.current.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    rightVec.current.set(Math.cos(yaw), 0, -Math.sin(yaw));

    let inputForward = mobileInputRef.current.moveY;
    let inputRight = mobileInputRef.current.moveX;

    if (keys.has('KeyW') || keys.has('ArrowUp')) inputForward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inputForward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inputRight += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inputRight -= 1;

    const inputLen = Math.hypot(inputForward, inputRight);
    if (inputLen > 1) {
      inputForward /= inputLen;
      inputRight /= inputLen;
    }

    const moveX =
      forwardVec.current.x * inputForward + rightVec.current.x * inputRight;
    const moveZ =
      forwardVec.current.z * inputForward + rightVec.current.z * inputRight;

    const vel = body.linvel();
    let nextY = vel.y;

    if (Math.abs(vel.y) < 0.05) {
      isGrounded.current = true;
    }

    if (jumpQueued.current && isGrounded.current) {
      nextY = JUMP_FORCE;
      isGrounded.current = false;
      jumpQueued.current = false;
    }

    if (knockbackVel.current.y > 0.1) {
      nextY = Math.max(nextY, knockbackVel.current.y);
      isGrounded.current = false;
      knockbackVel.current.y = 0;
    }

    const finalVx = moveX * MOVE_SPEED + knockbackVel.current.x;
    const finalVz = moveZ * MOVE_SPEED + knockbackVel.current.z;

    body.setLinvel(
      {
        x: finalVx,
        y: nextY,
        z: finalVz,
      },
      true
    );

    // Smoothly decay horizontal knockback impulse
    const decay = Math.exp(-10 * dt);
    knockbackVel.current.x *= decay;
    knockbackVel.current.z *= decay;

    // Rotate player visual mesh to face camera yaw
    if (meshGroupRef.current) {
      meshGroupRef.current.rotation.y = yaw;
    }

    const pos = body.translation();

    // Update shared transform ref for Tactical Build spawning
    playerTransformRef.current = {
      position: [pos.x, pos.y, pos.z],
      direction: [forwardVec.current.x, 0, forwardVec.current.z],
    };

    // Third-person camera follow
    const camDist = 8.5;
    const horizontalDist = camDist * Math.cos(pitchRef.current);
    const verticalOffset = 2.2 + camDist * Math.sin(pitchRef.current);

    camOffset.current.set(
      Math.sin(yaw) * horizontalDist,
      verticalOffset,
      Math.cos(yaw) * horizontalDist
    );

    camTarget.current.set(pos.x, pos.y + 0.9, pos.z);
    camera.position.lerp(camTarget.current.clone().add(camOffset.current), 0.25);
    camera.lookAt(camTarget.current);

    // Broadcast movement & velocity at 25Hz (every 40ms)
    const now = performance.now();
    if (now - lastNetSync.current >= NET_SYNC_INTERVAL_MS) {
      lastNetSync.current = now;
      socket.emit('player:move', {
        position: [
          Number(pos.x.toFixed(3)),
          Number(pos.y.toFixed(3)),
          Number(pos.z.toFixed(3)),
        ],
        velocity: [
          Number(finalVx.toFixed(2)),
          Number(nextY.toFixed(2)),
          Number(finalVz.toFixed(2)),
        ],
        rotationY: Number(yaw.toFixed(3)),
      });
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      name="local-player"
      type="dynamic"
      position={[0, 2, 0]}
      enabledRotations={[false, false, false]}
      linearDamping={0}
      friction={0}
      colliders={false}
      onCollisionEnter={() => {
        isGrounded.current = true;
      }}
    >
      <CuboidCollider args={[0.45, 0.5, 0.45]} />
      <group ref={meshGroupRef}>
        {/* Player body */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.9, 1, 0.9]} />
          <meshStandardMaterial color="#38bdf8" roughness={0.35} />
        </mesh>
        {/* Front visor */}
        <mesh position={[0, 0.2, -0.46]}>
          <boxGeometry args={[0.55, 0.2, 0.06]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive="#38bdf8"
            emissiveIntensity={0.6}
          />
        </mesh>
        {/* Equipped 3D weapon */}
        <WeaponModel design={activeWeapon.design} />
      </group>
    </RigidBody>
  );
}
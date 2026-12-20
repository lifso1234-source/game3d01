import { useCallback, useRef, type MutableRefObject } from 'react';
import { useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { WeaponConfig } from '../types/weapon';
import { socket } from '../network/socket';

export interface ProjectileSpawn {
  position: [number, number, number];
  velocity: [number, number, number];
}

export interface LaserBeamSpawn {
  start: [number, number, number];
  end: [number, number, number];
}

interface UseWeaponFireParams {
  bodyRef: { current: RapierRigidBody | null };
  yawRef: { current: number };
  pitchRef: { current: number };
  activeWeapon: WeaponConfig;
  emptyShakeUntilRef?: MutableRefObject<number>;
  onEmptyFire?: (weaponId: number) => void;
  onConsumeAmmo: () => boolean;
  onShoot: (
    weaponId: number,
    projectiles: ProjectileSpawn[],
    cooldownMs: number
  ) => void;
  onLaserFire?: (beam: LaserBeamSpawn) => void;
}

const SHOTGUN_SPREAD = [-0.22, -0.11, 0, 0.11, 0.22];
const EMPTY_SHAKE_MS = 240;

export function useWeaponFire({
  bodyRef,
  yawRef,
  pitchRef,
  activeWeapon,
  emptyShakeUntilRef,
  onEmptyFire,
  onConsumeAmmo,
  onShoot,
  onLaserFire,
}: UseWeaponFireParams): () => void {
  const { rapier, world } = useRapier();

  const lastShotAt = useRef(0);
  const aimDirVec = useRef(new THREE.Vector3());
  const spreadDirVec = useRef(new THREE.Vector3());
  const muzzleVec = useRef(new THREE.Vector3());
  const upAxis = useRef(new THREE.Vector3(0, 1, 0));
  const laserRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);

  return useCallback(() => {
    const body = bodyRef.current;
    if (!body) return;

    const now = performance.now();
    if (now - lastShotAt.current < activeWeapon.cooldown) return;
    if (!onConsumeAmmo()) {
      if (emptyShakeUntilRef) {
        emptyShakeUntilRef.current = Math.max(
          emptyShakeUntilRef.current,
          now + EMPTY_SHAKE_MS
        );
      }
      onEmptyFire?.(activeWeapon.id);
      return;
    }

    lastShotAt.current = now;

    const pos = body.translation();
    const yaw = yawRef.current;
    const pitch = pitchRef.current;

    const aimDir = aimDirVec.current
      .set(
        -Math.sin(yaw) * Math.cos(pitch * 0.45),
        -Math.sin(pitch * 0.45) + 0.04,
        -Math.cos(yaw) * Math.cos(pitch * 0.45)
      )
      .normalize();

    const muzzle = muzzleVec.current.set(
      pos.x + aimDir.x * 1.15,
      pos.y + 0.25 + aimDir.y * 1.15,
      pos.z + aimDir.z * 1.15
    );

    if (activeWeapon.id === 6) {
      const maxRange = 90;
      if (!laserRayRef.current) {
        laserRayRef.current = new rapier.Ray(
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: -1 }
        );
      }

      const ray = laserRayRef.current;
      ray.origin.x = muzzle.x;
      ray.origin.y = muzzle.y;
      ray.origin.z = muzzle.z;
      ray.dir.x = aimDir.x;
      ray.dir.y = aimDir.y;
      ray.dir.z = aimDir.z;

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
      const speed = 36;
      for (const angle of SHOTGUN_SPREAD) {
        const dir = spreadDirVec.current
          .copy(aimDir)
          .applyAxisAngle(upAxis.current, angle);
        batch.push({
          position: [muzzle.x, muzzle.y, muzzle.z],
          velocity: [dir.x * speed, dir.y * speed, dir.z * speed],
        });
      }
    } else if (activeWeapon.id === 3) {
      const speed = 28;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [aimDir.x * speed, aimDir.y * speed, aimDir.z * speed],
      });
    } else if (activeWeapon.id === 4) {
      const jitter = (Math.random() - 0.5) * 0.08;
      const dir = spreadDirVec.current
        .copy(aimDir)
        .applyAxisAngle(upAxis.current, jitter);
      const speed = 48;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [dir.x * speed, dir.y * speed, dir.z * speed],
      });
    } else if (activeWeapon.id === 5) {
      const speed = 85;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [aimDir.x * speed, aimDir.y * speed, aimDir.z * speed],
      });
    } else {
      const speed = 42;
      batch.push({
        position: [muzzle.x, muzzle.y, muzzle.z],
        velocity: [aimDir.x * speed, aimDir.y * speed, aimDir.z * speed],
      });
    }

    onShoot(activeWeapon.id, batch, activeWeapon.cooldown);
  }, [
    activeWeapon,
    bodyRef,
    emptyShakeUntilRef,
    onConsumeAmmo,
    onEmptyFire,
    onLaserFire,
    onShoot,
    pitchRef,
    rapier,
    world,
    yawRef,
  ]);
}
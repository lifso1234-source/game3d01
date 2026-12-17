import { useEffect, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { MobileInputState } from '../ui/MobileControls';
import { socket } from '../network/socket';

interface UsePlayerPhysicsParams {
  bodyRef: { current: RapierRigidBody | null };
  meshGroupRef: { current: THREE.Group | null };
  keysPressed: { current: Set<string> };
  yawRef: { current: number };
  pitchRef: { current: number };
  isGrounded: { current: boolean };
  jumpQueued: { current: boolean };
  knockbackVel: { current: THREE.Vector3 };
  lastNetSync: { current: number };
  voidDeathSentAt: { current: number };
  mobileInputRef: { current: MobileInputState };
  playerTransformRef: {
    current: {
      position: [number, number, number];
      direction: [number, number, number];
    };
  };
  spawnClampRef?: {
    current: ((maxDist: number, halfDepth: number) => number | null) | null;
  };
  emptyShakeUntilRef?: MutableRefObject<number>;
  onFireWeapon: () => void;
}

const MOVE_SPEED = 9.5;
const JUMP_FORCE = 9.6;
const CAM_DIST = 8.5;
const NET_SYNC_INTERVAL_MS = 40;
const EMPTY_SHAKE_MS = 170;
const COYOTE_TIME_MS = 90;

export function usePlayerPhysics({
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
  onFireWeapon,
}: UsePlayerPhysicsParams): void {
  const { camera } = useThree();
  const { rapier, world } = useRapier();

  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const camTarget = useRef(new THREE.Vector3());
  const camOffset = useRef(new THREE.Vector3());
  const groundRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const spawnRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const ledgeProbeRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const lastGroundedAtRef = useRef(0);
  const stepProbeRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);

  useEffect(() => {
    if (!spawnClampRef) return;

    spawnClampRef.current = (
      maxDist: number,
      halfDepth: number
    ): number | null => {
      const body = bodyRef.current;
      if (!body) return maxDist;

      if (!spawnRayRef.current) {
        spawnRayRef.current = new rapier.Ray(
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: -1 }
        );
      }

      const pos = body.translation();
      const yaw = yawRef.current;
      const ray = spawnRayRef.current;
      ray.origin.x = pos.x;
      ray.origin.y = pos.y;
      ray.origin.z = pos.z;
      ray.dir.x = -Math.sin(yaw);
      ray.dir.y = 0;
      ray.dir.z = -Math.cos(yaw);

      const hit = world.castRay(
        ray,
        maxDist + halfDepth,
        true,
        undefined,
        undefined,
        undefined,
        body
      );

      if (!hit) return maxDist;

      const clampedDist = hit.timeOfImpact - halfDepth - 0.05;
      if (clampedDist < 0.55 + halfDepth) return null;

      return clampedDist;
    };

    return () => {
      spawnClampRef.current = null;
    };
  }, [bodyRef, rapier, spawnClampRef, world, yawRef]);

  useFrame((_state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    const dt = Math.min(delta, 0.05);
    const now = performance.now();
    const keys = keysPressed.current;
    const yaw = yawRef.current;

    if (keys.has('KeyE')) {
      onFireWeapon();
    }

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

    const pos = body.translation();
    const vel = body.linvel();
    let nextY = vel.y;

    if (vel.y <= 0.2) {
      if (!groundRayRef.current) {
        groundRayRef.current = new rapier.Ray(
          { x: 0, y: 0, z: 0 },
          { x: 0, y: -1, z: 0 }
        );
      }

      const gRay = groundRayRef.current;
      gRay.origin.x = pos.x;
      gRay.origin.y = pos.y;
      gRay.origin.z = pos.z;

      const groundHit = world.castRay(
        gRay,
        0.72,
        true,
        undefined,
        undefined,
        undefined,
        body
      );
      const groundedNow = groundHit !== null;
      if (groundedNow) {
        lastGroundedAtRef.current = now;
      }
      isGrounded.current =
        groundedNow || now - lastGroundedAtRef.current <= COYOTE_TIME_MS;
    }

    if (jumpQueued.current && isGrounded.current) {
      nextY = JUMP_FORCE;
      isGrounded.current = false;
      jumpQueued.current = false;
      lastGroundedAtRef.current = 0;
    } else if (
      !isGrounded.current &&
      vel.y < -0.5 &&
      (moveX !== 0 || moveZ !== 0)
    ) {
      if (!ledgeProbeRayRef.current) {
        ledgeProbeRayRef.current = new rapier.Ray(
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: -1 }
        );
      }

      const len = Math.hypot(moveX, moveZ) || 1;
      const dirX = moveX / len;
      const dirZ = moveZ / len;
      const probe = ledgeProbeRayRef.current;

      probe.origin.x = pos.x;
      probe.origin.y = pos.y - 0.35;
      probe.origin.z = pos.z;
      probe.dir.x = dirX;
      probe.dir.y = 0;
      probe.dir.z = dirZ;
      const lowHit = world.castRay(
        probe,
        0.75,
        true,
        undefined,
        undefined,
        undefined,
        body
      );

      probe.origin.y = pos.y + 0.55;
      const highHit = world.castRay(
        probe,
        0.75,
        true,
        undefined,
        undefined,
        undefined,
        body
      );

      if (lowHit !== null && highHit === null) {
        nextY = Math.max(nextY, 5.2);
      }
    }

    const horizSpeedSq = moveX * moveX + moveZ * moveZ;
    if (!jumpQueued.current && horizSpeedSq > 0.0001 && vel.y <= 2.5) {
      if (!stepProbeRayRef.current) {
        stepProbeRayRef.current = new rapier.Ray(
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: -1 }
        );
      }

      const invLen = 1 / Math.sqrt(horizSpeedSq);
      const dirX = moveX * invLen;
      const dirZ = moveZ * invLen;
      const probe = stepProbeRayRef.current;

      // Check ankle/step lip ahead; if blocked low but clear above, scale lift by step clearance.
      probe.origin.x = pos.x;
      probe.origin.y = pos.y - 0.35;
      probe.origin.z = pos.z;
      probe.dir.x = dirX;
      probe.dir.y = 0;
      probe.dir.z = dirZ;

      const lowHit = world.castRay(
        probe,
        0.72,
        true,
        undefined,
        undefined,
        undefined,
        body
      );

      if (lowHit !== null) {
        const maxStepHeight = 0.62
        const probeSteps = 3;
        let clearHeight: number | null = null;

        for (let i = 1; i <= probeSteps; i++) {
          const hOffset = (maxStepHeight * i) / probeSteps;
          probe.origin.y = pos.y - 0.35 + hOffset;
          const upperHit = world.castRay(
            probe,
            0.72,
            true,
            undefined,
            undefined,
            undefined,
            body
          );
          if (upperHit === null) {
            clearHeight = hOffset;
            break;
          }
        }

        if (clearHeight !== null) {
          // Gravity in App.tsx is 15; v = sqrt(2 * g * h) lifts cleanly to step height.
          const requiredVy = Math.min(8.5, Math.sqrt(2 * 15 * (clearHeight + 0.12)));
          nextY = Math.max(nextY, requiredVy);
          isGrounded.current = false;
        }
      }
    }

    if (knockbackVel.current.y > 0.1) {
      nextY = Math.max(nextY, knockbackVel.current.y);
      isGrounded.current = false;
      knockbackVel.current.y = 0;
    }

    const finalVx = moveX * MOVE_SPEED + knockbackVel.current.x;
    const finalVz = moveZ * MOVE_SPEED + knockbackVel.current.z;

    body.setLinvel({ x: finalVx, y: nextY, z: finalVz }, true);

    const decay = Math.exp(-10 * dt);
    knockbackVel.current.x *= decay;
    knockbackVel.current.z *= decay;

    if (meshGroupRef.current) {
      meshGroupRef.current.rotation.y = yaw;
    }

    if (pos.y < -15) {
      if (now - voidDeathSentAt.current > 1000) {
        voidDeathSentAt.current = now;
        socket.emit('player:move', {
          position: [pos.x, pos.y, pos.z],
          velocity: [0, 0, 0],
          rotationY: yaw,
        });
      }
      return;
    }

    const pt = playerTransformRef.current;
    pt.position[0] = pos.x;
    pt.position[1] = pos.y;
    pt.position[2] = pos.z;
    pt.direction[0] = forwardVec.current.x;
    pt.direction[1] = 0;
    pt.direction[2] = forwardVec.current.z;

    const horizontalDist = CAM_DIST * Math.cos(pitchRef.current);
    const verticalOffset = 2.2 + CAM_DIST * Math.sin(pitchRef.current);

    camOffset.current.set(
      Math.sin(yaw) * horizontalDist,
      verticalOffset,
      Math.cos(yaw) * horizontalDist
    );

    camTarget.current.set(pos.x, pos.y + 0.9, pos.z);
    const camAlpha = 1 - Math.exp(-15 * dt);
    const desiredX = camTarget.current.x + camOffset.current.x;
    const desiredY = camTarget.current.y + camOffset.current.y;
    const desiredZ = camTarget.current.z + camOffset.current.z;
    camera.position.x += (desiredX - camera.position.x) * camAlpha;
    camera.position.y += (desiredY - camera.position.y) * camAlpha;
    camera.position.z += (desiredZ - camera.position.z) * camAlpha;
    camera.lookAt(camTarget.current);

    const shakeLeft = emptyShakeUntilRef
      ? Math.max(0, emptyShakeUntilRef.current - now)
      : 0;
    if (shakeLeft > 0) {
      const amp = 0.06 * Math.min(1, shakeLeft / EMPTY_SHAKE_MS);
      camera.position.x += Math.sin(now * 0.09) * amp;
      camera.position.y += Math.cos(now * 0.11) * amp * 0.7;
    }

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
}
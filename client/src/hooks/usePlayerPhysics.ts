import { useEffect, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { MobileInputState } from '../ui/MobileControls';
import type { PotionId } from '../types/potion';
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
  aimSightUpdateRef?: MutableRefObject<(() => void) | null>;
  activePotionRef?: MutableRefObject<{ id: PotionId; activeUntil: number }>;
  onFireWeapon: () => void;
}

const MOVE_SPEED = 9.5;
const JUMP_FORCE = 9.6;
const CAM_DIST = 8.5;
const CAM_MIN_DIST = 0.65;
const CAM_WALL_PADDING = 0.5;
const CAM_GROUND_PADDING = 0.45;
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
  aimSightUpdateRef,
  activePotionRef,
  onFireWeapon,
}: UsePlayerPhysicsParams): void {
  const { camera } = useThree();
  const { rapier, world } = useRapier();

  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const camTarget = useRef(new THREE.Vector3());
  const camLookAt = useRef(new THREE.Vector3());
  const camOffset = useRef(new THREE.Vector3());
  const groundRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const camRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const camGroundRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const currentCamDistRef = useRef(CAM_DIST);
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

    const activePotion = activePotionRef?.current;
    const isPotionActive = Boolean(
      activePotion && now < activePotion.activeUntil
    );
    const jumpForce =
      isPotionActive && activePotion?.id === 'jump'
        ? JUMP_FORCE * 1.45
        : JUMP_FORCE;
    const moveSpeed =
      isPotionActive && activePotion?.id === 'speed'
        ? MOVE_SPEED * 1.4
        : MOVE_SPEED;

    if (jumpQueued.current && isGrounded.current) {
      nextY = jumpForce;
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

    const finalVx = moveX * moveSpeed + knockbackVel.current.x;
    const finalVz = moveZ * moveSpeed + knockbackVel.current.z;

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

    const pitch = pitchRef.current;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const backX = Math.sin(yaw);
    const backZ = Math.cos(yaw);

    // Smoothly keep a comfortable rear distance when looking up instead of
    // collapsing under the player, and fade the vertical shoulder bias near vertical pitch.
    const lookUpT = pitch < 0 ? Math.min(1, -pitch / 1.53) : 0;
    const rawHoriz = CAM_DIST * cosP;
    const desiredHoriz =
      pitch < 0
        ? THREE.MathUtils.lerp(rawHoriz, 2.4, lookUpT * lookUpT)
        : rawHoriz;
    const desiredYOffset = CAM_DIST * sinP + 1.6 * cosP;

    camTarget.current.set(pos.x, pos.y + 0.9, pos.z);
    const camOrigin = camTarget.current;
    const unclampedDesiredY = camOrigin.y + desiredYOffset;
    const minFloorY = pos.y > -0.5 ? CAM_GROUND_PADDING : -Infinity;
    const desiredY = Math.max(unclampedDesiredY, minFloorY);

    camOffset.current.set(
      backX * desiredHoriz,
      desiredY - camOrigin.y,
      backZ * desiredHoriz
    );

    const targetDist = camOffset.current.length();
    const dirX = targetDist > 0.0001 ? camOffset.current.x / targetDist : backX;
    const dirY = targetDist > 0.0001 ? camOffset.current.y / targetDist : 0;
    const dirZ = targetDist > 0.0001 ? camOffset.current.z / targetDist : backZ;

    if (!camRayRef.current) {
      camRayRef.current = new rapier.Ray(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 }
      );
    }

    const camRay = camRayRef.current;
    camRay.origin.x = camOrigin.x;
    camRay.origin.y = camOrigin.y;
    camRay.origin.z = camOrigin.z;
    camRay.dir.x = dirX;
    camRay.dir.y = dirY;
    camRay.dir.z = dirZ;

    const camHit = world.castRayAndGetNormal(
      camRay,
      targetDist,
      true,
      undefined,
      undefined,
      undefined,
      body
    );

    // Ignore upward-facing floor hits for horizontal pull-in so grazing the
    // ground while starting to look up never causes a sudden zoom glitch.
    const isWallHit = camHit !== null && camHit.normal.y <= 0.7;
    const hitDist = isWallHit ? camHit.timeOfImpact : targetDist;

    const maxSafeDist = isWallHit
      ? Math.max(CAM_MIN_DIST, hitDist - 0.12)
      : targetDist;
    const allowedDist = isWallHit
      ? Math.max(
          CAM_MIN_DIST,
          Math.min(targetDist, hitDist - CAM_WALL_PADDING)
        )
      : targetDist;

    if (allowedDist < currentCamDistRef.current) {
      // Ease rapidly inside the padding zone, but hard-clamp before the surface.
      const inAlpha = 1 - Math.exp(-32 * dt);
      currentCamDistRef.current +=
        (allowedDist - currentCamDistRef.current) * inAlpha;
      if (currentCamDistRef.current > maxSafeDist) {
        currentCamDistRef.current = maxSafeDist;
      }
    } else {
      // Smoothly pull back out when the obstruction clears.
      const outAlpha = 1 - Math.exp(-10 * dt);
      currentCamDistRef.current +=
        (allowedDist - currentCamDistRef.current) * outAlpha;
    }

    const finalX = camOrigin.x + dirX * currentCamDistRef.current;
    let finalY = Math.max(camOrigin.y + dirY * currentCamDistRef.current, minFloorY);
    const finalZ = camOrigin.z + dirZ * currentCamDistRef.current;

    // When below target height, also clamp above any floor/platform beneath the camera.
    let floorStopY = minFloorY;
    if (finalY < camOrigin.y) {
      if (!camGroundRayRef.current) {
        camGroundRayRef.current = new rapier.Ray(
          { x: 0, y: 0, z: 0 },
          { x: 0, y: -1, z: 0 }
        );
      }

      const camGroundRay = camGroundRayRef.current;
      camGroundRay.origin.x = finalX;
      camGroundRay.origin.y = camOrigin.y;
      camGroundRay.origin.z = finalZ;

      const checkDist = camOrigin.y - finalY + CAM_GROUND_PADDING;
      const camFloorHit = world.castRay(
        camGroundRay,
        checkDist,
        true,
        undefined,
        undefined,
        undefined,
        body
      );

      if (camFloorHit !== null) {
        const hitFloorY = camGroundRay.origin.y - camFloorHit.timeOfImpact + CAM_GROUND_PADDING;
        if (hitFloorY > floorStopY) {
          floorStopY = hitFloorY;
        }
        if (finalY < floorStopY) {
          finalY = floorStopY;
        }
      }
    }

    // Only tilt look-at upward by the excess pitch stopped by the ground so
    // looking straight -> up has zero jump or whip while keeping the player visible.
    camLookAt.current.copy(camOrigin);
    if (pitch < 0 && Number.isFinite(floorStopY) && unclampedDesiredY < floorStopY) {
      const groundExcess = floorStopY - unclampedDesiredY;
      const camHorizDist = Math.max(
        0.5,
        Math.hypot(camOrigin.x - finalX, camOrigin.z - finalZ)
      );
      const baseAngle = Math.atan2(camOrigin.y - finalY, camHorizDist);
      const playerTopAngle = Math.atan2(pos.y + 0.5 - finalY, camHorizDist);
      const maxLookUpAngle = Math.max(baseAngle, playerTopAngle + 0.34);
      const distFactor = THREE.MathUtils.clamp(
        (currentCamDistRef.current - CAM_MIN_DIST) / 2.0,
        0,
        1
      );
      const extraAngle = groundExcess * 0.08 * distFactor;
      const finalAngle = Math.min(maxLookUpAngle, baseAngle + extraAngle);
      camLookAt.current.y = finalY + Math.tan(finalAngle) * camHorizDist;
    }

    camera.position.set(finalX, finalY, finalZ);
    camera.lookAt(camLookAt.current);

    aimSightUpdateRef?.current?.();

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
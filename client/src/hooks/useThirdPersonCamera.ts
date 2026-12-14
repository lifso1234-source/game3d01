import { useEffect, useRef, type MutableRefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';

const MIN_PITCH = 0.2;
const MAX_PITCH = 0.72;
const CAMERA_DISTANCE = 7.5;
const SHOULDER_OFFSET = 0.65;
const ROTATE_SPEED = 0.0055;
const EMPTY_SHAKE_MS = 240;

export function useThirdPersonCamera(
  emptyShakeUntilRef?: MutableRefObject<number>
) {
  const { camera, gl } = useThree();
  const { rapier, world } = useRapier();

  const yawRef = useRef(0);
  const pitchRef = useRef(0.38);
  const dragTouchIdRef = useRef<number | null>(null);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const isMouseDraggingRef = useRef(false);

  const pivotVec = useRef(new THREE.Vector3());
  const offsetVec = useRef(new THREE.Vector3());
  const dirVec = useRef(new THREE.Vector3());
  const finalCamVec = useRef(new THREE.Vector3());
  const lookVec = useRef(new THREE.Vector3());
  const rayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);

  useEffect(() => {
    const dom = gl.domElement;

    const onTouchStart = (e: TouchEvent) => {
      if (dragTouchIdRef.current !== null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.clientX < 160 && t.clientY > window.innerHeight - 180) continue;
        dragTouchIdRef.current = t.identifier;
        lastPosRef.current = { x: t.clientX, y: t.clientY };
        break;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (dragTouchIdRef.current === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === dragTouchIdRef.current) {
          const dx = t.clientX - lastPosRef.current.x;
          const dy = t.clientY - lastPosRef.current.y;
          lastPosRef.current = { x: t.clientX, y: t.clientY };

          yawRef.current -= dx * ROTATE_SPEED;
          pitchRef.current = THREE.MathUtils.clamp(
            pitchRef.current + dy * ROTATE_SPEED,
            MIN_PITCH,
            MAX_PITCH
          );
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === dragTouchIdRef.current) {
          dragTouchIdRef.current = null;
        }
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      isMouseDraggingRef.current = true;
      lastPosRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === dom) {
        yawRef.current -= e.movementX * ROTATE_SPEED * 0.7;
        pitchRef.current = THREE.MathUtils.clamp(
          pitchRef.current + e.movementY * ROTATE_SPEED * 0.7,
          MIN_PITCH,
          MAX_PITCH
        );
        return;
      }
      if (!isMouseDraggingRef.current) return;
      const dx = e.clientX - lastPosRef.current.x;
      const dy = e.clientY - lastPosRef.current.y;
      lastPosRef.current = { x: e.clientX, y: e.clientY };

      yawRef.current -= dx * ROTATE_SPEED;
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current + dy * ROTATE_SPEED,
        MIN_PITCH,
        MAX_PITCH
      );
    };

    const onMouseUp = () => {
      isMouseDraggingRef.current = false;
    };

    dom.addEventListener('touchstart', onTouchStart, { passive: true });
    dom.addEventListener('touchmove', onTouchMove, { passive: true });
    dom.addEventListener('touchend', onTouchEnd);
    dom.addEventListener('touchcancel', onTouchEnd);
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      dom.removeEventListener('touchstart', onTouchStart);
      dom.removeEventListener('touchmove', onTouchMove);
      dom.removeEventListener('touchend', onTouchEnd);
      dom.removeEventListener('touchcancel', onTouchEnd);
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [gl]);

  const updateCamera = (
    playerPos: { x: number; y: number; z: number },
    excludeBody?: RapierRigidBody | null
  ) => {
    const yaw = yawRef.current;
    const pitch = pitchRef.current;

    const rightX = Math.cos(yaw) * SHOULDER_OFFSET;
    const rightZ = -Math.sin(yaw) * SHOULDER_OFFSET;

    pivotVec.current.set(
      playerPos.x + rightX,
      playerPos.y + 0.65,
      playerPos.z + rightZ
    );

    const horizontalDist = Math.cos(pitch) * CAMERA_DISTANCE;
    const verticalDist = Math.sin(pitch) * CAMERA_DISTANCE;

    offsetVec.current.set(
      Math.sin(yaw) * horizontalDist,
      verticalDist,
      Math.cos(yaw) * horizontalDist
    );

    dirVec.current.copy(offsetVec.current).normalize();

    if (!rayRef.current) {
      rayRef.current = new rapier.Ray(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 }
      );
    }
    rayRef.current.origin.x = pivotVec.current.x;
    rayRef.current.origin.y = pivotVec.current.y;
    rayRef.current.origin.z = pivotVec.current.z;
    rayRef.current.dir.x = dirVec.current.x;
    rayRef.current.dir.y = dirVec.current.y;
    rayRef.current.dir.z = dirVec.current.z;

    const hit = world.castRay(
      rayRef.current,
      CAMERA_DISTANCE,
      true,
      undefined,
      undefined,
      undefined,
      excludeBody ?? undefined
    );

    const safeDistance =
      hit && hit.timeOfImpact < CAMERA_DISTANCE
        ? Math.max(1.2, hit.timeOfImpact - 0.35)
        : CAMERA_DISTANCE;

    finalCamVec.current
      .copy(pivotVec.current)
      .addScaledVector(dirVec.current, safeDistance);
    camera.position.lerp(finalCamVec.current, 0.35);

    const now = performance.now();
    const shakeLeft = emptyShakeUntilRef
      ? Math.max(0, emptyShakeUntilRef.current - now)
      : 0;
    if (shakeLeft > 0) {
      const amp = 0.06 * Math.min(1, shakeLeft / EMPTY_SHAKE_MS);
      camera.position.x += Math.sin(now * 0.09) * amp;
      camera.position.y += Math.cos(now * 0.11) * amp * 0.7;
    }

    lookVec.current.set(
      pivotVec.current.x - Math.sin(yaw) * 12,
      pivotVec.current.y - Math.sin(pitch) * 4,
      pivotVec.current.z - Math.cos(yaw) * 12
    );
    camera.lookAt(lookVec.current);

    return {
      yaw,
      forwardX: -Math.sin(yaw),
      forwardZ: -Math.cos(yaw),
    };
  };

  return { yawRef, updateCamera };
}
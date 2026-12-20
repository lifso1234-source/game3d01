import { useEffect, useRef } from 'react';

interface UsePlayerInputParams {
  domElement: HTMLElement;
  equippedWeaponIds?: number[];
  onTriggerJump: () => void;
  onFireWeapon: () => void;
  onReload: () => void;
  onSelectWeapon: (weaponId: number) => void;
  onUsePotion?: () => void;
}

export interface PlayerInputRefs {
  keysPressed: { current: Set<string> };
  yawRef: { current: number };
  pitchRef: { current: number };
}

export function usePlayerInput({
  domElement,
  equippedWeaponIds,
  onTriggerJump,
  onFireWeapon,
  onReload,
  onSelectWeapon,
  onUsePotion,
}: UsePlayerInputParams): PlayerInputRefs {
  const keysPressed = useRef<Set<string>>(new Set());
  const yawRef = useRef(0);
  const pitchRef = useRef(0.28);

  const isDraggingLook = useRef(false);
  const activeLookPointerId = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });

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
        onTriggerJump();
      } else if (e.code === 'KeyE') {
        onFireWeapon();
      } else if (e.code === 'KeyR') {
        onReload();
      } else if (e.code === 'KeyQ') {
        onUsePotion?.();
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

    const onPointerDown = (e: PointerEvent) => {
      if (activeLookPointerId.current !== null) return;
      activeLookPointerId.current = e.pointerId;
      isDraggingLook.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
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
        -1.53,
        Math.min(1.53, pitchRef.current + dy * 0.0045)
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== activeLookPointerId.current) return;
      activeLookPointerId.current = null;
      isDraggingLook.current = false;
    };

    const onWindowBlur = () => {
      keysPressed.current.clear();
      activeLookPointerId.current = null;
      isDraggingLook.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [
    domElement,
    equippedWeaponIds,
    onFireWeapon,
    onReload,
    onSelectWeapon,
    onTriggerJump,
    onUsePotion,
  ]);

  return { keysPressed, yawRef, pitchRef };
}
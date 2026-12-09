import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import type { MobileInputState } from './MobileControls';

interface VirtualJoystickProps {
  inputRef: MutableRefObject<MobileInputState>;
  isCompact: boolean;
}

export function VirtualJoystick({
  inputRef,
  isCompact,
}: VirtualJoystickProps): ReactElement {
  const [isActive, setIsActive] = useState(false);

  const knobRef = useRef<HTMLDivElement | null>(null);
  const touchIdRef = useRef<number | null>(null);
  const baseCenterRef = useRef({ x: 0, y: 0 });

  const baseSize = isCompact ? 96 : 120;
  const knobSize = isCompact ? 38 : 48;
  const maxRadius = baseSize * 0.36;

  const updateKnobTransform = (x: number, y: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  };

  useEffect(() => {
    const onWindowBlur = () => {
      touchIdRef.current = null;
      updateKnobTransform(0, 0);
      setIsActive(false);
      inputRef.current.moveX = 0;
      inputRef.current.moveY = 0;
    };

    window.addEventListener('blur', onWindowBlur);
    return () => window.removeEventListener('blur', onWindowBlur);
  }, [inputRef]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (touchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    touchIdRef.current = touch.identifier;
    baseCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    setIsActive(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (touchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === touchIdRef.current) {
        const dx = touch.clientX - baseCenterRef.current.x;
        const dy = touch.clientY - baseCenterRef.current.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, maxRadius);
        const angle = Math.atan2(dy, dx);

        const kx = Math.cos(angle) * clamped;
        const ky = Math.sin(angle) * clamped;

        updateKnobTransform(kx, ky);
        inputRef.current.moveX = kx / maxRadius;
        inputRef.current.moveY = -ky / maxRadius;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === touchIdRef.current) {
        touchIdRef.current = null;
        updateKnobTransform(0, 0);
        setIsActive(false);
        inputRef.current.moveX = 0;
        inputRef.current.moveY = 0;
      }
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      style={{
        position: 'fixed',
        bottom: isCompact ? 16 : 28,
        left: 'max(18px, env(safe-area-inset-left))',
        width: baseSize,
        height: baseSize,
        borderRadius: '50%',
        background:
          'radial-gradient(circle, rgba(15,23,42,0.45) 0%, rgba(15,23,42,0.82) 100%)',
        border: `2px solid ${
          isActive
            ? 'rgba(56, 189, 248, 0.85)'
            : 'rgba(148, 163, 184, 0.35)'
        }`,
        boxShadow: isActive
          ? '0 0 18px rgba(56, 189, 248, 0.35)'
          : '0 6px 20px rgba(0, 0, 0, 0.45)',
        backdropFilter: 'blur(6px)',
        zIndex: 25,
        touchAction: 'none',
        userSelect: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          position: 'absolute',
          width: baseSize * 0.56,
          height: baseSize * 0.56,
          borderRadius: '50%',
          border: '1px dashed rgba(148, 163, 184, 0.25)',
          pointerEvents: 'none',
        }}
      />
      <div
        ref={knobRef}
        style={{
          width: knobSize,
          height: knobSize,
          borderRadius: '50%',
          background:
            'radial-gradient(circle at 35% 35%, #7dd3fc 0%, #0284c7 85%)',
          border: '2px solid rgba(255, 255, 255, 0.6)',
          boxShadow: '0 4px 12px rgba(2, 132, 199, 0.6)',
          transform: 'translate3d(0px, 0px, 0)',
          willChange: 'transform',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}
import { useEffect, useRef, useState, type MutableRefObject } from 'react';

export interface MobileInputState {
  moveX: number;
  moveY: number;
}

interface MobileControlsProps {
  inputRef: MutableRefObject<MobileInputState>;
  onJump: () => void;
  onShoot: () => void;
}

export function MobileControls({
  inputRef,
  onJump,
  onShoot,
}: MobileControlsProps) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const touchIdRef = useRef<number | null>(null);
  const baseCenterRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const baseSize = isMobile ? 96 : 120;
  const knobSize = isMobile ? 38 : 48;
  const maxRadius = baseSize * 0.38;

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
        setKnobPos({ x: kx, y: ky });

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
        setKnobPos({ x: 0, y: 0 });
        inputRef.current.moveX = 0;
        inputRef.current.moveY = 0;
      }
    }
  };

  return (
    <>
      {/* Left Virtual Joystick */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          position: 'fixed',
          bottom: isMobile ? 20 : 28,
          left: isMobile ? 16 : 28,
          width: baseSize,
          height: baseSize,
          borderRadius: '50%',
          background: 'rgba(15, 23, 42, 0.55)',
          border: '2px solid rgba(56, 189, 248, 0.45)',
          zIndex: 25,
          touchAction: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: knobSize,
            height: knobSize,
            borderRadius: '50%',
            background: 'rgba(56, 189, 248, 0.75)',
            transform: `translate(${knobPos.x}px, ${knobPos.y}px)`,
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Right JUMP + FIRE Cluster */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          bottom: isMobile ? 20 : 28,
          right: isMobile ? 14 : 28,
          zIndex: 25,
          display: 'flex',
          alignItems: 'center',
          gap: isMobile ? 10 : 14,
          touchAction: 'manipulation',
        }}
      >
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onJump();
          }}
          style={{
            width: isMobile ? 54 : 68,
            height: isMobile ? 54 : 68,
            borderRadius: '50%',
            background: 'rgba(2, 132, 199, 0.85)',
            color: '#fff',
            border: '2px solid #38bdf8',
            fontWeight: 700,
            fontSize: isMobile ? '0.72rem' : '0.82rem',
            cursor: 'pointer',
            touchAction: 'manipulation',
          }}
        >
          JUMP
        </button>

        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onShoot();
          }}
          style={{
            width: isMobile ? 64 : 80,
            height: isMobile ? 64 : 80,
            borderRadius: '50%',
            background: 'rgba(220, 38, 38, 0.88)',
            color: '#fff',
            border: '2px solid #f87171',
            fontWeight: 800,
            fontSize: isMobile ? '0.78rem' : '0.9rem',
            cursor: 'pointer',
            touchAction: 'manipulation',
          }}
        >
          FIRE
        </button>
      </div>
    </>
  );
}
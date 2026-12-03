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
  const [isCompact, setIsCompact] = useState(
    () => window.innerWidth <= 950 || window.innerHeight <= 520
  );
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [isJoystickActive, setIsJoystickActive] = useState(false);
  const [firePressed, setFirePressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);

  const touchIdRef = useRef<number | null>(null);
  const baseCenterRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onResize = () =>
      setIsCompact(window.innerWidth <= 950 || window.innerHeight <= 520);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Continuous fire while holding down the FIRE button (great for SMG)
  useEffect(() => {
    if (!firePressed) return;
    const interval = window.setInterval(() => {
      onShoot();
    }, 80);
    return () => window.clearInterval(interval);
  }, [firePressed, onShoot]);

  const baseSize = isCompact ? 96 : 120;
  const knobSize = isCompact ? 38 : 48;
  const maxRadius = baseSize * 0.36;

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
    setIsJoystickActive(true);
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
        setIsJoystickActive(false);
        inputRef.current.moveX = 0;
        inputRef.current.moveY = 0;
      }
    }
  };

  return (
    <>
      {/* Left Thumb: Virtual Movement Joystick */}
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
            isJoystickActive
              ? 'rgba(56, 189, 248, 0.85)'
              : 'rgba(148, 163, 184, 0.35)'
          }`,
          boxShadow: isJoystickActive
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
          style={{
            width: knobSize,
            height: knobSize,
            borderRadius: '50%',
            background:
              'radial-gradient(circle at 35% 35%, #7dd3fc 0%, #0284c7 85%)',
            border: '2px solid rgba(255, 255, 255, 0.6)',
            boxShadow: '0 4px 12px rgba(2, 132, 199, 0.6)',
            transform: `translate(${knobPos.x}px, ${knobPos.y}px)`,
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Right Thumb: Side-by-Side JUMP + FIRE */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          bottom: isCompact ? 16 : 28,
          right: 'max(18px, env(safe-area-inset-right))',
          zIndex: 25,
          display: 'flex',
          alignItems: 'flex-end',
          gap: isCompact ? 10 : 14,
          userSelect: 'none',
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            setJumpPressed(true);
            onJump();
          }}
          onPointerUp={() => setJumpPressed(false)}
          onPointerCancel={() => setJumpPressed(false)}
          onPointerLeave={() => setJumpPressed(false)}
          style={{
            width: isCompact ? 54 : 66,
            height: isCompact ? 54 : 66,
            borderRadius: '50%',
            background: jumpPressed
              ? 'linear-gradient(145deg, #0284c7, #0369a1)'
              : 'linear-gradient(145deg, rgba(14, 165, 233, 0.85), rgba(3, 105, 161, 0.9))',
            color: '#f8fafc',
            border: '2px solid rgba(125, 211, 252, 0.75)',
            boxShadow: '0 6px 16px rgba(2, 132, 199, 0.45)',
            backdropFilter: 'blur(6px)',
            fontFamily: 'system-ui, sans-serif',
            fontWeight: 800,
            fontSize: isCompact ? '0.68rem' : '0.8rem',
            cursor: 'pointer',
            touchAction: 'none',
            transform: jumpPressed ? 'scale(0.92)' : 'scale(1)',
            transition: 'transform 0.08s ease',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
          }}
        >
          <span style={{ fontSize: isCompact ? '0.75rem' : '0.9rem', lineHeight: 1 }}>
            ▲
          </span>
          <span>JUMP</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            setFirePressed(true);
            onShoot();
          }}
          onPointerUp={() => setFirePressed(false)}
          onPointerCancel={() => setFirePressed(false)}
          onPointerLeave={() => setFirePressed(false)}
          style={{
            width: isCompact ? 74 : 88,
            height: isCompact ? 74 : 88,
            borderRadius: '50%',
            background: firePressed
              ? 'linear-gradient(145deg, #b91c1c, #7f1d1d)'
              : 'linear-gradient(145deg, rgba(239, 68, 68, 0.92), rgba(185, 28, 28, 0.95))',
            color: '#ffffff',
            border: '2.5px solid rgba(254, 202, 202, 0.8)',
            boxShadow:
              '0 8px 22px rgba(220, 38, 38, 0.55), inset 0 2px 6px rgba(255,255,255,0.25)',
            backdropFilter: 'blur(6px)',
            fontFamily: 'system-ui, sans-serif',
            fontWeight: 900,
            fontSize: isCompact ? '0.8rem' : '0.95rem',
            letterSpacing: '0.05em',
            cursor: 'pointer',
            touchAction: 'none',
            transform: firePressed ? 'scale(0.92)' : 'scale(1)',
            transition: 'transform 0.08s ease',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
          }}
        >
          <svg
            width={isCompact ? 19 : 24}
            height={isCompact ? 19 : 24}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
          >
            <circle cx="12" cy="12" r="7" />
            <line x1="12" y1="2" x2="12" y2="6" />
            <line x1="12" y1="18" x2="12" y2="22" />
            <line x1="2" y1="12" x2="6" y2="12" />
            <line x1="18" y1="12" x2="22" y2="12" />
          </svg>
          <span>FIRE</span>
        </button>
      </div>
    </>
  );
}
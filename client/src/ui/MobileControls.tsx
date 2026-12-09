import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { VirtualJoystick } from './VirtualJoystick';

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
}: MobileControlsProps): ReactElement {
  const [isCompact, setIsCompact] = useState(
    () => window.innerWidth <= 950 || window.innerHeight <= 520
  );
  const [firePressed, setFirePressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);

  const onShootRef = useRef(onShoot);
  useEffect(() => {
    onShootRef.current = onShoot;
  }, [onShoot]);

  useEffect(() => {
    const onResize = () =>
      setIsCompact(window.innerWidth <= 950 || window.innerHeight <= 520);

    const onWindowBlur = () => {
      setFirePressed(false);
      setJumpPressed(false);
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  useEffect(() => {
    if (!firePressed) return;
    const interval = window.setInterval(() => {
      onShootRef.current();
    }, 80);
    return () => window.clearInterval(interval);
  }, [firePressed]);

  return (
    <>
      <VirtualJoystick inputRef={inputRef} isCompact={isCompact} />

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
          <span
            style={{
              fontSize: isCompact ? '0.75rem' : '0.9rem',
              lineHeight: 1,
            }}
          >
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
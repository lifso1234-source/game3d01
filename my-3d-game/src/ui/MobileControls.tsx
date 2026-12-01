import { useRef, useState, type MutableRefObject } from 'react';

export interface MobileInputState {
  moveX: number; // -1 to 1
  moveY: number; // -1 to 1 (positive = forward)
}

interface MobileControlsProps {
  inputRef: MutableRefObject<MobileInputState>;
  onJump: () => void;
  onShoot: () => void;
}

const MAX_RADIUS = 44;

export function MobileControls({ inputRef, onJump, onShoot }: MobileControlsProps) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);
  const centerRef = useRef({ x: 0, y: 0 });

  const handleJoystickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerId.current = e.pointerId;

    const rect = e.currentTarget.getBoundingClientRect();
    centerRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateKnob(e.clientX, e.clientY);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateKnob(e.clientX, e.clientY);
  };

  const handleJoystickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    inputRef.current.moveX = 0;
    inputRef.current.moveY = 0;
  };

  const updateKnob = (clientX: number, clientY: number) => {
    const dx = clientX - centerRef.current.x;
    const dy = clientY - centerRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, MAX_RADIUS);
    const angle = Math.atan2(dy, dx);

    const kx = Math.cos(angle) * clampedDist;
    const ky = Math.sin(angle) * clampedDist;

    setKnob({ x: kx, y: ky });
    inputRef.current.moveX = kx / MAX_RADIUS;
    // Screen Y goes down, so invert for forward movement
    inputRef.current.moveY = -ky / MAX_RADIUS;
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 15,
      }}
    >
      {/* Left Thumb: Virtual Joystick */}
      <div
        onPointerDown={handleJoystickDown}
        onPointerMove={handleJoystickMove}
        onPointerUp={handleJoystickUp}
        onPointerCancel={handleJoystickUp}
        style={{
          position: 'fixed',
          bottom: 28,
          left: 28,
          width: 116,
          height: 116,
          borderRadius: '50%',
          background: 'rgba(15, 23, 42, 0.55)',
          border: '2px solid rgba(56, 189, 248, 0.5)',
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: 46,
            height: 46,
            borderRadius: '50%',
            background: 'rgba(56, 189, 248, 0.85)',
            boxShadow: '0 2px 10px rgba(0,0,0,0.4)',
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>

      {/* Right Thumb: Jump & Fire Action Buttons */}
      <div
        style={{
          position: 'fixed',
          bottom: 28,
          right: 28,
          display: 'flex',
          gap: 14,
          alignItems: 'flex-end',
          pointerEvents: 'auto',
        }}
      >
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onJump();
          }}
          style={{
            width: 68,
            height: 68,
            borderRadius: '50%',
            background: 'rgba(14, 165, 233, 0.78)',
            border: '2px solid #7dd3fc',
            color: 'white',
            fontWeight: 700,
            fontSize: '0.85rem',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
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
            width: 78,
            height: 78,
            borderRadius: '50%',
            background: 'rgba(234, 179, 8, 0.85)',
            border: '2px solid #fef08a',
            color: '#0f172a',
            fontWeight: 800,
            fontSize: '0.95rem',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
          }}
        >
          FIRE
        </button>
      </div>
    </div>
  );
}
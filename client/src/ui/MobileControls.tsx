// import {
//   useCallback,
//   useEffect,
//   useRef,
//   useState,
//   type MutableRefObject,
//   type PointerEvent as ReactPointerEvent,
//   type ReactElement,
// } from 'react';

// export interface MobileInputState {
//   moveX: number;
//   moveY: number;
// }

// interface MobileControlsProps {
//   inputRef: MutableRefObject<MobileInputState>;
//   onJump: () => void;
//   onShoot: () => void;
//   onReload?: () => void;
// }

// const JOYSTICK_RADIUS = 50;

// export function MobileControls({
//   inputRef,
//   onJump,
//   onShoot,
//   onReload,
// }: MobileControlsProps): ReactElement {
//   const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
//   const activePointerId = useRef<number | null>(null);
//   const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
//   const fireIntervalRef = useRef<number | null>(null);

//   const stopFireHold = useCallback(() => {
//     if (fireIntervalRef.current !== null) {
//       window.clearInterval(fireIntervalRef.current);
//       fireIntervalRef.current = null;
//     }
//   }, []);

//   useEffect(() => stopFireHold, [stopFireHold]);

//   const handleReloadPress = useCallback(() => {
//     if (onReload) {
//       onReload();
//       return;
//     }
//     window.dispatchEvent(
//       new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true })
//     );
//   }, [onReload]);

//   const handleStickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
//     e.stopPropagation();
//     if (activePointerId.current !== null) return;
//     activePointerId.current = e.pointerId;
//     e.currentTarget.setPointerCapture(e.pointerId);
//     const rect = e.currentTarget.getBoundingClientRect();
//     originRef.current = {
//       x: rect.left + rect.width / 2,
//       y: rect.top + rect.height / 2,
//     };
//     updateStick(e.clientX, e.clientY);
//   };

//   const updateStick = (clientX: number, clientY: number) => {
//     const dx = clientX - originRef.current.x;
//     const dy = clientY - originRef.current.y;
//     const dist = Math.hypot(dx, dy);
//     const clamped = Math.min(dist, JOYSTICK_RADIUS);
//     const angle = Math.atan2(dy, dx);
//     const kx = Math.cos(angle) * clamped;
//     const ky = Math.sin(angle) * clamped;

//     setKnob({ x: kx, y: ky });
//     inputRef.current.moveX = kx / JOYSTICK_RADIUS;
//     inputRef.current.moveY = -ky / JOYSTICK_RADIUS;
//   };

//   const handleStickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
//     e.stopPropagation();
//     if (e.pointerId !== activePointerId.current) return;
//     updateStick(e.clientX, e.clientY);
//   };

//   const handleStickUp = (e: ReactPointerEvent<HTMLDivElement>) => {
//     e.stopPropagation();
//     if (e.pointerId !== activePointerId.current) return;
//     activePointerId.current = null;
//     setKnob({ x: 0, y: 0 });
//     inputRef.current.moveX = 0;
//     inputRef.current.moveY = 0;
//   };

//   const handleFireDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
//     e.stopPropagation();
//     e.currentTarget.setPointerCapture(e.pointerId);
//     onShoot();
//     stopFireHold();
//     fireIntervalRef.current = window.setInterval(() => {
//       onShoot();
//     }, 110);
//   };

//   const handleFireUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
//     e.stopPropagation();
//     stopFireHold();
//   };

//   return (
//     <div
//       style={{
//         position: 'fixed',
//         inset: 0,
//         pointerEvents: 'none',
//         zIndex: 30,
//         userSelect: 'none',
//       }}
//     >
//       {/* Bottom-left virtual movement joystick */}
//       <div
//         onPointerDown={handleStickDown}
//         onPointerMove={handleStickMove}
//         onPointerUp={handleStickUp}
//         onPointerCancel={handleStickUp}
//         style={{
//           position: 'absolute',
//           left: 'max(18px, env(safe-area-inset-left))',
//           bottom: 'max(22px, env(safe-area-inset-bottom))',
//           width: 120,
//           height: 120,
//           borderRadius: '50%',
//           background: 'rgba(15, 23, 42, 0.42)',
//           border: '2px solid rgba(148, 163, 184, 0.35)',
//           backdropFilter: 'blur(4px)',
//           pointerEvents: 'auto',
//           touchAction: 'none',
//           display: 'flex',
//           alignItems: 'center',
//           justifyContent: 'center',
//         }}
//       >
//         <div
//           style={{
//             width: 48,
//             height: 48,
//             borderRadius: '50%',
//             background: 'rgba(56, 189, 248, 0.78)',
//             border: '2px solid #e0f2fe',
//             transform: `translate(${knob.x}px, ${knob.y}px)`,
//             boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
//           }}
//         />
//       </div>

//       {/* Bottom-right non-overlapping cluster: JUMP, FIRE, RLD */}
//       <div
//         style={{
//           position: 'absolute',
//           right: 'max(18px, env(safe-area-inset-right))',
//           bottom: 'max(22px, env(safe-area-inset-bottom))',
//           width: 184,
//           height: 148,
//           pointerEvents: 'none',
//         }}
//       >
//         {/* JUMP (bottom-right) */}
//         <button
//           type="button"
//           onPointerDown={(e) => {
//             e.stopPropagation();
//             onJump();
//           }}
//           style={{
//             position: 'absolute',
//             right: 0,
//             bottom: 0,
//             width: 80,
//             height: 80,
//             borderRadius: '50%',
//             border: '2px solid #bae6fd',
//             background: 'rgba(2, 132, 199, 0.84)',
//             color: '#ffffff',
//             fontWeight: 800,
//             fontSize: 13,
//             letterSpacing: 0.5,
//             pointerEvents: 'auto',
//             touchAction: 'none',
//             boxShadow: '0 6px 16px rgba(0, 0, 0, 0.4)',
//           }}
//         >
//           JUMP
//         </button>

//         {/* FIRE (left of JUMP) */}
//         <button
//           type="button"
//           onPointerDown={handleFireDown}
//           onPointerUp={handleFireUp}
//           onPointerCancel={handleFireUp}
//           style={{
//             position: 'absolute',
//             right: 88,
//             bottom: 16,
//             width: 66,
//             height: 66,
//             borderRadius: '50%',
//             border: '2px solid #fecaca',
//             background: 'rgba(220, 38, 38, 0.84)',
//             color: '#ffffff',
//             fontWeight: 800,
//             fontSize: 12,
//             letterSpacing: 0.5,
//             pointerEvents: 'auto',
//             touchAction: 'none',
//             boxShadow: '0 5px 14px rgba(0, 0, 0, 0.38)',
//           }}
//         >
//           FIRE
//         </button>

//         {/* RLD (above JUMP, clear of FIRE and SpawnMenu) */}
//         <button
//           type="button"
//           onPointerDown={(e) => {
//             e.stopPropagation();
//             handleReloadPress();
//           }}
//           style={{
//             position: 'absolute',
//             right: 16,
//             bottom: 88,
//             width: 48,
//             height: 48,
//             borderRadius: '50%',
//             border: '2px solid #fde68a',
//             background: 'rgba(217, 119, 6, 0.84)',
//             color: '#ffffff',
//             fontWeight: 700,
//             fontSize: 11,
//             pointerEvents: 'auto',
//             touchAction: 'none',
//             boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
//           }}
//         >
//           RLD
//         </button>
//       </div>
//     </div>
//   );
// }












import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';

export interface MobileInputState {
  moveX: number;
  moveY: number;
}

interface MobileControlsProps {
  inputRef: MutableRefObject<MobileInputState>;
  onJump: () => void;
  onShoot: () => void;
  onReload?: () => void;
  onLookDelta?: (dx: number, dy: number) => void;
}

const JOYSTICK_RADIUS = 50;

export function MobileControls({
  inputRef,
  onJump,
  onShoot,
  onReload,
  onLookDelta,
}: MobileControlsProps): ReactElement {
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const fireIntervalRef = useRef<number | null>(null);
  const firePointerId = useRef<number | null>(null);
  const lastFirePos = useRef<{ x: number; y: number } | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lastLookPos = useRef<{ x: number; y: number } | null>(null);

  const stopFireHold = useCallback(() => {
    if (fireIntervalRef.current !== null) {
      window.clearInterval(fireIntervalRef.current);
      fireIntervalRef.current = null;
    }
  }, []);

  useEffect(() => stopFireHold, [stopFireHold]);

  const handleReloadPress = useCallback(() => {
    if (onReload) {
      onReload();
      return;
    }
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true })
    );
  }, [onReload]);

  const handleStickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    originRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateStick(e.clientX, e.clientY);
  };

  const updateStick = (clientX: number, clientY: number) => {
    const dx = clientX - originRef.current.x;
    const dy = clientY - originRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, JOYSTICK_RADIUS);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    setKnob({ x: kx, y: ky });
    inputRef.current.moveX = kx / JOYSTICK_RADIUS;
    inputRef.current.moveY = -ky / JOYSTICK_RADIUS;
  };

  const handleStickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.pointerId !== activePointerId.current) return;
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.pointerId !== activePointerId.current) return;
    activePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    inputRef.current.moveX = 0;
    inputRef.current.moveY = 0;
  };

  const handleFireDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (firePointerId.current !== null) return;
    firePointerId.current = e.pointerId;
    lastFirePos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    onShoot();
    stopFireHold();
    fireIntervalRef.current = window.setInterval(() => {
      onShoot();
    }, 110);
  };

  const handleFireMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current || !lastFirePos.current) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - lastFirePos.current.x;
    const dy = e.clientY - lastFirePos.current.y;
    lastFirePos.current = { x: e.clientX, y: e.clientY };
    onLookDelta?.(dx, dy);
  };

  const handleFireUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.pointerId !== firePointerId.current) return;
    firePointerId.current = null;
    lastFirePos.current = null;
    stopFireHold();
  };

  const handleLookDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.preventDefault();
    lookPointerId.current = e.pointerId;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current || !lastLookPos.current) return;
    e.preventDefault();
    const dx = e.clientX - lastLookPos.current.x;
    const dy = e.clientY - lastLookPos.current.y;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    onLookDelta?.(dx, dy);
  };

  const handleLookUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
    lastLookPos.current = null;
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 30,
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {/* Right-half drag-to-look zone behind action cluster */}
      <div
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          width: '52%',
          pointerEvents: 'auto',
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      />

      {/* Bottom-left virtual movement joystick */}
      <div
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        style={{
          position: 'absolute',
          left: 'max(18px, env(safe-area-inset-left))',
          bottom: 'max(22px, env(safe-area-inset-bottom))',
          width: 120,
          height: 120,
          borderRadius: '50%',
          background: 'rgba(15, 23, 42, 0.42)',
          border: '2px solid rgba(148, 163, 184, 0.35)',
          backdropFilter: 'blur(4px)',
          pointerEvents: 'auto',
          touchAction: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            background: 'rgba(56, 189, 248, 0.78)',
            border: '2px solid #e0f2fe',
            transform: `translate(${knob.x}px, ${knob.y}px)`,
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
          }}
        />
      </div>

      {/* Bottom-right non-overlapping cluster: JUMP, FIRE, RLD */}
      <div
        style={{
          position: 'absolute',
          right: 'max(18px, env(safe-area-inset-right))',
          bottom: 'max(22px, env(safe-area-inset-bottom))',
          width: 184,
          height: 148,
          pointerEvents: 'none',
        }}
      >
        {/* JUMP (bottom-right) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onJump();
          }}
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 80,
            height: 80,
            borderRadius: '50%',
            border: '2px solid #bae6fd',
            background: 'rgba(2, 132, 199, 0.84)',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: 13,
            letterSpacing: 0.5,
            pointerEvents: 'auto',
            touchAction: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            boxShadow: '0 6px 16px rgba(0, 0, 0, 0.4)',
          }}
        >
          JUMP
        </button>

        {/* FIRE (left of JUMP) — holds auto-fire and tracks drag for look */}
        <button
          type="button"
          onPointerDown={handleFireDown}
          onPointerMove={handleFireMove}
          onPointerUp={handleFireUp}
          onPointerCancel={handleFireUp}
          style={{
            position: 'absolute',
            right: 88,
            bottom: 16,
            width: 66,
            height: 66,
            borderRadius: '50%',
            border: '2px solid #fecaca',
            background: 'rgba(220, 38, 38, 0.84)',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: 12,
            letterSpacing: 0.5,
            pointerEvents: 'auto',
            touchAction: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            boxShadow: '0 5px 14px rgba(0, 0, 0, 0.38)',
          }}
        >
          FIRE
        </button>

        {/* RLD (above JUMP, clear of FIRE and SpawnMenu) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleReloadPress();
          }}
          style={{
            position: 'absolute',
            right: 16,
            bottom: 88,
            width: 48,
            height: 48,
            borderRadius: '50%',
            border: '2px solid #fde68a',
            background: 'rgba(217, 119, 6, 0.84)',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: 11,
            pointerEvents: 'auto',
            touchAction: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
          }}
        >
          RLD
        </button>
      </div>
    </div>
  );
}
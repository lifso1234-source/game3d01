import { useRef } from 'react';

interface FireLookButtonProps {
  onFireChange: (firing: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  className?: string;
}

export function FireLookButton({
  onFireChange,
  onLookDelta,
  className,
}: FireLookButtonProps) {
  const activePointerId = useRef<number | null>(null);
  const lastPos = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    // Ignore extra fingers if this button is already held
    if (activePointerId.current !== null) return;

    activePointerId.current = e.pointerId;
    lastPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    onFireChange(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== activePointerId.current || !lastPos.current) return;
    e.preventDefault();

    const dx = e.clientX - lastPos.current.x;
    const dy = e.clientY - lastPos.current.y;
    lastPos.current = { x: e.clientX, y: e.clientY };

    onLookDelta(dx, dy);
  };

  const release = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== activePointerId.current) return;
    activePointerId.current = null;
    lastPos.current = null;
    onFireChange(false);
  };

  return (
    <button
      type="button"
      className={className}
      style={{
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={release}
      onPointerCancel={release}
    >
      FIRE
    </button>
  );
}
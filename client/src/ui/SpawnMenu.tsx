import { useEffect, useState, type PointerEvent, type ReactElement } from 'react';
import type { ShapeType, SpawnConfig } from '../hooks/useSpawnedObjects';

interface SpawnMenuProps {
  onAdd: (config: Omit<SpawnConfig, 'position' | 'rotationY'>) => void;
  count: number;
}

const MAX_MESHES = 5;
const FIXED_SIZE = 2.3;
const FIXED_DENSITY = 1.6;
const IS_MOVABLE = true;
const DISTINCT_MESH_COLOR = '#e879f9';

function ShapeIcon({ shape, size }: { shape: ShapeType; size: number }): ReactElement {
  switch (shape) {
    case 'ramp':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round">
          <polygon points="3 19 21 19 21 6 3 19" fill="rgba(232, 121, 249, 0.28)" />
        </svg>
      );
    case 'wall':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round">
          <rect x="3" y="8" width="18" height="10" rx="1.5" fill="rgba(232, 121, 249, 0.28)" />
          <line x1="9" y1="8" x2="9" y2="18" />
          <line x1="15" y1="8" x2="15" y2="18" />
        </svg>
      );
    case 'bridge':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round">
          <rect x="2" y="10" width="20" height="4" rx="1" fill="rgba(232, 121, 249, 0.32)" />
          <line x1="5" y1="14" x2="5" y2="19" />
          <line x1="19" y1="14" x2="19" y2="19" />
        </svg>
      );
    case 'tetrapod':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <line x1="12" y1="3" x2="12" y2="21" />
          <line x1="4.5" y1="7.5" x2="19.5" y2="16.5" />
          <line x1="19.5" y1="7.5" x2="4.5" y2="16.5" />
          <circle cx="12" cy="12" r="2.5" fill="#e879f9" />
        </svg>
      );
  }
}

const SHAPES: { type: ShapeType; label: string; title: string }[] = [
  { type: 'ramp', label: 'Ramp', title: 'Climb Ramp' },
  { type: 'wall', label: 'Wall', title: 'Barricade Wall' },
  { type: 'bridge', label: 'Slab', title: 'Bridge Slab' },
  { type: 'tetrapod', label: 'Cross', title: '3D Quay Tetrapod' },
];

export function SpawnMenu({ onAdd, count }: SpawnMenuProps): ReactElement {
  const [isCompact, setIsCompact] = useState(
    () => window.innerWidth <= 950 || window.innerHeight <= 520
  );

  useEffect(() => {
    const onResize = () =>
      setIsCompact(window.innerWidth <= 950 || window.innerHeight <= 520);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isFull = count >= MAX_MESHES;
  const btnW = isCompact ? 40 : 54;
  const btnH = isCompact ? 38 : 54;

  const handleSpawn = (
    e: PointerEvent<HTMLButtonElement>,
    shape: ShapeType
  ) => {
    e.stopPropagation();
    e.currentTarget.blur();
    if (isFull) return;

    onAdd({
      shape,
      size: FIXED_SIZE,
      color: DISTINCT_MESH_COLOR,
      density: FIXED_DENSITY,
      isMovable: IS_MOVABLE,
    });
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        bottom: isCompact ? 16 : 124,
        right: isCompact ? 'calc(168px + env(safe-area-inset-right))' : 28,
        zIndex: 25,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        fontFamily: 'system-ui, sans-serif',
        touchAction: 'manipulation',
      }}
    >
      <div
        style={{
          fontSize: '0.6rem',
          color: isFull ? '#fca5a5' : '#e2e8f0',
          background: 'rgba(15, 23, 42, 0.8)',
          backdropFilter: 'blur(6px)',
          padding: '1px 7px',
          borderRadius: 999,
          border: `1px solid ${
            isFull ? 'rgba(239, 68, 68, 0.7)' : 'rgba(148, 163, 184, 0.25)'
          }`,
          fontWeight: 700,
        }}
      >
        {count}/{MAX_MESHES}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(2, ${btnW}px)`,
          gap: isCompact ? 5 : 8,
        }}
      >
        {SHAPES.map((item) => (
          <button
            key={item.type}
            title={item.title}
            disabled={isFull}
            onPointerDown={(e) => handleSpawn(e, item.type)}
            style={{
              width: btnW,
              height: btnH,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1,
              background: isFull
                ? 'rgba(15, 23, 42, 0.45)'
                : 'linear-gradient(160deg, rgba(30, 41, 59, 0.85), rgba(15, 23, 42, 0.92))',
              color: isFull ? '#64748b' : '#f0abfc',
              border: `1.5px solid ${
                isFull
                  ? 'rgba(51, 65, 85, 0.6)'
                  : 'rgba(232, 121, 249, 0.65)'
              }`,
              borderRadius: 10,
              cursor: isFull ? 'not-allowed' : 'pointer',
              boxShadow: isFull ? 'none' : '0 4px 12px rgba(0, 0, 0, 0.45)',
              backdropFilter: 'blur(6px)',
              opacity: isFull ? 0.5 : 1,
              touchAction: 'manipulation',
            }}
          >
            <ShapeIcon shape={item.type} size={isCompact ? 16 : 23} />
            <span
              style={{
                fontSize: isCompact ? '0.5rem' : '0.6rem',
                fontWeight: 700,
                color: isFull ? '#64748b' : '#cbd5e1',
                lineHeight: 1,
              }}
            >
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
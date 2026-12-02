import { useEffect, useState } from 'react';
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

function ShapeIcon({ shape, size }: { shape: ShapeType; size: number }) {
  switch (shape) {
    case 'ramp':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <polygon points="3 19 21 19 21 6 3 19" fill="rgba(232, 121, 249, 0.25)" />
        </svg>
      );
    case 'wall':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <rect x="3" y="8" width="18" height="10" rx="1.5" fill="rgba(232, 121, 249, 0.25)" />
          <line x1="9" y1="8" x2="9" y2="18" />
          <line x1="15" y1="8" x2="15" y2="18" />
        </svg>
      );
    case 'bridge':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <rect x="2" y="10" width="20" height="4" rx="1" fill="rgba(232, 121, 249, 0.3)" />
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

const SHAPES: { type: ShapeType; title: string }[] = [
  { type: 'ramp', title: 'Climb Ramp' },
  { type: 'wall', title: 'Barricade Wall' },
  { type: 'bridge', title: 'Bridge Slab' },
  { type: 'tetrapod', title: '3D Quay Tetrapod' },
];

export function SpawnMenu({ onAdd, count }: SpawnMenuProps) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isFull = count >= MAX_MESHES;
  const btnSize = isMobile ? 38 : 48;
  const iconSize = isMobile ? 20 : 26;

  const handleSpawn = (
    e: React.PointerEvent<HTMLButtonElement>,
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
        bottom: isMobile ? 148 : 118,
        right: isMobile ? 14 : 28,
        zIndex: 25,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: isMobile ? 4 : 6,
        fontFamily: 'system-ui, sans-serif',
        touchAction: 'manipulation',
      }}
    >
      <div
        style={{
          fontSize: isMobile ? '0.65rem' : '0.72rem',
          color: isFull ? '#f87171' : '#cbd5e1',
          background: 'rgba(15, 23, 42, 0.85)',
          padding: isMobile ? '2px 6px' : '2px 8px',
          borderRadius: 6,
          border: `1px solid ${isFull ? '#ef4444' : '#334155'}`,
          fontWeight: 600,
        }}
      >
        {count}/{MAX_MESHES} Builds
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile
            ? `repeat(4, ${btnSize}px)`
            : `repeat(2, ${btnSize}px)`,
          gap: isMobile ? 6 : 8,
        }}
      >
        {SHAPES.map((item) => (
          <button
            key={item.type}
            title={item.title}
            disabled={isFull}
            onPointerDown={(e) => handleSpawn(e, item.type)}
            style={{
              width: btnSize,
              height: btnSize,
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: isFull ? 'rgba(15, 23, 42, 0.5)' : 'rgba(15, 23, 42, 0.88)',
              color: isFull ? '#64748b' : '#e879f9',
              border: `1.5px solid ${isFull ? '#334155' : '#e879f9'}`,
              borderRadius: isMobile ? 9 : 12,
              cursor: isFull ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)',
              opacity: isFull ? 0.55 : 1,
              touchAction: 'manipulation',
            }}
          >
            <ShapeIcon shape={item.type} size={iconSize} />
          </button>
        ))}
      </div>
    </div>
  );
}
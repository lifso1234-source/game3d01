import { useEffect, useState } from 'react';
import type { WeaponConfig } from '../types/weapon';

interface WeaponBarProps {
  weapons: WeaponConfig[];
  activeWeaponId: number;
  ammoByWeapon: Record<number, number>;
  cooldownState: { until: number; duration: number };
  onSelect: (weaponId: number) => void;
  onReload: () => void;
}

export function WeaponBar({
  weapons,
  activeWeaponId,
  ammoByWeapon,
  cooldownState,
  onSelect,
  onReload,
}: WeaponBarProps) {
  const [isCompact, setIsCompact] = useState(
    () => window.innerWidth <= 950 || window.innerHeight <= 520
  );
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    const onResize = () =>
      setIsCompact(window.innerWidth <= 950 || window.innerHeight <= 520);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (cooldownState.until <= performance.now()) return;
    let frameId = 0;
    const tick = () => {
      const t = performance.now();
      setNow(t);
      if (t < cooldownState.until) {
        frameId = requestAnimationFrame(tick);
      }
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [cooldownState]);

  const remainingMs = Math.max(0, cooldownState.until - now);
  const progress =
    cooldownState.duration > 0 ? remainingMs / cooldownState.duration : 0;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: isCompact ? 10 : 16,
        left: 'max(12px, env(safe-area-inset-left))',
        zIndex: 25,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        fontFamily: 'system-ui, sans-serif',
        touchAction: 'manipulation',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {weapons.map((w) => {
          const isActive = w.id === activeWeaponId;
          const ammo = ammoByWeapon[w.id] ?? w.ammo;
          return (
            <button
              key={w.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelect(w.id);
              }}
              style={{
                padding: isCompact ? '5px 9px' : '8px 12px',
                borderRadius: 9,
                background: isActive
                  ? 'linear-gradient(145deg, rgba(56, 189, 248, 0.28), rgba(2, 132, 199, 0.42))'
                  : 'rgba(15, 23, 42, 0.8)',
                border: isActive
                  ? '1.5px solid #38bdf8'
                  : '1px solid rgba(148, 163, 184, 0.28)',
                color: isActive ? '#f8fafc' : '#94a3b8',
                backdropFilter: 'blur(6px)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                touchAction: 'manipulation',
              }}
            >
              <span
                style={{
                  fontSize: isCompact ? '0.68rem' : '0.78rem',
                  fontWeight: 800,
                }}
              >
                {w.name}
              </span>
              <span
                style={{
                  fontSize: isCompact ? '0.64rem' : '0.72rem',
                  fontWeight: 700,
                  color: ammo === 0 ? '#f87171' : '#38bdf8',
                }}
              >
                {ammo}/{w.ammo}
              </span>
            </button>
          );
        })}

        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onReload();
          }}
          style={{
            padding: isCompact ? '5px 9px' : '8px 12px',
            borderRadius: 9,
            background: 'rgba(30, 41, 59, 0.85)',
            border: '1px solid rgba(250, 204, 21, 0.55)',
            color: '#fde047',
            backdropFilter: 'blur(6px)',
            fontSize: isCompact ? '0.66rem' : '0.76rem',
            fontWeight: 800,
            cursor: 'pointer',
            touchAction: 'manipulation',
          }}
        >
          RLD
        </button>
      </div>

      {progress > 0 && (
        <div
          style={{
            width: '100%',
            height: 3,
            borderRadius: 999,
            background: 'rgba(15, 23, 42, 0.8)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.round(progress * 100)}%`,
              height: '100%',
              background: '#f59e0b',
            }}
          />
        </div>
      )}
    </div>
  );
}
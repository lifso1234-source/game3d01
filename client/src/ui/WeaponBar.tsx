import { useEffect, useState } from 'react';
import type { WeaponConfig } from '../types/weapon';

interface WeaponBarProps {
  weapons: WeaponConfig[];
  activeWeaponId: number;
  ammoByWeapon: Record<number, number>;
  cooldownState: { until: number; duration: number };
  onSelect: (id: number) => void;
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
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    let frameId: number;
    const tick = () => {
      const remaining = cooldownState.until - performance.now();
      if (remaining <= 0 || cooldownState.duration <= 0) {
        setProgress(1);
      } else {
        setProgress(Math.max(0, 1 - remaining / cooldownState.duration));
        frameId = requestAnimationFrame(tick);
      }
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [cooldownState]);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        bottom: 18,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 20,
        display: 'flex',
        gap: 8,
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      {weapons.map((w) => {
        const isActive = w.id === activeWeaponId;
        const currentAmmo = ammoByWeapon[w.id] ?? w.ammo;
        const barPct = isActive ? Math.round(progress * 100) : 100;

        return (
          <button
            key={w.id}
            onClick={(e) => {
              e.currentTarget.blur();
              onSelect(w.id);
            }}
            style={{
              padding: '8px 12px',
              background: isActive ? 'rgba(2, 132, 199, 0.92)' : 'rgba(15, 23, 42, 0.85)',
              border: isActive ? '2px solid #38bdf8' : '1px solid #334155',
              borderRadius: 8,
              color: '#f8fafc',
              cursor: 'pointer',
              textAlign: 'left',
              minWidth: 102,
            }}
          >
            <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
              [{w.id}] {w.damage} DMG · {(w.cooldown / 1000).toFixed(2)}s
            </div>
            <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{w.name}</div>
            <div style={{ fontSize: '0.78rem', color: currentAmmo === 0 ? '#f87171' : '#facc15' }}>
              Ammo: {currentAmmo}/{w.ammo}
            </div>

            {/* Cooldown progress bar */}
            <div
              style={{
                marginTop: 5,
                height: 4,
                width: '100%',
                background: 'rgba(15, 23, 42, 0.7)',
                borderRadius: 2,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${barPct}%`,
                  background: barPct < 100 ? '#f97316' : '#22c55e',
                }}
              />
            </div>
          </button>
        );
      })}

      <button
        onClick={(e) => {
          e.currentTarget.blur();
          onReload();
        }}
        style={{
          padding: '8px 12px',
          background: 'rgba(30, 41, 59, 0.9)',
          border: '1px solid #475569',
          borderRadius: 8,
          color: '#e2e8f0',
          fontWeight: 600,
          fontSize: '0.82rem',
          cursor: 'pointer',
        }}
      >
        Reload [R]
      </button>
    </div>
  );
}
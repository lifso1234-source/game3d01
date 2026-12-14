import { useEffect, useState, type ReactElement } from 'react';
import type { WeaponConfig } from '../types/weapon';

interface WeaponBarProps {
  weapons: WeaponConfig[];
  activeWeaponId: number;
  ammoByWeapon: Record<number, number>;
  cooldownState: {
    weaponId?: number;
    until: number;
    duration: number;
    isReload?: boolean;
  };
  emptyShakeUntil: number;
  onEmptyFire: () => void;
  onSelect: (weaponId: number) => void;
  onReload: () => void;
}

export function WeaponBar({
  weapons,
  activeWeaponId,
  ammoByWeapon,
  cooldownState,
  emptyShakeUntil,
  onSelect,
  onReload,
}: WeaponBarProps): ReactElement {
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (
      cooldownState.until <= performance.now() &&
      emptyShakeUntil <= performance.now()
    ) {
      return;
    }
    const id = window.setInterval(() => setNow(performance.now()), 50);
    return () => window.clearInterval(id);
  }, [cooldownState.until, emptyShakeUntil]);

  const isShaking = emptyShakeUntil > now;

  return (
    <div
      style={{
        position: 'fixed',
        ...(isMobile
          ? {
              right: 'max(14px, env(safe-area-inset-right))',
              bottom: 'calc(max(22px, env(safe-area-inset-bottom)) + 154px)',
              transform: isShaking ? 'translateY(-2px)' : undefined,
            }
          : {
              left: '50%',
              bottom: 16,
              transform: `translateX(-50%) ${isShaking ? 'translateY(-2px)' : ''}`,
            }),
        display: 'flex',
        alignItems: 'center',
        gap: isMobile ? 5 : 8,
        padding: isMobile ? '4px 6px' : '6px 10px',
        borderRadius: 12,
        background: 'rgba(15, 23, 42, 0.75)',
        border: '1px solid rgba(148, 163, 184, 0.25)',
        backdropFilter: 'blur(6px)',
        zIndex: 25,
        maxWidth: isMobile ? '68vw' : '92vw',
        overflowX: 'auto',
      }}
    >
      {weapons.map((w, idx) => {
        const active = w.id === activeWeaponId;
        const ammo = ammoByWeapon[w.id] ?? w.ammo;
        const matchesWeapon =
          cooldownState.weaponId === undefined || cooldownState.weaponId === w.id;
        const coolingDown = matchesWeapon && cooldownState.until > now;

        return (
          <button
            key={w.id}
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelect(w.id);
            }}
            style={{
              minWidth: isMobile ? 42 : 64,
              minHeight: isMobile ? 40 : 48,
              padding: isMobile ? '3px 5px' : '6px 10px',
              borderRadius: 8,
              border: active
                ? '2px solid #38bdf8'
                : '1px solid rgba(148, 163, 184, 0.25)',
              background: active
                ? 'rgba(14, 116, 144, 0.78)'
                : 'rgba(30, 41, 59, 0.75)',
              color: '#f8fafc',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1,
              flexShrink: 0,
            }}
          >
            <span
              style={{
                fontSize: isMobile ? 10 : 11,
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              {isMobile ? `${idx + 1}` : `${idx + 1}. ${w.name}`}
            </span>
            <span
              style={{
                fontSize: isMobile ? 10 : 12,
                fontWeight: 800,
                color: coolingDown
                  ? '#fbbf24'
                  : ammo === 0
                    ? '#f87171'
                    : '#bae6fd',
              }}
            >
              {coolingDown && cooldownState.isReload
                ? 'RLD'
                : `${ammo}/${w.ammo}`}
            </span>
          </button>
        );
      })}

      {!isMobile && (
        <button
          type="button"
          onClick={onReload}
          style={{
            minHeight: 48,
            padding: '0 10px',
            borderRadius: 8,
            border: '1px solid rgba(251, 191, 36, 0.4)',
            background: 'rgba(180, 83, 9, 0.65)',
            color: '#fef3c7',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          R
        </button>
      )}
    </div>
  );
}
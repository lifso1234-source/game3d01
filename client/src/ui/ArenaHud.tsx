import { memo, type ReactElement } from 'react';

interface ArenaHudProps {
  username: string;
  hp: number;
  kills: number;
  deaths: number;
  deathFade: boolean;
  onLogout: () => void;
}

function ArenaHudComponent({
  username,
  hp,
  kills,
  deaths,
  deathFade,
  onLogout,
}: ArenaHudProps): ReactElement {
  return (
    <>
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          top: 10,
          right: 'max(12px, env(safe-area-inset-right))',
          zIndex: 25,
          padding: '6px 12px',
          background: 'rgba(15, 23, 42, 0.88)',
          border: '1px solid #334155',
          borderRadius: 999,
          color: '#f8fafc',
          fontFamily: 'system-ui, sans-serif',
          fontSize: '0.8rem',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <span style={{ color: '#38bdf8', fontWeight: 700 }}>{username}</span>
        <span>
          HP:{' '}
          <strong style={{ color: hp <= 30 ? '#ef4444' : '#22c55e' }}>
            {hp}
          </strong>
        </span>
        <span>
          Kills: <strong>{kills}</strong>
        </span>
        <span>
          Deaths: <strong>{deaths}</strong>
        </span>
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onLogout();
          }}
          style={{
            background: 'rgba(239, 68, 68, 0.2)',
            border: '1px solid rgba(248, 113, 113, 0.45)',
            color: '#fca5a5',
            borderRadius: 999,
            padding: '2px 8px',
            fontSize: '0.7rem',
            fontWeight: 700,
            cursor: 'pointer',
            touchAction: 'manipulation',
          }}
        >
          Exit
        </button>
      </div>

      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 60,
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background:
            'radial-gradient(circle, rgba(127, 29, 29, 0.55) 0%, rgba(9, 13, 22, 0.96) 85%)',
          opacity: deathFade ? 1 : 0,
          transition: deathFade
            ? 'opacity 0.15s ease-in'
            : 'opacity 0.75s ease-out',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: '1.8rem',
              fontWeight: 900,
              letterSpacing: '0.12em',
              color: '#fca5a5',
              textShadow: '0 0 20px rgba(239, 68, 68, 0.8)',
            }}
          >
            ELIMINATED
          </div>
          <div
            style={{
              marginTop: 6,
              fontSize: '0.85rem',
              fontWeight: 700,
              color: '#cbd5e1',
              letterSpacing: '0.06em',
            }}
          >
            RESPAWNING AT BASE...
          </div>
        </div>
      </div>
    </>
  );
}

export const ArenaHud = memo(ArenaHudComponent);
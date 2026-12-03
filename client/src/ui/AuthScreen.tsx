import { useState, type FormEvent } from 'react';
import { enterWithUsername, type AuthUser } from '../network/socket';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [username, setUsername] = useState(() => {
    try {
      const saved = localStorage.getItem('pixele_user');
      return saved ? (JSON.parse(saved) as AuthUser).username : '';
    } catch {
      return '';
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { token, user } = await enterWithUsername(username);
      onAuthenticated(token, user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'radial-gradient(circle at 50% 25%, #1e293b 0%, #090d16 75%)',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        color: '#f8fafc',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 360,
          background: 'rgba(15, 23, 42, 0.88)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(56, 189, 248, 0.3)',
          borderRadius: 18,
          padding: '28px 24px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <h1
            style={{
              margin: 0,
              fontSize: '1.65rem',
              fontWeight: 900,
              letterSpacing: '0.04em',
              background: 'linear-gradient(90deg, #38bdf8, #e879f9)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            PIXELE ARENA
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
            Enter your soldier name to join
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input
            type="text"
            autoFocus
            required
            minLength={2}
            maxLength={20}
            placeholder="Soldier name..."
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '12px 14px',
              borderRadius: 11,
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: 'rgba(2, 6, 23, 0.85)',
              color: '#f8fafc',
              fontSize: '1rem',
              textAlign: 'center',
              fontWeight: 600,
              outline: 'none',
            }}
          />

          {error && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 9,
                background: 'rgba(239, 68, 68, 0.16)',
                border: '1px solid rgba(248, 113, 113, 0.5)',
                color: '#fca5a5',
                fontSize: '0.8rem',
                fontWeight: 600,
                textAlign: 'center',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '12px 0',
              borderRadius: 11,
              border: 'none',
              background: loading ? '#334155' : 'linear-gradient(135deg, #38bdf8, #0284c7)',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '1rem',
              letterSpacing: '0.04em',
              cursor: loading ? 'wait' : 'pointer',
              boxShadow: '0 8px 20px rgba(2, 132, 199, 0.4)',
            }}
          >
            {loading ? 'Joining...' : 'PLAY'}
          </button>
        </form>
      </div>
    </div>
  );
}
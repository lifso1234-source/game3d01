import { useEffect, useState, type FormEvent } from "react";
import { enterWithUsername, type AuthUser } from "../network/socket";
import { DEFAULT_WEAPONS, type WeaponConfig } from "../types/weapon";
import { POTIONS, isValidPotionId, type PotionId } from "../types/potion";

interface AuthScreenProps {
  weapons?: WeaponConfig[];
  onAuthenticated: (
    token: string,
    user: AuthUser,
    loadoutIds: number[],
    potionId: PotionId,
  ) => void;
}

export function AuthScreen({
  weapons = DEFAULT_WEAPONS,
  onAuthenticated,
}: AuthScreenProps) {
  const [username, setUsername] = useState(() => {
    try {
      const saved = localStorage.getItem("pixele_user");
      return saved ? (JSON.parse(saved) as AuthUser).username : "";
    } catch {
      return "";
    }
  });

  const [loadoutIds, setLoadoutIds] = useState<number[]>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("pixele_loadout") || "null",
      );
      if (Array.isArray(saved) && saved.length === 3) return saved;
    } catch {}
    return [1, 2, 3];
  });

  const [potionId, setPotionId] = useState<PotionId>(() => {
    try {
      const saved = localStorage.getItem("pixele_potion");
      if (isValidPotionId(saved)) return saved;
    } catch {}
    return "speed";
  });

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggleWeapon = (id: number) => {
    setLoadoutIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const trimmed = username.trim();
    if (trimmed.length < 2 || trimmed.length > 20) {
      setError("Username must be between 2 and 20 characters.");
      return;
    }

    if (loadoutIds.length !== 3) {
      setError("Please select 3 weapons before entering.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const { token, user } = await enterWithUsername(trimmed);
      localStorage.setItem("pixele_loadout", JSON.stringify(loadoutIds));
      localStorage.setItem("pixele_potion", potionId);
      onAuthenticated(token, user, loadoutIds, potionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | undefined;

    const pingHealth = async (attempt = 0): Promise<void> => {
      try {
        const res = await fetch(`${import.meta.env.VITE_SERVER_URL}/health`, {
          method: "GET",
          cache: "no-store",
        });
        if (!res.ok && !cancelled && attempt < 2) {
          retryTimer = window.setTimeout(
            () => void pingHealth(attempt + 1),
            4000,
          );
        }
      } catch {
        if (!cancelled && attempt < 2) {
          retryTimer = window.setTimeout(
            () => void pingHealth(attempt + 1),
            4000,
          );
        }
      }
    };

    void pingHealth();

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
    };
  }, []);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background:
          "radial-gradient(circle at 50% 25%, #1e293b 0%, #090d16 75%)",
        fontFamily: "system-ui, -apple-system, sans-serif",
        color: "#f8fafc",
        overflowY: "auto",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "rgba(15, 23, 42, 0.9)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(56, 189, 248, 0.3)",
          borderRadius: 18,
          padding: "24px 20px",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.65)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 16 }}>
          <h1
            style={{
              margin: 0,
              fontSize: "1.6rem",
              fontWeight: 900,
              letterSpacing: "0.04em",
              background: "linear-gradient(90deg, #38bdf8, #e879f9)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            PIXELE ARENA
          </h1>
          <p
            style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#94a3b8" }}
          >
            Enter your name, pick 3 weapons &amp; 1 potion
          </p>
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <input
            type="text"
            autoFocus
            required
            minLength={2}
            maxLength={20}
            placeholder="User name..."
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "11px 14px",
              borderRadius: 11,
              border: "1px solid rgba(56, 189, 248, 0.4)",
              background: "rgba(2, 6, 23, 0.85)",
              color: "#f8fafc",
              fontSize: "1rem",
              textAlign: "center",
              fontWeight: 700,
              outline: "none",
            }}
          />

          {/* 3-Slot Weapon Loadout Picker */}
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "#cbd5e1",
                marginBottom: 8,
              }}
            >
              <span>SELECT GEAR</span>
              <span
                style={{
                  color: loadoutIds.length === 3 ? "#22c55e" : "#facc15",
                }}
              >
                {loadoutIds.length} / 3 Equipped
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: 8,
              }}
            >
              {weapons.map((w) => {
                const slotIndex = loadoutIds.indexOf(w.id);
                const selected = slotIndex !== -1;

                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => toggleWeapon(w.id)}
                    style={{
                      textAlign: "left",
                      padding: "9px 11px",
                      borderRadius: 10,
                      border: selected
                        ? "1.5px solid #38bdf8"
                        : "1px solid rgba(148, 163, 184, 0.25)",
                      background: selected
                        ? "rgba(56, 189, 248, 0.16)"
                        : "rgba(2, 6, 23, 0.72)",
                      color: "#f8fafc",
                      cursor: "pointer",
                      transition: "all 0.12s ease",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontWeight: 800,
                        fontSize: "0.88rem",
                      }}
                    >
                      <span>{w.name}</span>
                      {selected && (
                        <span
                          style={{
                            background: "#0284c7",
                            borderRadius: 999,
                            padding: "1px 7px",
                            fontSize: "0.68rem",
                            fontWeight: 800,
                          }}
                        >
                          #{slotIndex + 1}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        marginTop: 3,
                        fontSize: "0.72rem",
                        color: "#94a3b8",
                      }}
                    >
                      DMG {w.damage} · Ammo {w.ammo}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Potion Picker (45s cooldown) */}
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "#cbd5e1",
                marginBottom: 8,
              }}
            >
              <span>SELECT POTION</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>
                45s cooldown · Press Q
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: 8,
              }}
            >
              {POTIONS.map((p) => {
                const selected = potionId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPotionId(p.id)}
                    style={{
                      textAlign: "left",
                      padding: "8px 10px",
                      borderRadius: 10,
                      border: selected
                        ? `1.5px solid ${p.color}`
                        : "1px solid rgba(148, 163, 184, 0.25)",
                      background: selected
                        ? `${p.color}26`
                        : "rgba(2, 6, 23, 0.72)",
                      color: "#f8fafc",
                      cursor: "pointer",
                      transition: "all 0.12s ease",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontWeight: 800,
                        fontSize: "0.84rem",
                      }}
                    >
                      <span style={{ color: selected ? p.color : "#f8fafc" }}>
                        {p.name}
                      </span>
                      {selected && (
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            background: p.color,
                            boxShadow: `0 0 8px ${p.color}`,
                          }}
                        />
                      )}
                    </div>
                    <div
                      style={{
                        marginTop: 2,
                        fontSize: "0.7rem",
                        color: "#94a3b8",
                      }}
                    >
                      {p.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 9,
                background: "rgba(239, 68, 68, 0.16)",
                border: "1px solid rgba(248, 113, 113, 0.5)",
                color: "#fca5a5",
                fontSize: "0.8rem",
                fontWeight: 600,
                textAlign: "center",
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || loadoutIds.length !== 3}
            style={{
              padding: "12px 0",
              borderRadius: 11,
              border: "none",
              background:
                loading || loadoutIds.length !== 3
                  ? "#334155"
                  : "linear-gradient(135deg, #38bdf8, #0284c7)",
              color: "#ffffff",
              fontWeight: 800,
              fontSize: "1rem",
              letterSpacing: "0.04em",
              cursor:
                loading || loadoutIds.length !== 3 ? "not-allowed" : "pointer",
              boxShadow:
                loadoutIds.length === 3
                  ? "0 8px 20px rgba(2, 132, 199, 0.4)"
                  : "none",
            }}
          >
            {loading
              ? "Joining..."
              : loadoutIds.length === 3
                ? "PLAY"
                : `Pick ${3 - loadoutIds.length} More`}
          </button>
        </form>
      </div>
    </div>
  );
}

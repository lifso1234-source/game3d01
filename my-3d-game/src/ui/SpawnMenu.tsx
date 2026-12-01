import { useState } from "react";
import {
  computeShapeMass,
  type ShapeType,
  type SpawnConfig,
} from "../hooks/useSpawnedObjects";

interface SpawnMenuProps {
  onAdd: (config: SpawnConfig) => void;
  onClear: () => void;
  count: number;
}

const SHAPES: { type: ShapeType; label: string }[] = [
  { type: "box", label: "Cube" },
  { type: "sphere", label: "Sphere" },
  { type: "cylinder", label: "Cylinder" },
  { type: "cone", label: "Cone" },
];

const COLOR_PRESETS = [
  "#f97316",
  "#22c55e",
  "#38bdf8",
  "#a855f7",
  "#ec4899",
  "#facc15",
];

export function SpawnMenu({ onAdd, onClear, count }: SpawnMenuProps) {
  const [open, setOpen] = useState(false);
  const [shape, setShape] = useState<ShapeType>("box");
  const [size, setSize] = useState<number>(1.5);
  const [color, setColor] = useState<string>("#f97316");
  const [density, setDensity] = useState<number>(1);
  const [isMovable, setIsMovable] = useState<boolean>(true);
  const [position, setPosition] = useState<[number, number, number]>([
    0, 3, -5,
  ]);

  const previewMass = computeShapeMass(shape, size, density);

  const updateAxis = (axisIndex: 0 | 1 | 2, raw: string) => {
    const num = Number(raw);
    if (Number.isNaN(num)) return;
    setPosition((prev) => {
      const next: [number, number, number] = [...prev];
      next[axisIndex] = num;
      return next;
    });
  };

  const snapYToFloor = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const groundY =
      shape === "cone"
        ? Number((size * 0.6).toFixed(2))
        : Number((size * 0.5).toFixed(2));
    setPosition((prev) => [prev[0], groundY, prev[2]]);
  };

  const handleSpawn = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    onAdd({ shape, size, color, density, isMovable, position });
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        left: 16,
        zIndex: 20,
        fontFamily: "system-ui, sans-serif",
        color: "#f8fafc",
      }}
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          top: 16,
          left: 16,
          zIndex: 20,
          fontFamily: "system-ui, sans-serif",
          color: "#f8fafc",
        }}
      ></div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          top: 16,
          left: 16,
          zIndex: 20,
          fontFamily: "system-ui, sans-serif",
          color: "#f8fafc",
        }}
      ></div>

      <button
        onClick={(e) => {
          e.currentTarget.blur();
          setOpen((prev) => !prev);
        }}
        style={{
          padding: "10px 14px",
          background: "#0284c7",
          color: "white",
          border: "none",
          borderRadius: 8,
          fontWeight: 600,
          cursor: "pointer",
          boxShadow: "0 4px 12px rgba(0,0,0,0.35)",
        }}
      >
        {open ? "✕ Close Spawner" : "+ Add Mesh"} ({count})
      </button>

      {open && (
        <div
          style={{
            marginTop: 8,
            padding: 14,
            width: 255,
            background: "rgba(15, 23, 42, 0.94)",
            border: "1px solid #334155",
            borderRadius: 10,
            backdropFilter: "blur(6px)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            fontSize: "0.85rem",
          }}
        >
          {/* 1. Shape Selector */}
          <div>
            <div style={{ marginBottom: 4, color: "#94a3b8" }}>Shape</div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 6,
              }}
            >
              {SHAPES.map((item) => (
                <button
                  key={item.type}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShape(item.type);
                  }}
                  style={{
                    padding: "6px 8px",
                    background: shape === item.type ? "#0284c7" : "#1e293b",
                    color: "white",
                    border:
                      shape === item.type
                        ? "1px solid #38bdf8"
                        : "1px solid #475569",
                    borderRadius: 6,
                    cursor: "pointer",
                    fontWeight: shape === item.type ? 600 : 400,
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Size Slider */}
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#94a3b8" }}>Size</span>
              <strong>{size.toFixed(1)} m</strong>
            </div>
            <input
              type="range"
              min={0.5}
              max={5}
              step={0.25}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
            />
          </label>

          {/* 3. Coordinates (X, Y, Z) */}
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 4,
              }}
            >
              <span style={{ color: "#94a3b8" }}>Coordinates (X, Y, Z)</span>
              <button
                type="button"
                onClick={snapYToFloor}
                style={{
                  padding: "2px 6px",
                  fontSize: "0.72rem",
                  background: "#334155",
                  color: "#e2e8f0",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                }}
              >
                Floor Y
              </button>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr 1fr",
                gap: 6,
              }}
            >
              {(["X", "Y", "Z"] as const).map((label, idx) => (
                <label
                  key={label}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                    fontSize: "0.75rem",
                    color: "#94a3b8",
                  }}
                >
                  <span>{label}</span>
                  <input
                    type="number"
                    step={0.5}
                    value={position[idx]}
                    onChange={(e) =>
                      updateAxis(idx as 0 | 1 | 2, e.target.value)
                    }
                    onKeyDown={(e) => e.stopPropagation()} // Prevents WASD/E typing from moving player while editing numbers
                    style={{
                      width: "100%",
                      padding: "5px 6px",
                      background: "#1e293b",
                      color: "#f8fafc",
                      border: "1px solid #475569",
                      borderRadius: 5,
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          {/* 4. Color Swatches + Picker */}
          <div>
            <div style={{ marginBottom: 4, color: "#94a3b8" }}>Color</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {COLOR_PRESETS.map((swatch) => (
                <button
                  key={swatch}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setColor(swatch);
                  }}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    background: swatch,
                    border:
                      color === swatch
                        ? "2px solid white"
                        : "1px solid #475569",
                    cursor: "pointer",
                  }}
                />
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                style={{
                  width: 26,
                  height: 24,
                  padding: 0,
                  border: "none",
                  background: "transparent",
                  cursor: "pointer",
                }}
              />
            </div>
          </div>

          {/* 5. Movable Toggle */}
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={isMovable}
              onChange={(e) => setIsMovable(e.target.checked)}
            />
            <span>Movable (Dynamic Physics)</span>
          </label>

          {/* 6. Density Slider */}
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              opacity: isMovable ? 1 : 0.45,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#94a3b8" }}>Density</span>
              <strong>
                {density.toFixed(1)}{" "}
                {isMovable ? `(${previewMass} kg)` : "(Fixed)"}
              </strong>
            </div>
            <input
              type="range"
              min={0.2}
              max={10}
              step={0.2}
              disabled={!isMovable}
              value={density}
              onChange={(e) => setDensity(Number(e.target.value))}
            />
          </label>

          {/* Spawn & Clear Actions */}
          <button
            onClick={handleSpawn}
            style={{
              padding: "9px 12px",
              background: "#16a34a",
              color: "white",
              border: "none",
              borderRadius: 6,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Spawn Object
          </button>

          <button
            onClick={(e) => {
              e.currentTarget.blur();
              onClear();
            }}
            style={{
              padding: "6px 10px",
              background: "#7f1d1d",
              color: "#fecaca",
              border: "none",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: "0.8rem",
            }}
          >
            Clear All
          </button>
        </div>
      )}
    </div>
  );
}

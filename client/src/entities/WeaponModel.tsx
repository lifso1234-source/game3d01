import type { ReactElement } from 'react';
import type { WeaponDesign } from '../types/weapon';

export const DESIGN_COLORS: Record<WeaponDesign, string> = {
  'compact-cyan': '#38bdf8',
  'spread-orange': '#f97316',
  'heavy-red': '#ef4444',
  'rapid-yellow': '#facc15',
  'long-teal': '#14b8a6',
  'beam-magenta': '#e879f9',
};

export function WeaponModel({ design }: { design: WeaponDesign }): ReactElement {
  const accent = DESIGN_COLORS[design] ?? '#38bdf8';

  switch (design) {
    case 'spread-orange':
      return (
        <group position={[0.58, -0.05, -0.25]}>
          <mesh position={[0, -0.04, 0.22]} castShadow>
            <boxGeometry args={[0.14, 0.16, 0.36]} />
            <meshStandardMaterial color="#78350f" roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.03, -0.18]} castShadow>
            <boxGeometry args={[0.15, 0.13, 0.28]} />
            <meshStandardMaterial color={accent} roughness={0.5} />
          </mesh>
          <mesh position={[-0.035, 0.05, -0.22]} castShadow>
            <boxGeometry args={[0.055, 0.06, 0.65]} />
            <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.25} />
          </mesh>
          <mesh position={[0.035, 0.05, -0.22]} castShadow>
            <boxGeometry args={[0.055, 0.06, 0.65]} />
            <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.25} />
          </mesh>
        </group>
      );

    case 'heavy-red':
      return (
        <group position={[0.62, 0.12, -0.1]}>
          <mesh castShadow>
            <boxGeometry args={[0.24, 0.24, 1.15]} />
            <meshStandardMaterial color="#3f6212" metalness={0.4} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.6]}>
            <boxGeometry args={[0.28, 0.28, 0.1]} />
            <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, -0.62]}>
            <boxGeometry args={[0.18, 0.18, 0.16]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.2} />
          </mesh>
        </group>
      );

    case 'rapid-yellow':
      return (
        <group position={[0.56, -0.05, -0.22]}>
          <mesh castShadow>
            <boxGeometry args={[0.13, 0.16, 0.48]} />
            <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh position={[0, -0.18, -0.04]} castShadow>
            <boxGeometry args={[0.08, 0.26, 0.11]} />
            <meshStandardMaterial color={accent} metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.02, -0.32]}>
            <boxGeometry args={[0.07, 0.07, 0.18]} />
            <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      );

    case 'long-teal':
      return (
        <group position={[0.58, -0.04, -0.35]}>
          <mesh castShadow>
            <boxGeometry args={[0.12, 0.15, 0.55]} />
            <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.02, -0.55]} castShadow>
            <boxGeometry args={[0.06, 0.06, 0.65]} />
            <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.14, -0.05]}>
            <boxGeometry args={[0.09, 0.09, 0.34]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.14, -0.23]}>
            <boxGeometry args={[0.07, 0.07, 0.03]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.6} />
          </mesh>
        </group>
      );

    case 'beam-magenta':
      return (
        <group position={[0.58, -0.04, -0.28]}>
          <mesh castShadow>
            <boxGeometry args={[0.15, 0.18, 0.62]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.02, -0.08]}>
            <boxGeometry args={[0.17, 0.06, 0.52]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.8} />
          </mesh>
          <mesh position={[0, 0.02, -0.36]}>
            <boxGeometry args={[0.1, 0.1, 0.12]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={2.0} />
          </mesh>
        </group>
      );

    case 'compact-cyan':
    default:
      return (
        <group position={[0.56, -0.06, -0.22]}>
          <mesh castShadow>
            <boxGeometry args={[0.11, 0.12, 0.36]} />
            <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.25} />
          </mesh>
          <mesh position={[0, -0.11, 0.1]} rotation={[0.2, 0, 0]} castShadow>
            <boxGeometry args={[0.1, 0.16, 0.11]} />
            <meshStandardMaterial color="#0f172a" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.07, -0.12]}>
            <boxGeometry args={[0.04, 0.03, 0.08]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.3} />
          </mesh>
        </group>
      );
  }
}
export function WeaponModel({ weaponId }: { weaponId: number }) {
  if (weaponId === 1) {
    return (
      <mesh position={[0.32, 0.05, 0.58]} castShadow>
        <boxGeometry args={[0.16, 0.18, 0.45]} />
        <meshStandardMaterial color="#38bdf8" metalness={0.5} roughness={0.3} />
      </mesh>
    );
  }

  if (weaponId === 2) {
    return (
      <group position={[0.32, 0.05, 0.65]}>
        <mesh position={[-0.06, 0, 0]} castShadow>
          <boxGeometry args={[0.1, 0.14, 0.65]} />
          <meshStandardMaterial color="#f97316" metalness={0.6} roughness={0.3} />
        </mesh>
        <mesh position={[0.06, 0, 0]} castShadow>
          <boxGeometry args={[0.1, 0.14, 0.65]} />
          <meshStandardMaterial color="#f97316" metalness={0.6} roughness={0.3} />
        </mesh>
      </group>
    );
  }

  return (
    <mesh position={[0.38, 0.25, 0.45]} rotation={[Math.PI / 2, 0, 0]} castShadow>
      <cylinderGeometry args={[0.18, 0.2, 1.05, 16]} />
      <meshStandardMaterial color="#ef4444" metalness={0.4} roughness={0.4} />
    </mesh>
  );
}
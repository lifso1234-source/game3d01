import { useCallback, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Physics, RigidBody } from '@react-three/rapier';
import { Grid } from '@react-three/drei';
import { Player } from './entities/Player';
import { Bullet } from './entities/Bullet';
import { DynamicProp } from './entities/DynamicProp';
import { MazeArena } from './entities/MazeArena';
import { SpawnMenu } from './ui/SpawnMenu';
import { MobileControls, type MobileInputState } from './ui/MobileControls';
import { useSpawnedObjects } from './hooks/useSpawnedObjects';

interface BulletData {
  id: number;
  position: [number, number, number];
  velocity: [number, number, number];
}

export function App() {
  const [bullets, setBullets] = useState<BulletData[]>([]);
  const { objects, addObject, clearObjects } = useSpawnedObjects();

  const mobileInputRef = useRef<MobileInputState>({ moveX: 0, moveY: 0 });
  const mobileActionsRef = useRef<{ jump: () => void; shoot: () => void }>({
    jump: () => {},
    shoot: () => {},
  });

  const registerMobileActions = useCallback(
    (actions: { jump: () => void; shoot: () => void }) => {
      mobileActionsRef.current = actions;
    },
    []
  );

  const handleShoot = useCallback(
    (position: [number, number, number], velocity: [number, number, number]) => {
      setBullets((prev) => [
        ...prev,
        { id: performance.now() + Math.random(), position, velocity },
      ]);
    },
    []
  );

  const handleExpire = useCallback((id: number) => {
    setBullets((prev) => prev.filter((b) => b.id !== id));
  }, []);

  return (
    <>
      <SpawnMenu
        onAdd={addObject}
        onClear={clearObjects}
        count={objects.length}
      />

      <MobileControls
        inputRef={mobileInputRef}
        onJump={() => mobileActionsRef.current.jump()}
        onShoot={() => mobileActionsRef.current.shoot()}
      />

      <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 8, 12], fov: 50 }}>
        <color attach="background" args={['#090d16']} />

        <ambientLight intensity={0.45} />
        <directionalLight
          position={[30, 50, 25]}
          intensity={1.6}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-85}
          shadow-camera-right={85}
          shadow-camera-top={85}
          shadow-camera-bottom={-85}
          shadow-camera-far={160}
        />

        <Grid
          position={[0, 0.01, 0]}
          args={[160, 160]}
          cellSize={1}
          cellThickness={0.75}
          cellColor="#1e293b"
          sectionSize={4}
          sectionThickness={1.5}
          sectionColor="#38bdf8"
          fadeDistance={110}
          fadeStrength={1.2}
        />

        <Physics>
          <Player
            onShoot={handleShoot}
            mobileInputRef={mobileInputRef}
            registerMobileActions={registerMobileActions}
          />
          <MazeArena />

          {bullets.map((b) => (
            <Bullet
              key={b.id}
              id={b.id}
              position={b.position}
              velocity={b.velocity}
              onExpire={handleExpire}
            />
          ))}

          {objects.map((obj) => (
            <DynamicProp key={obj.id} item={obj} />
          ))}

          <RigidBody type="fixed" name="fixed-wall">
            <mesh receiveShadow position={[0, -0.5, 0]}>
              <boxGeometry args={[160, 1, 160]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
          </RigidBody>
        </Physics>
      </Canvas>
    </>
  );
}

export default App;
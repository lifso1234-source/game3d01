import {
  useCallback,
  useRef,
  type ReactElement,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Physics, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { Grid } from '@react-three/drei';
import { Player } from './entities/Player';
import { Bullet } from './entities/Bullet';
import { LaserBeam } from './entities/LaserBeam';
import { DynamicProp } from './entities/DynamicProp';
import { MazeArena } from './entities/MazeArena';
import { RemotePlayer } from './entities/RemotePlayer';
import { SpawnMenu } from './ui/SpawnMenu';
import { MobileControls, type MobileInputState } from './ui/MobileControls';
import { WeaponBar } from './ui/WeaponBar';
import { ArenaHud } from './ui/ArenaHud';
import { AuthScreen } from './ui/AuthScreen';
import { useSpawnedObjects, type SpawnConfig } from './hooks/useSpawnedObjects';
import { useArenaSocket, type SyncedTransform } from './hooks/useArenaSocket';
import { socket } from './network/socket';

type BodyMap = Map<string, RapierRigidBody>;
type UpdateMap = Map<string, SyncedTransform>;

function PhysicsObjectsSync({
  bodiesRef,
  remoteUpdatesRef,
}: {
  bodiesRef: { current: BodyMap };
  remoteUpdatesRef: { current: UpdateMap };
}): null {
  const lastBroadcast = useRef(0);

  useFrame(() => {
    if (remoteUpdatesRef.current.size > 0) {
      remoteUpdatesRef.current.forEach((update, id) => {
        const rb = bodiesRef.current.get(id);
        if (rb && rb.isValid()) {
          rb.setTranslation(
            {
              x: update.position[0],
              y: update.position[1],
              z: update.position[2],
            },
            true
          );
          rb.setRotation(
            {
              x: update.quaternion[0],
              y: update.quaternion[1],
              z: update.quaternion[2],
              w: update.quaternion[3],
            },
            true
          );
          rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
          rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      });
      remoteUpdatesRef.current.clear();
    }

    const now = performance.now();
    if (now - lastBroadcast.current < 80) return;
    lastBroadcast.current = now;

    const moved: SyncedTransform[] = [];
    bodiesRef.current.forEach((rb, id) => {
      if (!rb.isValid() || rb.isSleeping()) return;
      const v = rb.linvel();
      const av = rb.angvel();
      const speedSq =
        v.x * v.x +
        v.y * v.y +
        v.z * v.z +
        av.x * av.x +
        av.y * av.y +
        av.z * av.z;

      if (speedSq > 0.15) {
        const t = rb.translation();
        const r = rb.rotation();
        moved.push({
          id,
          position: [t.x, t.y, t.z],
          quaternion: [r.x, r.y, r.z, r.w],
        });
      }
    });

    if (moved.length > 0) {
      socket.emit('world:syncObjects', moved);
    }
  });

  return null;
}

export function App(): ReactElement {
  const syncedBodiesRef = useRef<BodyMap>(new Map());
  const remoteUpdatesRef = useRef<UpdateMap>(new Map());

  const playerTransformRef = useRef<{
    position: [number, number, number];
    direction: [number, number, number];
  }>({
    position: [0, 2, 0],
    direction: [0, 0, -1],
  });

  const spawnClampRef = useRef<
    ((maxDist: number, halfDepth: number) => number | null) | null
  >(null);
  const lastBuildAtRef = useRef(0);

  const mobileInputRef = useRef<MobileInputState>({ moveX: 0, moveY: 0 });
  const mobileActionsRef = useRef<{ jump: () => void; shoot: () => void }>({
    jump: () => {},
    shoot: () => {},
  });

  const registerSyncedBody = useCallback(
    (id: string, body: RapierRigidBody | null) => {
      if (body) {
        syncedBodiesRef.current.set(id, body);
      } else {
        syncedBodiesRef.current.delete(id);
      }
    },
    []
  );

  const registerMobileActions = useCallback(
    (actions: { jump: () => void; shoot: () => void }) => {
      mobileActionsRef.current = actions;
    },
    []
  );

  const {
    objects,
    myCount,
    addObject,
    appendRemoteObject,
    removeObject,
    replaceAllObjects,
  } = useSpawnedObjects();

  const {
    authUser,
    stats,
    deathFade,
    bullets,
    laserBeams,
    remotePlayers,
    remoteTargetsRef,
    weapons,
    loadoutIds,
    equippedWeapons,
    activeWeapon,
    ammoByWeapon,
    cooldownState,
    handleSelectWeapon,
    handleConsumeAmmo,
    handleReload,
    handleShoot,
    handleLaserFire,
    handleExpire,
    handleLaserExpire,
    handleAuthenticated,
    handleLogout,
  } = useArenaSocket({
    appendRemoteObject,
    removeObject,
    replaceAllObjects,
    remoteUpdatesRef,
  });

  const handleAddInFront = useCallback(
    (config: Omit<SpawnConfig, 'position' | 'rotationY'>) => {
      const now = performance.now();
      if (now - lastBuildAtRef.current < 250) return;
      lastBuildAtRef.current = now;

      const { position: p, direction: d } = playerTransformRef.current;
      const desiredOffset = (2.2 + config.size * 0.6) * 2;
      const rotationY = Math.atan2(d[0], d[2]);

      const halfDepth =
        config.shape === 'wall'
          ? config.size * 0.15
          : config.shape === 'bridge'
            ? config.size * 1.2
            : config.size * 0.5;

      const clampedOffset = spawnClampRef.current
        ? spawnClampRef.current(desiredOffset, halfDepth)
        : desiredOffset;

      if (clampedOffset === null) return;

      const halfHeight =
        config.shape === 'tetrapod'
          ? config.size * 0.625
          : config.shape === 'bridge'
            ? 0.25
            : config.shape === 'wall'
              ? config.size * 0.4
              : config.size * 0.5;

      const spawnY = Math.max(p[1] - 0.5 + halfHeight, halfHeight);

      addObject({
        ...config,
        rotationY: Number(rotationY.toFixed(3)),
        position: [
          Number((p[0] + d[0] * clampedOffset).toFixed(2)),
          Number(spawnY.toFixed(2)),
          Number((p[2] + d[2] * clampedOffset).toFixed(2)),
        ],
      });
    },
    [addObject]
  );

  if (!authUser) {
    return (
      <AuthScreen
        weapons={weapons}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <>
      <SpawnMenu onAdd={handleAddInFront} count={myCount} />

      <ArenaHud
        username={authUser.username}
        hp={stats.hp}
        kills={stats.kills}
        deaths={stats.deaths}
        deathFade={deathFade}
        onLogout={handleLogout}
      />

      <WeaponBar
        weapons={equippedWeapons}
        activeWeaponId={activeWeapon.id}
        ammoByWeapon={ammoByWeapon}
        cooldownState={cooldownState}
        onSelect={handleSelectWeapon}
        onReload={handleReload}
      />

      <MobileControls
        inputRef={mobileInputRef}
        onJump={() => mobileActionsRef.current.jump()}
        onShoot={() => mobileActionsRef.current.shoot()}
      />

      <Canvas
        shadows
        dpr={[1, 1]}
        style={{ touchAction: 'none' }}
        camera={{ position: [0, 8, 12], fov: 50 }}
      >
        <color attach="background" args={['#090d16']} />

        <ambientLight intensity={0.45} />
        <directionalLight
          position={[30, 50, 25]}
          intensity={1.6}
          castShadow
          shadow-mapSize={[512, 512]}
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

        {laserBeams.map((beam) => (
          <LaserBeam
            key={beam.id}
            id={beam.id}
            start={beam.start}
            end={beam.end}
            onExpire={handleLaserExpire}
          />
        ))}

        <Physics gravity={[0, -15, 0]}>
          <PhysicsObjectsSync
            bodiesRef={syncedBodiesRef}
            remoteUpdatesRef={remoteUpdatesRef}
          />

          <Player
            activeWeapon={activeWeapon}
            equippedWeaponIds={loadoutIds}
            onConsumeAmmo={handleConsumeAmmo}
            onReload={handleReload}
            onSelectWeapon={handleSelectWeapon}
            onShoot={handleShoot}
            onLaserFire={handleLaserFire}
            mobileInputRef={mobileInputRef}
            registerMobileActions={registerMobileActions}
            playerTransformRef={playerTransformRef}
            spawnClampRef={spawnClampRef}
          />

          {Object.values(remotePlayers).map((rp) => (
            <RemotePlayer
              key={rp.id}
              data={rp}
              targetsRef={remoteTargetsRef}
            />
          ))}

          <MazeArena registerSyncedBody={registerSyncedBody} />

          {bullets.map((b) => (
            <Bullet
              key={b.id}
              id={b.id}
              ownerId={b.ownerId}
              weaponId={b.weaponId}
              position={b.position}
              velocity={b.velocity}
              onExpire={handleExpire}
            />
          ))}

          {objects.map((obj) => (
            <DynamicProp
              key={obj.id}
              item={obj}
              registerSyncedBody={registerSyncedBody}
            />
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
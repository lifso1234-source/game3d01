import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Physics, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import {
  CanvasTexture,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { Player } from './entities/Player';
import { Bullet } from './entities/Bullet';
import { LaserBeam } from './entities/LaserBeam';
import { DynamicProp } from './entities/DynamicProp';
import { MazeArena } from './entities/MazeArena';
import { RemotePlayer } from './entities/RemotePlayer';
import { HealthPacksManager } from './entities/HealthPack';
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
const EMPTY_SHAKE_MS = 170;

function createJungleFloorMaterial(): {
  texture: CanvasTexture;
  material: MeshStandardMaterial;
} {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9c8b6e';
  ctx.fillRect(0, 0, size, size);

  const tile = 64;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const shade = 144 + (((x * 13 + y * 29) >> 3) % 22);
      ctx.fillStyle = `rgb(${shade + 14}, ${shade + 2}, ${shade - 22})`;
      ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }

  ctx.fillStyle = 'rgba(34, 115, 52, 0.3)';
  for (let i = 0; i < 36; i++) {
    const x = (Math.abs(Math.sin(i * 17.73)) * size) % size;
    const y = (Math.abs(Math.cos(i * 53.19)) * size) % size;
    ctx.beginPath();
    ctx.arc(x, y, 3 + (i % 6), 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(24, 24);

  const material = new MeshStandardMaterial({
    map: texture,
    roughness: 0.88,
    metalness: 0.03,
  });

  return { texture, material };
}

function PhysicsObjectsSync({
  bodiesRef,
  remoteUpdatesRef,
}: {
  bodiesRef: { current: BodyMap };
  remoteUpdatesRef: { current: UpdateMap };
}): null {
  const lastBroadcast = useRef(0);
  const movedBufferRef = useRef<SyncedTransform[]>([]);
  const propTargetsRef = useRef(new Map());

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = performance.now();
    const targets = propTargetsRef.current;

    const updates = remoteUpdatesRef.current;
    if (updates.size > 0) {
      updates.forEach((update, id) => {
        targets.set(id, {
          pos: [update.position[0], update.position[1], update.position[2]],
          quat: [
            update.quaternion[0],
            update.quaternion[1],
            update.quaternion[2],
            update.quaternion[3],
          ],
          suppressBroadcastUntil: now + 180,
        });
      });
      updates.clear();
    }

    const alpha = 1 - Math.exp(-18 * dt);

    targets.forEach((target, id) => {
      const rb = bodiesRef.current.get(id);
      if (!rb || !rb.isValid()) {
        targets.delete(id);
        return;
      }

      const t = rb.translation();
      const nx = t.x + (target.pos[0] - t.x) * alpha;
      const ny = t.y + (target.pos[1] - t.y) * alpha;
      const nz = t.z + (target.pos[2] - t.z) * alpha;

      rb.setTranslation({ x: nx, y: ny, z: nz }, true);
      rb.setRotation(
        {
          x: target.quat[0],
          y: target.quat[1],
          z: target.quat[2],
          w: target.quat[3],
        },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);

      const dx = target.pos[0] - nx;
      const dy = target.pos[1] - ny;
      const dz = target.pos[2] - nz;
      if (
        dx * dx + dy * dy + dz * dz < 0.0004 &&
        now > target.suppressBroadcastUntil
      ) {
        targets.delete(id);
      }
    });

    if (now - lastBroadcast.current < 80) return;
    lastBroadcast.current = now;

    const moved = movedBufferRef.current;
    moved.length = 0;

    bodiesRef.current.forEach((rb, id) => {
      if (!rb.isValid() || rb.isSleeping()) return;
      const activeTarget = targets.get(id);
      if (activeTarget && now <= activeTarget.suppressBroadcastUntil) return;

      const v = rb.linvel();
      const av = rb.angvel();
      const speedSq =
        v.x * v.x +
        v.y * v.y +
        v.z * v.z +
        av.x * av.x +
        av.y * av.y +
        av.z * av.z;

      if (speedSq > 0.25) {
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
  const emptyShakeUntilRef = useRef(0);
  const [emptyShakeUntil, setEmptyShakeUntil] = useState(0);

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
    reloadState,
    potionId,
    potionState,
    activePotionRef,
    handleSelectWeapon,
    handleUsePotion,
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

  const healthPackCooldownsRef = useRef<Record<string, number>>({});
  const playerHpRef = useRef(100);

  useEffect(() => {
    if (typeof stats?.hp === 'number') {
      playerHpRef.current = stats.hp;
    }
  }, [stats?.hp]);

  useEffect(() => {
    const onConsumed = (payload: { packId?: string; cooldownMs?: number }) => {
      if (!payload?.packId) return;
      healthPackCooldownsRef.current[payload.packId] =
        typeof payload.cooldownMs === 'number' ? payload.cooldownMs : 60_000;
    };

    const onSync = (cooldowns: Record<string, number>) => {
      if (!cooldowns || typeof cooldowns !== 'object') return;
      Object.assign(healthPackCooldownsRef.current, cooldowns);
    };

    socket.on('healthPack:consumed', onConsumed);
    socket.on('healthPack:sync', onSync);

    return () => {
      socket.off('healthPack:consumed', onConsumed);
      socket.off('healthPack:sync', onSync);
    };
  }, []);

  const handleRequestHealthPackClaim = useCallback((packId: string) => {
    socket.emit(
      'healthPack:claim',
      { packId },
      (res?: { ok?: boolean; hp?: number }) => {
        if (res?.ok && typeof res.hp === 'number') {
          playerHpRef.current = Math.min(100, res.hp);
        }
      }
    );
  }, []);

  const triggerEmptyShake = useCallback(() => {
    const until = Math.max(
      emptyShakeUntilRef.current,
      performance.now() + EMPTY_SHAKE_MS
    );
    emptyShakeUntilRef.current = until;
    setEmptyShakeUntil(until);
  }, []);

  const floorAssets = useMemo(() => createJungleFloorMaterial(), []);

  useEffect(() => {
    return () => {
      floorAssets.texture.dispose();
      floorAssets.material.dispose();
    };
  }, [floorAssets]);

  const playerTransformRef = useRef<{
    position: [number, number, number];
    direction: [number, number, number];
  }>({
    position: [0, 2, 0],
    direction: [0, 0, -1],
  });

  const mobileLookDeltaRef = useRef<{ dx: number; dy: number }>({
    dx: 0,
    dy: 0,
  });

  const handleLookDelta = useCallback((dx: number, dy: number) => {
    mobileLookDeltaRef.current.dx += dx;
    mobileLookDeltaRef.current.dy += dy;
  }, []);

  const spawnClampRef = useRef<
    ((maxDist: number, halfDepth: number) => number | null) | null
  >(null);
  const lastBuildAtRef = useRef(0);

  const mobileInputRef = useRef<MobileInputState>({ moveX: 0, moveY: 0 });
  const mobileActionsRef = useRef<{ jump: () => void; shoot: () => void }>({
    jump: () => {},
    shoot: () => {},
  });
  const handleMobileJump = useCallback(() => {
    mobileActionsRef.current.jump();
  }, []);
  const handleMobileShoot = useCallback(() => {
    mobileActionsRef.current.shoot();
  }, []);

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
        potionId={potionId}
        potionState={potionState}
        onUsePotion={handleUsePotion}
        onLogout={handleLogout}
      />

      <WeaponBar
        weapons={equippedWeapons}
        activeWeaponId={activeWeapon.id}
        ammoByWeapon={ammoByWeapon}
        cooldownState={cooldownState}
        emptyShakeUntil={emptyShakeUntil}
        onEmptyFire={triggerEmptyShake}
        onSelect={handleSelectWeapon}
      />

      <MobileControls
        inputRef={mobileInputRef}
        onJump={handleMobileJump}
        onShoot={handleMobileShoot}
        onReload={handleReload}
        reloadState={reloadState}
        onUsePotion={handleUsePotion}
        potionId={potionId}
        potionState={potionState}
        onLookDelta={handleLookDelta}
      />

      <Canvas
        shadows
        dpr={[1, 1.5]}
        style={{ touchAction: 'none' }}
        camera={{ position: [0, 8, 12], fov: 50 }}
      >
        <color attach="background" args={['#87ceeb']} />
        <fog attach="fog" args={['#b8dfd8', 48, 165]} />

        <hemisphereLight args={['#bae6fd', '#166534', 1.05]} />
        <directionalLight
          position={[25, 55, 20]}
          intensity={1.55}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-65}
          shadow-camera-right={65}
          shadow-camera-top={65}
          shadow-camera-bottom={-65}
          shadow-camera-far={112}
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

        <Physics gravity={[0, -15, 0]} timeStep="vary">
          <PhysicsObjectsSync
            bodiesRef={syncedBodiesRef}
            remoteUpdatesRef={remoteUpdatesRef}
          />

          <Player
            activeWeapon={activeWeapon}
            equippedWeaponIds={loadoutIds}
            activePotionRef={activePotionRef}
            onUsePotion={handleUsePotion}
            onConsumeAmmo={handleConsumeAmmo}
            onReload={handleReload}
            onSelectWeapon={handleSelectWeapon}
            onShoot={handleShoot}
            onLaserFire={handleLaserFire}
            onEmptyFire={triggerEmptyShake}
            emptyShakeUntilRef={emptyShakeUntilRef}
            mobileInputRef={mobileInputRef}
            mobileLookDeltaRef={mobileLookDeltaRef}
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

          <HealthPacksManager
            playerPosRef={{
              get current() {
                return playerTransformRef.current.position;
              },
            }}
            getPlayerHp={() => playerHpRef.current}
            onRequestClaim={handleRequestHealthPackClaim}
            externalCooldownsRef={healthPackCooldownsRef}
          />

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
            <mesh position={[0, -0.5, 0]} material={floorAssets.material}>
              <boxGeometry args={[112, 1, 112]} />
            </mesh>
          </RigidBody>
        </Physics>
      </Canvas>
    </>
  );
}
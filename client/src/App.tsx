import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Physics, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { Grid } from '@react-three/drei';
import { Player, type ProjectileSpawn } from './entities/Player';
import { Bullet } from './entities/Bullet';
import { DynamicProp } from './entities/DynamicProp';
import { MazeArena } from './entities/MazeArena';
import { RemotePlayer, type RemotePlayerData } from './entities/RemotePlayer';
import { SpawnMenu } from './ui/SpawnMenu';
import { MobileControls, type MobileInputState } from './ui/MobileControls';
import { WeaponBar } from './ui/WeaponBar';
import { DEFAULT_WEAPONS, type WeaponConfig } from './types/weapon';
import {
  computeShapeMass,
  useSpawnedObjects,
  type ShapeType,
  type SpawnConfig,
} from './hooks/useSpawnedObjects';
import { AuthScreen } from './ui/AuthScreen';
import {
  socket,
  connectSocketWithToken,
  logoutPlayer,
  type AuthUser,
} from './network/socket';
import { LaserBeam, type LaserBeamData } from './entities/LaserBeam';

interface BulletData {
  id: number;
  ownerId: string;
  weaponId: number;
  position: [number, number, number];
  velocity: [number, number, number];
}

interface DbPropPayload {
  id: string;
  ownerId?: string;
  shape: ShapeType;
  posX: number;
  posY: number;
  posZ: number;
  rotationY?: number;
  size: number;
  color: string;
  density: number;
  isMovable: boolean;
}

interface SyncedTransform {
  id: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

type BodyMap = Map<string, RapierRigidBody>;
type UpdateMap = Map<string, SyncedTransform>;

function PhysicsObjectsSync({
  bodiesRef,
  remoteUpdatesRef,
}: {
  bodiesRef: MutableRefObject<BodyMap>;
  remoteUpdatesRef: MutableRefObject<UpdateMap>;
}): null {
  const lastBroadcast = useRef(0);

  useFrame(() => {
    // 1. Apply incoming transforms pushed by other players
    if (remoteUpdatesRef.current.size > 0) {
      remoteUpdatesRef.current.forEach((update, id) => {
        const rb = bodiesRef.current.get(id);
        if (rb && rb.isValid()) {
          rb.setTranslation(
            { x: update.position[0], y: update.position[1], z: update.position[2] },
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

    // 2. Broadcast locally moved doors & dynamic props at ~15Hz
    const now = performance.now();
    if (now - lastBroadcast.current < 65) return;
    lastBroadcast.current = now;

    const moved: SyncedTransform[] = [];
    bodiesRef.current.forEach((rb, id) => {
      if (!rb.isValid() || rb.isSleeping()) return;
      const v = rb.linvel();
      const av = rb.angvel();
      const speedSq =
        v.x * v.x + v.y * v.y + v.z * v.z + av.x * av.x + av.y * av.y + av.z * av.z;

      if (speedSq > 0.02) {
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
  const [bullets, setBullets] = useState<BulletData[]>([]);
  const [remotePlayers, setRemotePlayers] = useState<Record<string, RemotePlayerData>>({});
  const [stats, setStats] = useState({ hp: 100, kills: 0, deaths: 0 });
  const [deathFade, setDeathFade] = useState(false);

  const [weapons, setWeapons] = useState<WeaponConfig[]>(DEFAULT_WEAPONS);
  const [loadoutIds, setLoadoutIds] = useState<number[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pixele_loadout') || 'null');
      if (Array.isArray(saved) && saved.length === 3) return saved;
    } catch { }
    return [1, 2, 3];
  });
  const [activeWeaponId, setActiveWeaponId] = useState<number>(() => loadoutIds[0] ?? 1);

  const ammoRef = useRef<Record<number, number>>({
    1: 12,
    2: 6,
    3: 3,
    4: 30,
    5: 4,
    6: 10,
  });
  const [ammoByWeapon, setAmmoByWeapon] = useState<Record<number, number>>({
    1: 12,
    2: 6,
    3: 3,
    4: 30,
    5: 4,
    6: 10,
  });
  const [cooldownState, setCooldownState] = useState({ until: 0, duration: 0 });

  const syncedBodiesRef = useRef<BodyMap>(new Map());
  const remoteUpdatesRef = useRef<UpdateMap>(new Map());

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

  const [laserBeams, setLaserBeams] = useState<LaserBeamData[]>([]);

  const playerTransformRef = useRef<{
    position: [number, number, number];
    direction: [number, number, number];
  }>({
    position: [0, 2, 0],
    direction: [0, 0, -1],
  });

  const registerSyncedBody = useCallback((id: string, body: RapierRigidBody | null) => {
    if (body) {
      syncedBodiesRef.current.set(id, body);
    } else {
      syncedBodiesRef.current.delete(id);
    }
  }, []);

  const {
    objects,
    myCount,
    addObject,
    appendRemoteObject,
    removeObject,
    replaceAllObjects,
  } = useSpawnedObjects();

  const mobileInputRef = useRef<MobileInputState>({ moveX: 0, moveY: 0 });
  const mobileActionsRef = useRef<{ jump: () => void; shoot: () => void }>({
    jump: () => { },
    shoot: () => { },
  });

  const registerMobileActions = useCallback(
    (actions: { jump: () => void; shoot: () => void }) => {
      mobileActionsRef.current = actions;
    },
    []
  );

  // Only the 3 weapons chosen on the entry screen
  const equippedWeapons = useMemo(() => {
    const picked = loadoutIds
      .map((id) => weapons.find((w) => w.id === id))
      .filter((w): w is WeaponConfig => Boolean(w));
    return picked.length === 3 ? picked : weapons.slice(0, 3);
  }, [weapons, loadoutIds]);

  const activeWeapon = useMemo(
    () =>
      equippedWeapons.find((w) => w.id === activeWeaponId) ??
      equippedWeapons[0] ??
      weapons[0],
    [equippedWeapons, activeWeaponId, weapons]
  );

  const handleSelectWeapon = useCallback((weaponId: number) => {
    setActiveWeaponId(weaponId);
    socket.emit('player:weapon', weaponId);
  }, []);

  const handleConsumeAmmo = useCallback(() => {
    const current = ammoRef.current[activeWeapon.id] ?? 0;
    if (current <= 0) return false;

    const nextCount = current - 1;
    ammoRef.current = { ...ammoRef.current, [activeWeapon.id]: nextCount };
    setAmmoByWeapon(ammoRef.current);
    return true;
  }, [activeWeapon.id]);

  const handleReload = useCallback(() => {
    const nextMap = { ...ammoRef.current, [activeWeapon.id]: activeWeapon.ammo };
    ammoRef.current = nextMap;
    setAmmoByWeapon(nextMap);
  }, [activeWeapon.id, activeWeapon.ammo]);

  const handleAddInFront = useCallback(
    (config: Omit<SpawnConfig, 'position' | 'rotationY'>) => {
      const { position: p, direction: d } = playerTransformRef.current;
      const forwardOffset = (2.2 + config.size * 0.6) * 2;
      const rotationY = Math.atan2(d[0], d[2]);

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
          Number((p[0] + d[0] * forwardOffset).toFixed(2)),
          Number(spawnY.toFixed(2)),
          Number((p[2] + d[2] * forwardOffset).toFixed(2)),
        ],
      });
    },
    [addObject]
  );


  // Connect authenticated WebSocket after name + 3-weapon loadout selection
  useEffect(() => {
    const token = localStorage.getItem('pixele_token');
    if (!authUser || !token) return;

    const onConnect = () => {
      socket.emit('player:join');
      socket.emit('player:loadout', loadoutIds);
      socket.emit('player:weapon', loadoutIds[0]);
    };

    const onConnectError = (err: Error) => {
      if (err.message.includes('Unauthorized')) {
        logoutPlayer();
        setAuthUser(null);
      }
    };

    socket.on('connect', onConnect);
    socket.on('connect_error', onConnectError);
    connectSocketWithToken(token);

    return () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
    };
  }, [authUser, loadoutIds]);

  // Multiplayer world & combat event listeners
  useEffect(() => {
    const mapDbProp = (pr: DbPropPayload) => ({
      id: pr.id,
      ownerId: pr.ownerId,
      shape: pr.shape,
      position: [pr.posX, pr.posY, pr.posZ] as [number, number, number],
      rotationY: pr.rotationY ?? 0,
      size: pr.size,
      color: pr.color,
      density: pr.density,
      isMovable: pr.isMovable,
      computedMass: pr.isMovable ? computeShapeMass(pr.shape, pr.size, pr.density) : Infinity,
    });

    socket.on('world:init', ({ self, players, props, weapons: dbWeapons }) => {
      setStats({ hp: self.hp, kills: self.kills, deaths: self.deaths });

      if (Array.isArray(dbWeapons) && dbWeapons.length > 0) {
        setWeapons(dbWeapons);
        const initialAmmo: Record<number, number> = {};
        for (const w of dbWeapons as WeaponConfig[]) {
          initialAmmo[w.id] = w.ammo;
        }
        ammoRef.current = initialAmmo;
        setAmmoByWeapon(initialAmmo);
      }

      const map: Record<string, RemotePlayerData> = {};
      for (const p of players) {
        if (p.socketId !== socket.id) {
          map[p.socketId] = {
            id: p.socketId,
            position: p.position,
            rotationY: p.rotationY,
            color: p.color,
            weaponId: p.weaponId ?? 1,
          };
        }
      }
      setRemotePlayers(map);
      replaceAllObjects((props as DbPropPayload[]).map(mapDbProp));
    });

    socket.on('player:joined', (p) => {
      if (p.socketId === socket.id) return;
      setRemotePlayers((prev) => ({
        ...prev,
        [p.socketId]: {
          id: p.socketId,
          position: p.position,
          rotationY: p.rotationY,
          color: p.color,
          weaponId: p.weaponId ?? 1,
        },
      }));
    });

    socket.on('player:moved', ({ socketId, position, velocity, rotationY }) => {
      setRemotePlayers((prev) => {
        const existing = prev[socketId];
        if (!existing) return prev;

        // Ignore stale pre-death movement packets for 250ms after respawn
        if (existing.respawnAt && performance.now() - existing.respawnAt < 250) {
          return prev;
        }

        return {
          ...prev,
          [socketId]: {
            ...existing,
            position,
            velocity: velocity ?? [0, 0, 0],
            rotationY,
          },
        };
      });
    });

    socket.on('player:weaponChanged', ({ socketId, weaponId }) => {
      setRemotePlayers((prev) =>
        prev[socketId] ? { ...prev, [socketId]: { ...prev[socketId], weaponId } } : prev
      );
    });

    socket.on(
      'player:shot',
      ({
        ownerId,
        weaponId,
        projectiles,
      }: {
        ownerId: string;
        weaponId: number;
        projectiles: ProjectileSpawn[];
      }) => {
        if (ownerId === socket.id) return;
        setBullets((prev) => [
          ...prev,
          ...projectiles.map((proj) => ({
            id: performance.now() + Math.random(),
            ownerId,
            weaponId,
            position: proj.position,
            velocity: proj.velocity,
          })),
        ]);
      }
    );

    socket.on('world:objectsSynced', (updates: SyncedTransform[]) => {
      for (const u of updates) {
        remoteUpdatesRef.current.set(u.id, u);
      }
    });

    socket.on('player:hp', ({ socketId, hp }) => {
      if (socketId === socket.id) {
        setStats((prev) => ({ ...prev, hp }));
      }
    });

    socket.on(
      'player:killed',
      ({ killerId, killerKills, victimId, victimDeaths, spawnPosition }) => {
        if (killerId === socket.id) {
          setStats((prev) => ({ ...prev, kills: killerKills }));
        }
        if (victimId === socket.id) {
          setStats((prev) => ({ ...prev, hp: 100, deaths: victimDeaths }));
          setDeathFade(true);
          setTimeout(() => setDeathFade(false), 900);
        } else if (spawnPosition) {
          setRemotePlayers((prev) =>
            prev[victimId]
              ? {
                ...prev,
                [victimId]: {
                  ...prev[victimId],
                  position: spawnPosition,
                  velocity: [0, 0, 0],
                  respawnAt: performance.now(),
                },
              }
              : prev
          );
        }
      }
    );

    socket.on('prop:added', (pr: DbPropPayload) => {
      appendRemoteObject(mapDbProp(pr));
    });

    socket.on('prop:removed', (id: string) => {
      removeObject(id);
    });

    socket.on('prop:cleared', () => {
      replaceAllObjects([]);
    });

    socket.on('player:left', (socketId: string) => {
      setRemotePlayers((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
    });

    return () => {
      socket.off('world:init');
      socket.off('player:joined');
      socket.off('player:moved');
      socket.off('player:weaponChanged');
      socket.off('player:shot');
      socket.off('world:objectsSynced');
      socket.off('player:hp');
      socket.off('player:killed');
      socket.off('prop:added');
      socket.off('prop:removed');
      socket.off('prop:cleared');
      socket.off('player:left');
    };
  }, [appendRemoteObject, removeObject, replaceAllObjects]);

  const handleShoot = useCallback(
    (weaponId: number, projectiles: ProjectileSpawn[], cooldownMs: number) => {
      const ownerId = socket.id ?? 'local';
      setCooldownState({
        until: performance.now() + cooldownMs,
        duration: cooldownMs,
      });

      setBullets((prev) => [
        ...prev,
        ...projectiles.map((proj) => ({
          id: performance.now() + Math.random(),
          ownerId,
          weaponId,
          position: proj.position,
          velocity: proj.velocity,
        })),
      ]);
      socket.emit('player:shoot', { weaponId, projectiles });
    },
    []
  );

  const handleExpire = useCallback((id: number) => {
    setBullets((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const handleLogout = useCallback(() => {
    logoutPlayer();
    setRemotePlayers({});
    setBullets([]);
    setAuthUser(null);
  }, []);

  if (!authUser) {
    return (
      <AuthScreen
        weapons={weapons}
        onAuthenticated={(token, user, chosenIds) => {
          setLoadoutIds(chosenIds);
          setActiveWeaponId(chosenIds[0]);
          setStats((prev) => ({
            ...prev,
            kills: user.kills,
            deaths: user.deaths,
          }));
          setAuthUser(user);
          connectSocketWithToken(token);
        }}
      />
    );
  }

  return (
    <>
      <SpawnMenu onAdd={handleAddInFront} count={myCount} />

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
        <span style={{ color: '#38bdf8', fontWeight: 700 }}>
          {authUser.username}
        </span>
        <span>
          HP:{' '}
          <strong style={{ color: stats.hp <= 30 ? '#ef4444' : '#22c55e' }}>
            {stats.hp}
          </strong>
        </span>
        <span>
          Kills: <strong>{stats.kills}</strong>
        </span>
        <span>
          Deaths: <strong>{stats.deaths}</strong>
        </span>
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            handleLogout();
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

      {/* Death & Respawn Screen Fade Overlay */}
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
          transition: deathFade ? 'opacity 0.15s ease-in' : 'opacity 0.75s ease-out',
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

      <Canvas shadows dpr={[1, 1.5]} camera={{ position: [0, 8, 12], fov: 50 }}>
        <color attach="background" args={['#090d16']} />

        <ambientLight intensity={0.45} />
        <directionalLight
          position={[30, 50, 25]}
          intensity={1.6}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-85}
          shadow-camera-right={85}
          shadow-camera-top={85}
          shadow-camera-bottom={-85}
          shadow-camera-far={160}
        />

        {laserBeams.map((beam) => (
          <LaserBeam
            key={beam.id}
            id={beam.id}
            start={beam.start}
            end={beam.end}
            onExpire={(beamId) =>
              setLaserBeams((prev) => prev.filter((b) => b.id !== beamId))
            }
          />
        ))}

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
            mobileInputRef={mobileInputRef}
            registerMobileActions={registerMobileActions}
            playerTransformRef={playerTransformRef}
            onLaserFire={({ start, end }) => {
              setLaserBeams((prev) => [
                ...prev,
                { id: performance.now() + Math.random(), start, end },
              ]);
              socket.emit('player:laser', { start, end });
            }}
          />

          {Object.values(remotePlayers).map((rp) => (
            <RemotePlayer key={rp.id} data={rp} />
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
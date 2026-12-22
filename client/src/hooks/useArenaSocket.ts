import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_WEAPONS, type WeaponConfig } from "../types/weapon";
import { isValidPotionId, type PotionId } from "../types/potion";
import type {
  RemoteMotionTarget,
  RemotePlayerData,
} from "../entities/RemotePlayer";
import type { ProjectileSpawn } from "./useWeaponFire";
import type { useSpawnedObjects } from "./useSpawnedObjects";
import {
  socket,
  connectSocketWithToken,
  logoutPlayer,
  type AuthUser,
} from "../network/socket";
import {
  type CategoryId,
  CATEGORIES,
} from "../types/category";

type SpawnedObjectsHook = ReturnType<typeof useSpawnedObjects>;
type SpawnedProp = Parameters<SpawnedObjectsHook["appendRemoteObject"]>[0];
type PropShape = SpawnedProp["shape"];

export interface BulletData {
  id: number;
  ownerId: string;
  weaponId: number;
  position: [number, number, number];
  velocity: [number, number, number];
}

export interface LaserBeamData {
  id: number;
  start: [number, number, number];
  end: [number, number, number];
}

export interface SyncedTransform {
  id: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

interface DbPropPayload {
  id: string;
  ownerId?: string;
  shape: PropShape;
  posX: number;
  posY: number;
  posZ: number;
  rotationY?: number;
  size: number;
  color: string;
  density: number;
  isMovable: boolean;
}

interface UseArenaSocketParams {
  appendRemoteObject: SpawnedObjectsHook["appendRemoteObject"];
  removeObject: SpawnedObjectsHook["removeObject"];
  replaceAllObjects: SpawnedObjectsHook["replaceAllObjects"];
  remoteUpdatesRef: { current: Map<string, SyncedTransform> };
}

function calcShapeMass(shape: string, size: number, density: number): number {
  const s = shape.toLowerCase();
  const volume =
    s === "wall"
      ? size * (size * 0.8) * (size * 0.3)
      : s === "bridge"
        ? size * 1.4 * 0.5 * (size * 2.4)
        : s === "ramp"
          ? size * size * size * 0.5
          : s === "tetrapod"
            ? size * size * size * 0.65
            : size * size * size;
  return Number((volume * density).toFixed(2));
}

const RELOAD_DURATION_MS = 2500;

const INITIAL_AMMO: Record<number, number> = DEFAULT_WEAPONS.reduce(
  (acc, w) => {
    acc[w.id] = w.ammo;
    return acc;
  },
  {} as Record<number, number>,
);

export function useArenaSocket({
  appendRemoteObject,
  removeObject,
  replaceAllObjects,
  remoteUpdatesRef,
}: UseArenaSocketParams) {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [stats, setStats] = useState({ hp: 100, kills: 0, deaths: 0 });
  const [deathFade, setDeathFade] = useState(false);

  const [bullets, setBullets] = useState<BulletData[]>([]);
  const [laserBeams, setLaserBeams] = useState<LaserBeamData[]>([]);
  const [remotePlayers, setRemotePlayers] = useState<
    Record<string, RemotePlayerData>
  >({});

  const remoteTargetsRef = useRef<Record<string, RemoteMotionTarget>>({});
  const localRespawnLockUntilRef = useRef(0);
  const nextEffectIdRef = useRef(1);

  const [weapons, setWeapons] = useState<WeaponConfig[]>(DEFAULT_WEAPONS);
  const [loadoutIds, setLoadoutIds] = useState<number[]>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("pixele_loadout") || "null",
      );
      if (Array.isArray(saved) && saved.length === 3) return saved;
    } catch {
      // Ignore malformed localStorage loadout
    }
    return [1, 2, 3];
  });
  const [potionId, setPotionId] = useState<PotionId>(() => {
    try {
      const saved = localStorage.getItem("pixele_potion");
      if (isValidPotionId(saved)) return saved;
    } catch {
      // Ignore malformed localStorage potion
    }
    return "speed";
  });

  const [categoryId] = useState<CategoryId>(() => {
    const validCategoryIds = new Set<string>(
      CATEGORIES.map((category) => category.id),
    );

    try {
      const savedCategory = localStorage.getItem("pixele_category");
      if (!savedCategory) return "tank";

      try {
        const parsedCategory: unknown = JSON.parse(savedCategory);
        if (
          typeof parsedCategory === "string" &&
          validCategoryIds.has(parsedCategory)
        ) {
          return parsedCategory as CategoryId;
        }
        if (
          typeof parsedCategory === "object" &&
          parsedCategory !== null &&
          "id" in parsedCategory &&
          typeof (parsedCategory as { id: unknown }).id === "string" &&
          validCategoryIds.has((parsedCategory as { id: string }).id)
        ) {
          return (parsedCategory as { id: string }).id as CategoryId;
        }
      } catch {
        const trimmedCategory = savedCategory.trim();
        if (validCategoryIds.has(trimmedCategory)) {
          return trimmedCategory as CategoryId;
        }
      }
    } catch {
      // ignore storage errors
    }
    return "tank";
  });

  const [potionState, setPotionState] = useState<{
    activeUntil: number;
    cooldownUntil: number;
  }>({ activeUntil: 0, cooldownUntil: 0 });
  const activePotionRef = useRef<{ id: PotionId; activeUntil: number }>({
    id: potionId,
    activeUntil: 0,
  });
  useEffect(() => {
    activePotionRef.current.id = potionId;
  }, [potionId]);
  const [activeWeaponId, setActiveWeaponId] = useState<number>(
    () => loadoutIds[0] ?? 1,
  );

  const ammoRef = useRef<Record<number, number>>({ ...INITIAL_AMMO });
  const [ammoByWeapon, setAmmoByWeapon] = useState<Record<number, number>>({
    ...INITIAL_AMMO,
  });
  const [cooldownState, setCooldownState] = useState<{
    weaponId?: number;
    until: number;
    duration: number;
    isReload?: boolean;
  }>({ until: 0, duration: 0 });
  const [reloadState, setReloadState] = useState<{
    weaponId: number;
    until: number;
    duration: number;
  }>({ weaponId: 0, until: 0, duration: RELOAD_DURATION_MS });
  const isReloadingRef = useRef(false);
  const reloadTimeoutRef = useRef<number | null>(null);

  const cancelReload = useCallback(() => {
    if (reloadTimeoutRef.current !== null) {
      window.clearTimeout(reloadTimeoutRef.current);
      reloadTimeoutRef.current = null;
    }
    isReloadingRef.current = false;
    setReloadState((prev) =>
      prev.until !== 0
        ? { weaponId: 0, until: 0, duration: RELOAD_DURATION_MS }
        : prev,
    );
  }, []);

  useEffect(() => cancelReload, [cancelReload]);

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
    [equippedWeapons, activeWeaponId, weapons],
  );

  const handleSelectWeapon = useCallback((weaponId: number) => {
    if (isReloadingRef.current) return;
    setActiveWeaponId(weaponId);
    socket.emit("player:weapon", weaponId);
  }, []);

  const handleUsePotion = useCallback(() => {
    const now = performance.now();
    if (now < potionState.cooldownUntil) return;
    socket.emit("player:usePotion");
  }, [potionState.cooldownUntil]);

  const handleConsumeAmmo = useCallback(() => {
    if (isReloadingRef.current) return false;
    const current = ammoRef.current[activeWeapon.id] ?? 0;
    if (current <= 0) return false;

    const nextCount = current - 1;
    ammoRef.current = { ...ammoRef.current, [activeWeapon.id]: nextCount };
    setAmmoByWeapon(ammoRef.current);
    return true;
  }, [activeWeapon.id]);

  const handleReload = useCallback(() => {
    if (isReloadingRef.current) return;
    const targetWeaponId = activeWeapon.id;
    const targetAmmo = activeWeapon.ammo;
    if ((ammoRef.current[targetWeaponId] ?? targetAmmo) >= targetAmmo) return;

    isReloadingRef.current = true;
    const until = performance.now() + RELOAD_DURATION_MS;
    setReloadState({
      weaponId: targetWeaponId,
      until,
      duration: RELOAD_DURATION_MS,
    });
    setCooldownState({
      weaponId: targetWeaponId,
      until,
      duration: RELOAD_DURATION_MS,
      isReload: true,
    });

    if (reloadTimeoutRef.current !== null) {
      window.clearTimeout(reloadTimeoutRef.current);
    }
    reloadTimeoutRef.current = window.setTimeout(() => {
      reloadTimeoutRef.current = null;
      isReloadingRef.current = false;
      const nextMap = {
        ...ammoRef.current,
        [targetWeaponId]: targetAmmo,
      };
      ammoRef.current = nextMap;
      setAmmoByWeapon(nextMap);
      setReloadState({
        weaponId: 0,
        until: 0,
        duration: RELOAD_DURATION_MS,
      });
    }, RELOAD_DURATION_MS);
  }, [activeWeapon.id, activeWeapon.ammo]);

  useEffect(() => {
    const token = localStorage.getItem("pixele_token");
    if (!authUser || !token) return;

    const onConnect = () => {
      socket.emit("player:join", { loadoutIds, potionId, categoryId });
      socket.emit("player:loadout", loadoutIds);
      socket.emit("player:weapon", loadoutIds[0]);
      socket.emit("player:potion", potionId);
    };

    const onConnectError = (err: Error) => {
      if (err.message.includes("Unauthorized")) {
        logoutPlayer();
        setAuthUser(null);
      }
    };

    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);

    if (socket.connected) {
      onConnect();
    } else {
      connectSocketWithToken(token);
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("connect_error", onConnectError);
    };
  }, [authUser, loadoutIds, potionId]);

  useEffect(() => {
    const mapDbProp = (pr: DbPropPayload): SpawnedProp => ({
      id: pr.id,
      ownerId: pr.ownerId ?? "server",
      shape: pr.shape,
      position: [pr.posX, pr.posY, pr.posZ],
      rotationY: pr.rotationY ?? 0,
      size: pr.size,
      color: pr.color,
      density: pr.density,
      isMovable: pr.isMovable,
      computedMass: pr.isMovable
        ? calcShapeMass(pr.shape, pr.size, pr.density)
        : Infinity,
    });

    const onWorldInit = ({
      self,
      players,
      props,
      weapons: dbWeapons,
    }: {
      self: { hp: number; kills: number; deaths: number };
      players: Array<{
        socketId: string;
        username?: string;
        position: [number, number, number];
        rotationY: number;
        color: string;
        hp?: number;
        weaponId?: number;
        potionId?: PotionId;
        potionRemainingMs?: number;
      }>;
      props: DbPropPayload[];
      weapons?: WeaponConfig[];
    }) => {
      setStats({ hp: self.hp, kills: self.kills, deaths: self.deaths });

      if (Array.isArray(dbWeapons) && dbWeapons.length > 0) {
        setWeapons(dbWeapons);
        const initialAmmo: Record<number, number> = {};
        for (const w of dbWeapons) {
          initialAmmo[w.id] = w.ammo;
        }
        ammoRef.current = initialAmmo;
        setAmmoByWeapon(initialAmmo);
      }

      const map: Record<string, RemotePlayerData> = {};
      const targets: Record<string, RemoteMotionTarget> = {};
      const nowPerf = performance.now();
      for (const p of players) {
        if (p.socketId !== socket.id) {
          const hp = p.hp ?? 100;
          map[p.socketId] = {
            id: p.socketId,
            username: p.username ?? "Player",
            position: p.position,
            rotationY: p.rotationY,
            color: p.color,
            hp,
            weaponId: p.weaponId ?? 1,
          };
          targets[p.socketId] = {
            position: p.position,
            velocity: [0, 0, 0],
            rotationY: p.rotationY,
            hp,
            potionId: p.potionId,
            potionActiveUntil:
              p.potionRemainingMs && p.potionRemainingMs > 0
                ? nowPerf + p.potionRemainingMs
                : 0,
          };
        }
      }
      remoteTargetsRef.current = targets;
      setRemotePlayers(map);
      replaceAllObjects(props.map(mapDbProp));
    };

    const onPlayerJoined = (p: {
      socketId: string;
      username?: string;
      position: [number, number, number];
      rotationY: number;
      color: string;
      hp?: number;
      weaponId?: number;
      potionId?: PotionId;
      potionRemainingMs?: number;
    }) => {
      if (p.socketId === socket.id) return;
      const hp = p.hp ?? 100;
      remoteTargetsRef.current[p.socketId] = {
        position: p.position,
        velocity: [0, 0, 0],
        rotationY: p.rotationY,
        hp,
        potionId: p.potionId,
        potionActiveUntil:
          p.potionRemainingMs && p.potionRemainingMs > 0
            ? performance.now() + p.potionRemainingMs
            : 0,
      };
      setRemotePlayers((prev) => ({
        ...prev,
        [p.socketId]: {
          id: p.socketId,
          username: p.username ?? "Player",
          position: p.position,
          rotationY: p.rotationY,
          color: p.color,
          hp,
          weaponId: p.weaponId ?? 1,
        },
      }));
    };

    const onPlayerMoved = ({
      socketId,
      position,
      velocity,
      rotationY,
    }: {
      socketId: string;
      position: [number, number, number];
      velocity?: [number, number, number];
      rotationY: number;
    }) => {
      const target = remoteTargetsRef.current[socketId];
      if (!target) return;
      if (target.respawnAt && performance.now() - target.respawnAt < 250) {
        return;
      }
      target.position = position;
      target.velocity = velocity ?? [0, 0, 0];
      target.rotationY = rotationY;
    };

    const onWeaponChanged = ({
      socketId,
      weaponId,
    }: {
      socketId: string;
      weaponId: number;
    }) => {
      setRemotePlayers((prev) =>
        prev[socketId]
          ? { ...prev, [socketId]: { ...prev[socketId], weaponId } }
          : prev,
      );
    };

    const onPlayerShot = ({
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
        ...prev.slice(-35),
        ...projectiles.map((proj) => ({
          id: nextEffectIdRef.current++,
          ownerId,
          weaponId,
          position: proj.position,
          velocity: proj.velocity,
        })),
      ]);
    };

    const onPlayerLaser = ({
      start,
      end,
    }: {
      start: [number, number, number];
      end: [number, number, number];
    }) => {
      setLaserBeams((prev) => [
        ...prev.slice(-19),
        { id: nextEffectIdRef.current++, start, end },
      ]);
    };

    const onObjectsSynced = (updates: SyncedTransform[]) => {
      for (const u of updates) {
        remoteUpdatesRef.current.set(u.id, u);
      }
    };

    const onPlayerHp = ({ socketId, hp }: { socketId: string; hp: number }) => {
      if (socketId !== socket.id) {
        const target = remoteTargetsRef.current[socketId];
        if (target) {
          target.hp = hp;
        }
        return;
      }
      if (performance.now() < localRespawnLockUntilRef.current) return;
      setStats((prev) => ({ ...prev, hp }));
    };

    const onPlayerKilled = ({
      killerId,
      killerKills,
      victimId,
      victimDeaths,
      spawnPosition,
    }: {
      killerId: string | null;
      killerKills: number;
      victimId: string;
      victimDeaths: number;
      spawnPosition?: [number, number, number];
    }) => {
      if (killerId && killerId === socket.id) {
        setStats((prev) => ({ ...prev, kills: killerKills }));
      }
      if (victimId === socket.id) {
        localRespawnLockUntilRef.current = performance.now() + 600;
        cancelReload();
        activePotionRef.current.activeUntil = 0;
        setPotionState((prev) => ({ ...prev, activeUntil: 0 }));
        setStats((prev) => ({ ...prev, hp: 100, deaths: victimDeaths }));
        setDeathFade(true);
        setTimeout(() => setDeathFade(false), 900);
      } else if (spawnPosition && remoteTargetsRef.current[victimId]) {
        remoteTargetsRef.current[victimId] = {
          ...remoteTargetsRef.current[victimId],
          position: spawnPosition,
          velocity: [0, 0, 0],
          hp: 100,
          potionActiveUntil: 0,
          respawnAt: performance.now(),
        };
      }
    };

    const onPotionActivated = ({
      socketId,
      potionId: activatedId,
      durationMs,
      cooldownMs,
    }: {
      socketId: string;
      potionId: PotionId;
      durationMs: number;
      cooldownMs: number;
    }) => {
      const nowPerf = performance.now();
      if (socketId === socket.id) {
        activePotionRef.current = {
          id: activatedId,
          activeUntil: nowPerf + durationMs,
        };
        setPotionId(activatedId);
        setPotionState({
          activeUntil: nowPerf + durationMs,
          cooldownUntil: nowPerf + cooldownMs,
        });
        return;
      }
      const target = remoteTargetsRef.current[socketId];
      if (target) {
        target.potionId = activatedId;
        target.potionActiveUntil = nowPerf + durationMs;
      }
    };

    const onPotionEnded = ({ socketId }: { socketId: string }) => {
      if (socketId === socket.id) {
        activePotionRef.current.activeUntil = 0;
        setPotionState((prev) => ({ ...prev, activeUntil: 0 }));
        return;
      }
      const target = remoteTargetsRef.current[socketId];
      if (target) {
        target.potionActiveUntil = 0;
      }
    };

    const onPotionDenied = ({
      remainingCooldownMs,
    }: {
      remainingCooldownMs: number;
    }) => {
      setPotionState((prev) => ({
        ...prev,
        cooldownUntil: performance.now() + Math.max(0, remainingCooldownMs),
      }));
    };

    const onPropAdded = (pr: DbPropPayload) =>
      appendRemoteObject(mapDbProp(pr));
    const onPropRemoved = (id: string) => {
      removeObject(id);
      const localPrefix = socket.id ? `${socket.id.slice(0, 8)}_` : "";
      if (localPrefix && id.startsWith(localPrefix)) {
        removeObject(id.slice(localPrefix.length));
      }
    };
    const onPropCleared = () => replaceAllObjects([]);

    const onPlayerLeft = (socketId: string) => {
      delete remoteTargetsRef.current[socketId];
      setRemotePlayers((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
    };

    socket.on("world:init", onWorldInit);
    socket.on("player:joined", onPlayerJoined);
    socket.on("player:moved", onPlayerMoved);
    socket.on("player:weaponChanged", onWeaponChanged);
    socket.on("player:shot", onPlayerShot);
    socket.on("player:laser", onPlayerLaser);
    socket.on("world:objectsSynced", onObjectsSynced);
    socket.on("player:hp", onPlayerHp);
    socket.on("player:killed", onPlayerKilled);
    socket.on("player:potionActivated", onPotionActivated);
    socket.on("player:potionEnded", onPotionEnded);
    socket.on("player:potionDenied", onPotionDenied);
    socket.on("prop:added", onPropAdded);
    socket.on("prop:removed", onPropRemoved);
    socket.on("prop:cleared", onPropCleared);
    socket.on("player:left", onPlayerLeft);

    return () => {
      socket.off("world:init", onWorldInit);
      socket.off("player:joined", onPlayerJoined);
      socket.off("player:moved", onPlayerMoved);
      socket.off("player:weaponChanged", onWeaponChanged);
      socket.off("player:shot", onPlayerShot);
      socket.off("player:laser", onPlayerLaser);
      socket.off("world:objectsSynced", onObjectsSynced);
      socket.off("player:hp", onPlayerHp);
      socket.off("player:killed", onPlayerKilled);
      socket.off("player:potionActivated", onPotionActivated);
      socket.off("player:potionEnded", onPotionEnded);
      socket.off("player:potionDenied", onPotionDenied);
      socket.off("prop:added", onPropAdded);
      socket.off("prop:removed", onPropRemoved);
      socket.off("prop:cleared", onPropCleared);
      socket.off("player:left", onPlayerLeft);
    };
  }, [
    appendRemoteObject,
    cancelReload,
    remoteUpdatesRef,
    removeObject,
    replaceAllObjects,
  ]);

  const handleShoot = useCallback(
    (weaponId: number, projectiles: ProjectileSpawn[], cooldownMs: number) => {
      const ownerId = socket.id ?? "local";
      setCooldownState({
        until: performance.now() + cooldownMs,
        duration: cooldownMs,
      });

      if (projectiles.length > 0) {
        setBullets((prev) => [
          ...prev.slice(-35),
          ...projectiles.map((proj) => ({
            id: nextEffectIdRef.current++,
            ownerId,
            weaponId,
            position: proj.position,
            velocity: proj.velocity,
          })),
        ]);
        socket.emit("player:shoot", { weaponId, projectiles });
      }
    },
    [],
  );

  const handleLaserFire = useCallback(
    ({
      start,
      end,
    }: {
      start: [number, number, number];
      end: [number, number, number];
    }) => {
      setLaserBeams((prev) => [
        ...prev.slice(-19),
        { id: nextEffectIdRef.current++, start, end },
      ]);
      socket.emit("player:laser", { start, end });
    },
    [],
  );

  const handleExpire = useCallback((id: number) => {
    setBullets((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const handleLaserExpire = useCallback((id: number) => {
    setLaserBeams((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const handleAuthenticated = useCallback(
    (
      _token: string,
      user: AuthUser,
      chosenIds: number[],
      chosenPotion: PotionId,
    ) => {
      setLoadoutIds(chosenIds);
      setActiveWeaponId(chosenIds[0]);
      setPotionId(chosenPotion);
      activePotionRef.current = { id: chosenPotion, activeUntil: 0 };
      setPotionState({ activeUntil: 0, cooldownUntil: 0 });
      setStats((prev) => ({
        ...prev,
        kills: user.kills,
        deaths: user.deaths,
      }));
      setAuthUser(user);
    },
    [],
  );

  const handleLogout = useCallback(() => {
    cancelReload();
    logoutPlayer();
    remoteTargetsRef.current = {};
    setRemotePlayers({});
    setBullets([]);
    setLaserBeams([]);
    setAuthUser(null);
  }, [cancelReload]);

  return {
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
  };
}

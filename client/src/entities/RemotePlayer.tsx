import {
  memo,
  useEffect,
  useMemo,
  useRef,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { useFrame } from '@react-three/fiber';
import {
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import { DEFAULT_WEAPONS } from '../types/weapon';
import type { PotionId } from '../types/potion';
import { WeaponModel } from './WeaponModel';

export interface RemotePlayerData {
  id: string;
  username: string;
  position: [number, number, number];
  rotationY: number;
  color: string;
  hp: number;
  weaponId: number;
}

export interface RemoteMotionTarget {
  position: [number, number, number];
  velocity: [number, number, number];
  rotationY: number;
  hp?: number;
  potionId?: PotionId;
  potionActiveUntil?: number;
  respawnAt?: number;
}

interface RemotePlayerProps {
  data: RemotePlayerData;
  targetsRef?: MutableRefObject<Record<string, RemoteMotionTarget>>;
}

const MAX_HP = 100;
const PLATE_W = 256;
const PLATE_H = 72;

function getHealthColor(hp: number): string {
  if (hp > 60) return '#22c55e';
  if (hp > 30) return '#eab308';
  return '#ef4444';
}

function drawNameplate(
  ctx: CanvasRenderingContext2D,
  username: string,
  hp: number
): void {
  const clampedHp = Math.max(0, Math.min(MAX_HP, Math.round(hp)));
  const ratio = clampedHp / MAX_HP;
  const barColor = getHealthColor(clampedHp);

  ctx.clearRect(0, 0, PLATE_W, PLATE_H);

  // Username text with dark outline for readability against any background.
  const label = username.trim() || 'Player';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeText(label, PLATE_W / 2, 20);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(label, PLATE_W / 2, 20);

  // Health bar track.
  const barX = 18;
  const barY = 39;
  const barW = PLATE_W - 36;
  const barH = 22;
  const radius = 6;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, radius);
  ctx.fill();

  // Filled health bar.
  if (ratio > 0) {
    ctx.fillStyle = barColor;
    const fillW = Math.max(8, (barW - 4) * ratio);
    ctx.beginPath();
    ctx.roundRect(barX + 2, barY + 2, fillW, barH - 4, 4);
    ctx.fill();
  }

  // Border.
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, radius);
  ctx.stroke();

  // HP number centered inside the bar.
  const hpText = `${clampedHp}`;
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeText(hpText, PLATE_W / 2, barY + barH / 2 + 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(hpText, PLATE_W / 2, barY + barH / 2 + 1);
}

function RemotePlayerComponent({
  data,
  targetsRef,
}: RemotePlayerProps): ReactElement {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const nameplateRef = useRef<THREE.Sprite | null>(null);

  const currentPosRef = useRef(new THREE.Vector3(...data.position));
  const currentYawRef = useRef(data.rotationY);
  const initializedRef = useRef(false);
  const lastHpRef = useRef<number>(-1);
  const lastNameRef = useRef<string>('');

  const weaponDesign = useMemo(() => {
    const found = DEFAULT_WEAPONS.find((w) => w.id === data.weaponId);
    return found ? found.design : 'compact-cyan';
  }, [data.weaponId]);

  const plate = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = PLATE_W;
    canvas.height = PLATE_H;
    const ctx = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    return { canvas, ctx, texture };
  }, []);

  useEffect(() => {
    drawNameplate(plate.ctx, data.username, data.hp);
    plate.texture.needsUpdate = true;
    lastHpRef.current = data.hp;
    lastNameRef.current = data.username;
  }, [plate, data.username, data.hp]);

  useEffect(() => {
    return () => {
      plate.texture.dispose();
    };
  }, [plate]);

  useFrame((_state, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    const dt = Math.min(delta, 0.05);
    const live = targetsRef?.current[data.id];

    const targetPos = live ? live.position : data.position;
    const targetVel = live ? live.velocity : [0, 0, 0];
    const targetYaw = live ? live.rotationY : data.rotationY;

    // Hide player model and overhead nameplate while invisibility potion is active.
    const isInvisible =
      live?.potionId === 'invisibility' &&
      Boolean(live.potionActiveUntil && performance.now() < live.potionActiveUntil);
    if (meshGroupRef.current) {
      meshGroupRef.current.visible = !isInvisible;
    }
    if (nameplateRef.current) {
      nameplateRef.current.visible = !isInvisible;
    }

    // Repaint the overhead canvas only when HP or username actually changes.
    const liveHp = live?.hp ?? data.hp;
    if (liveHp !== lastHpRef.current || data.username !== lastNameRef.current) {
      drawNameplate(plate.ctx, data.username, liveHp);
      plate.texture.needsUpdate = true;
      lastHpRef.current = liveHp;
      lastNameRef.current = data.username;
    }

    if (!initializedRef.current) {
      currentPosRef.current.set(targetPos[0], targetPos[1], targetPos[2]);
      currentYawRef.current = targetYaw;
      initializedRef.current = true;
    }

    const predX = targetPos[0] + targetVel[0] * dt * 0.5;
    const predY = targetPos[1] + targetVel[1] * dt * 0.5;
    const predZ = targetPos[2] + targetVel[2] * dt * 0.5;

    const dx = predX - currentPosRef.current.x;
    const dy = predY - currentPosRef.current.y;
    const dz = predZ - currentPosRef.current.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq > 36) {
      currentPosRef.current.set(targetPos[0], targetPos[1], targetPos[2]);
    } else {
      const alpha = 1 - Math.exp(-18 * dt);
      currentPosRef.current.x += dx * alpha;
      currentPosRef.current.y += dy * alpha;
      currentPosRef.current.z += dz * alpha;
    }

    body.setNextKinematicTranslation({
      x: currentPosRef.current.x,
      y: currentPosRef.current.y,
      z: currentPosRef.current.z,
    });

    let yawDiff = targetYaw - currentYawRef.current;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    currentYawRef.current += yawDiff * (1 - Math.exp(-20 * dt));

    if (meshGroupRef.current) {
      meshGroupRef.current.rotation.y = currentYawRef.current;
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="kinematicPosition"
      position={data.position}
      userData={{ socketId: data.id }}
      colliders={false}
    >
      <CuboidCollider args={[0.45, 0.5, 0.45]} />
      <sprite ref={nameplateRef} position={[0, 1.15, 0]} scale={[1.9, 0.54, 1]}>
        <spriteMaterial
          map={plate.texture}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <group ref={meshGroupRef}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.9, 1, 0.9]} />
          <meshStandardMaterial color={data.color} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.2, -0.46]}>
          <boxGeometry args={[0.55, 0.2, 0.06]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive={data.color}
            emissiveIntensity={0.6}
          />
        </mesh>
        <WeaponModel design={weaponDesign} />
      </group>
    </RigidBody>
  );
}

export const RemotePlayer = memo(RemotePlayerComponent);
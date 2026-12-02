import { useCallback, useMemo, useRef, useState } from 'react';
import { socket } from '../network/socket';

export type ShapeType = 'ramp' | 'wall' | 'bridge' | 'tetrapod';

export interface SpawnConfig {
  shape: ShapeType;
  size: number;
  color: string;
  density: number;
  isMovable: boolean;
  position: [number, number, number];
  rotationY: number;
}

export interface SpawnedObject extends SpawnConfig {
  id: string;
  ownerId?: string;
  computedMass: number;
}

const MAX_MESHES_PER_PLAYER = 5;

export function computeShapeMass(shape: ShapeType, size: number, density: number): number {
  let volume = 1;
  switch (shape) {
    case 'ramp':
      // Triangular prism: 0.5 * width * height * length
      volume = 0.5 * size * size * (size * 1.5);
      break;
    case 'wall':
      // Barricade slab: width * height * thickness
      volume = (size * 1.4) * (size * 0.8) * 0.7;
      break;
    case 'bridge':
      // Flat catwalk plank: width * thickness * length
      volume = size * 0.45 * (size * 1.65);
      break;
case 'tetrapod':
      // 3 orthogonal intersecting beams (6 arms)
      volume = 3 * (size * 1.15) * (size * 0.28) * (size * 0.28);
      break;
  }
  return Number((volume * density).toFixed(2));
}

export function useSpawnedObjects() {
  const [objects, setObjects] = useState<SpawnedObject[]>([]);
  const objectsRef = useRef<SpawnedObject[]>([]);

  const syncState = useCallback((next: SpawnedObject[]) => {
    objectsRef.current = next;
    setObjects(next);
  }, []);

  const appendRemoteObject = useCallback(
    (obj: SpawnedObject) => {
      if (objectsRef.current.some((item) => item.id === obj.id)) return;
      syncState([...objectsRef.current, obj]);
    },
    [syncState]
  );

  const addObject = useCallback(
    (config: SpawnConfig) => {
      const myId = socket.id ?? 'local';
      const myActiveCount = objectsRef.current.filter(
        (item) => item.ownerId === myId
      ).length;

      if (myActiveCount >= MAX_MESHES_PER_PLAYER) return;

      const id = `${config.shape}-${performance.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newObj: SpawnedObject = {
        ...config,
        id,
        ownerId: myId,
        computedMass: config.isMovable
          ? computeShapeMass(config.shape, config.size, config.density)
          : Infinity,
      };

      appendRemoteObject(newObj);

      socket.emit('prop:add', {
        id,
        ownerId: myId,
        shape: config.shape,
        posX: config.position[0],
        posY: config.position[1],
        posZ: config.position[2],
        rotationY: config.rotationY,
        size: config.size,
        color: config.color,
        density: config.density,
        isMovable: config.isMovable,
      });
    },
    [appendRemoteObject]
  );

  const removeObject = useCallback(
    (id: string) => {
      syncState(objectsRef.current.filter((item) => item.id !== id));
    },
    [syncState]
  );

  const replaceAllObjects = useCallback(
    (nextObjects: SpawnedObject[]) => {
      syncState(nextObjects);
    },
    [syncState]
  );

  const clearObjects = useCallback(() => {
    socket.emit('prop:clear');
  }, []);

  const myCount = useMemo(() => {
    const myId = socket.id ?? 'local';
    return objects.filter((item) => item.ownerId === myId).length;
  }, [objects]);

  return {
    objects,
    myCount,
    addObject,
    appendRemoteObject,
    removeObject,
    replaceAllObjects,
    clearObjects,
  };
}
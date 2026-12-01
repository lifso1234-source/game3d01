import { useCallback, useState } from 'react';

export type ShapeType = 'box' | 'sphere' | 'cylinder' | 'cone';

export interface SpawnConfig {
  shape: ShapeType;
  size: number;
  color: string;
  density: number;
  isMovable: boolean;
  position: [number, number, number];
}

export interface SpawnedObject extends SpawnConfig {
  id: string;
  computedMass: number;
}

export function computeShapeMass(shape: ShapeType, size: number, density: number): number {
  let volume = 1;
  switch (shape) {
    case 'box':
      volume = size ** 3;
      break;
    case 'sphere':
      volume = (4 / 3) * Math.PI * (size * 0.5) ** 3;
      break;
    case 'cylinder':
      volume = Math.PI * (size * 0.5) ** 2 * size;
      break;
    case 'cone':
      volume = (1 / 3) * Math.PI * (size * 0.5) ** 2 * (size * 1.2);
      break;
  }
  return Number((volume * density).toFixed(2));
}

export function useSpawnedObjects() {
  const [objects, setObjects] = useState<SpawnedObject[]>([
    {
      id: 'init-box',
      shape: 'box',
      size: 2,
      color: '#f97316',
      density: 1,
      isMovable: true,
      position: [-4, 2, -6],
      computedMass: 8,
    },
  ]);

  const addObject = useCallback((config: SpawnConfig) => {
    const { shape, size, density, isMovable, position } = config;

    setObjects((prev) => [
      ...prev,
      {
        ...config,
        position: [...position],
        id: `${shape}-${performance.now()}-${Math.random().toString(36).slice(2, 6)}`,
        computedMass: isMovable ? computeShapeMass(shape, size, density) : Infinity,
      },
    ]);
  }, []);

  const clearObjects = useCallback(() => {
    setObjects([]);
  }, []);

  return { objects, addObject, clearObjects };
}
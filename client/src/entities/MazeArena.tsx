import { useMemo } from 'react';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';

interface WallCell {
  id: string;
  position: [number, number, number];
  size: [number, number, number];
  kind: 'wall' | 'movable' | 'climb';
  color: string;
}

interface MazeArenaProps {
  registerSyncedBody: (id: string, body: RapierRigidBody | null) => void;
}

const TILE_SIZE = 8;
const WALL_HEIGHT = 3.6;

const MAZE_BLUEPRINT = [
  '####################',
  '#123#....|....#321.#',
  '#2#3#.###.###.#3#2.#',
  '#1..|.#.....#.|..1.#',
  '###.###.121.###.####',
  '#.......232........#',
  '#.###-###.###-###..#',
  '#.#.....|...|...#..#',
  '#.#.123.#...#.321..#',
  '#...|...#...#...|..#',
  '#.#.321...1...123..#',
  '#.#.....#.2.#......#',
  '#.###-###.3.###-##.#',
  '#.......|...|......#',
  '#.123.###.#.###.321#',
  '#.2#..#...#...#..#2#',
  '#.1#..|...-...#..#1#',
  '#..####.12321.####.#',
  '#.......#...#......#',
  '####################',
];

export function MazeArena({ registerSyncedBody }: MazeArenaProps) {
  const cells = useMemo(() => {
    const generated: WallCell[] = [];
    const rows = MAZE_BLUEPRINT.length;
    const cols = MAZE_BLUEPRINT[0].length;
    const halfOffset = ((cols - 1) * TILE_SIZE) / 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const char = MAZE_BLUEPRINT[r][c];
        if (char === '.') continue;

        const x = c * TILE_SIZE - halfOffset;
        const z = r * TILE_SIZE - halfOffset;

        if (char === '#') {
          generated.push({
            id: `wall-${r}-${c}`,
            position: [x, WALL_HEIGHT / 2, z],
            size: [TILE_SIZE, WALL_HEIGHT, TILE_SIZE],
            kind: 'wall',
            color: '#334155',
          });
        }

        if (char === '-') {
          generated.push({
            id: `door-h-${r}-${c}`,
            position: [x, WALL_HEIGHT / 2, z],
            size: [TILE_SIZE - 0.3, WALL_HEIGHT, 0.9],
            kind: 'movable',
            color: '#f59e0b',
          });
        }

        if (char === '|') {
          generated.push({
            id: `door-v-${r}-${c}`,
            position: [x, WALL_HEIGHT / 2, z],
            size: [0.9, WALL_HEIGHT, TILE_SIZE - 0.3],
            kind: 'movable',
            color: '#f59e0b',
          });
        }

        if (char === '1' || char === '2' || char === '3') {
          const stepLevel = Number(char);
          const height = stepLevel * 1.2;
          const stepColors = ['#0284c7', '#0ea5e9', '#38bdf8'];

          generated.push({
            id: `climb-${r}-${c}`,
            position: [x, height / 2, z],
            size: [TILE_SIZE, height, TILE_SIZE],
            kind: 'climb',
            color: stepColors[stepLevel - 1],
          });
        }
      }
    }

    return generated;
  }, []);

  return (
    <group>
      {cells.map((cell) => {
        const isMovable = cell.kind === 'movable';

        return (
          <RigidBody
            key={cell.id}
            ref={isMovable ? (rb) => registerSyncedBody(cell.id, rb) : undefined}
            name={isMovable ? 'movable-wall' : 'fixed-wall'}
            type={isMovable ? 'dynamic' : 'fixed'}
            position={cell.position}
            density={isMovable ? 0.45 : 1}
            friction={isMovable ? 0.2 : 0.85}
          >
            <mesh castShadow receiveShadow>
              <boxGeometry args={cell.size} />
              <meshStandardMaterial
                color={cell.color}
                roughness={isMovable ? 0.35 : 0.7}
              />
            </mesh>
          </RigidBody>
        );
      })}
    </group>
  );
}
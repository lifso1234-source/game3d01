import { useMemo } from 'react';
import { RigidBody } from '@react-three/rapier';

interface WallCell {
  id: string;
  position: [number, number, number];
  size: [number, number, number];
  kind: 'wall' | 'movable' | 'climb';
  color: string;
}

const TILE_SIZE = 8; // 20 * 8m = 160m x 160m arena
const WALL_HEIGHT = 3.6;

// 20x20 Tactical Multi-Level Arena Blueprint:
// '#' = Immovable full-height wall (3.6m — reachable once you climb to step '2' or '3'!)
// '-' = Thin horizontal movable/blastable door (spans X, thin Z)
// '|' = Thin vertical movable/blastable door (thin X, spans Z)
// '1' = Climbable low block (1.2m high)
// '2' = Climbable mid block (2.4m high)
// '3' = Climbable high bridge/roof deck (3.6m high)
// '.' = Open ground corridor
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

export function MazeArena() {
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

        // 1. Standard Immovable Maze Wall
        if (char === '#') {
          generated.push({
            id: `wall-${r}-${c}`,
            position: [x, WALL_HEIGHT / 2, z],
            size: [TILE_SIZE, WALL_HEIGHT, TILE_SIZE],
            kind: 'wall',
            color: '#334155',
          });
        }

        // 2. Thin Horizontal Movable Door (spans corridor width, only 0.9m thick)
        if (char === '-') {
          generated.push({
            id: `door-h-${r}-${c}`,
            position: [x, WALL_HEIGHT / 2, z],
            size: [TILE_SIZE - 0.3, WALL_HEIGHT, 0.9],
            kind: 'movable',
            color: '#f59e0b',
          });
        }

        // 3. Thin Vertical Movable Door (0.9m thick, spans corridor height)
        if (char === '|') {
          generated.push({
            id: `door-v-${r}-${c}`,
            position: [x, WALL_HEIGHT / 2, z],
            size: [0.9, WALL_HEIGHT, TILE_SIZE - 0.3],
            kind: 'movable',
            color: '#f59e0b',
          });
        }

        // 4. Climbable Stepped Blocks ('1' = 1.2m, '2' = 2.4m, '3' = 3.6m)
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
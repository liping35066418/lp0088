const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const GRID_SIZE = 8;

const LEVELS = [
  {
    id: 1,
    name: '初级关卡',
    description: '搭建基础实验室布局，确保人员通行顺畅',
    gridSize: 6,
    entrance: { x: 0, y: 2 },
    exit: { x: 5, y: 2 },
    requirements: {
      labs: 2,
      corridors: '连通入口和出口',
      safety: true
    },
    availableComponents: {
      lab: 3,
      corridor: 12,
      buffer: 2,
      reagent: 1
    }
  },
  {
    id: 2,
    name: '中级关卡',
    description: '增加试剂储存室，注意安全隔离',
    gridSize: 7,
    entrance: { x: 0, y: 3 },
    exit: { x: 6, y: 3 },
    requirements: {
      labs: 3,
      reagents: 1,
      buffers: 2,
      safety: true,
      ventilation: true
    },
    availableComponents: {
      lab: 4,
      corridor: 15,
      buffer: 3,
      reagent: 2
    }
  },
  {
    id: 3,
    name: '高级关卡',
    description: '复杂园区布局，满足所有安全规范',
    gridSize: 8,
    entrance: { x: 0, y: 4 },
    exit: { x: 7, y: 4 },
    requirements: {
      labs: 4,
      reagents: 2,
      buffers: 3,
      safety: true,
      ventilation: true,
      isolation: true
    },
    availableComponents: {
      lab: 5,
      corridor: 20,
      buffer: 4,
      reagent: 3
    }
  }
];

function createEmptyGrid(size) {
  return Array(size).fill(null).map(() => Array(size).fill(null));
}

function getNeighbors(grid, x, y) {
  const neighbors = [];
  const directions = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [dx, dy] of directions) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < grid.length && ny >= 0 && ny < grid[0].length) {
      neighbors.push({ x: nx, y: ny, type: grid[ny][nx] });
    }
  }
  return neighbors;
}

function isWalkable(cell) {
  return cell === 'corridor' || cell === 'entrance' || cell === 'exit' || cell === 'buffer';
}

function isRoom(cell) {
  return cell === 'lab' || cell === 'reagent';
}

function findPath(grid, start, end) {
  const rows = grid.length;
  const cols = grid[0].length;
  const queue = [[start.x, start.y, []]];
  const visited = new Set();
  visited.add(`${start.x},${start.y}`);

  while (queue.length > 0) {
    const [x, y, path] = queue.shift();
    const currentPath = [...path, { x, y }];

    if (x === end.x && y === end.y) {
      return currentPath;
    }

    const neighbors = getNeighbors(grid, x, y);
    for (const neighbor of neighbors) {
      const key = `${neighbor.x},${neighbor.y}`;
      if (!visited.has(key) && isWalkable(neighbor.type)) {
        visited.add(key);
        queue.push([neighbor.x, neighbor.y, currentPath]);
      }
    }
  }

  return null;
}

function checkSafetyIsolation(grid) {
  const issues = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 'reagent') {
        const neighbors = getNeighbors(grid, x, y);
        const hasDirectLabAccess = neighbors.some(n => n.type === 'lab');
        if (hasDirectLabAccess) {
          issues.push({
            type: 'safety',
            x, y,
            message: `试剂储存室(${x},${y})与实验室直接相邻，缺少缓冲间隔离`
          });
        }
      }
    }
  }
  return issues;
}

function checkLabAccess(grid) {
  const issues = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 'lab') {
        const neighbors = getNeighbors(grid, x, y);
        const hasCorridorAccess = neighbors.some(n => isWalkable(n.type));
        if (!hasCorridorAccess) {
          issues.push({
            type: 'access',
            x, y,
            message: `实验室(${x},${y})没有通道连接，人员无法进入`
          });
        }
      }
    }
  }
  return issues;
}

function checkVentilation(grid) {
  const issues = [];
  const labPositions = [];
  const reagentPositions = [];

  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 'lab') labPositions.push({ x, y });
      if (grid[y][x] === 'reagent') reagentPositions.push({ x, y });
    }
  }

  const hasVentilation = (roomPos) => {
    const neighbors = getNeighbors(grid, roomPos.x, roomPos.y);
    return neighbors.some(n => n.type === 'buffer' || n.type === 'corridor');
  };

  for (const lab of labPositions) {
    if (!hasVentilation(lab)) {
      issues.push({
        type: 'ventilation',
        x: lab.x, y: lab.y,
        message: `实验室(${lab.x},${lab.y})缺少通风通道`
      });
    }
  }

  for (const reagent of reagentPositions) {
    if (!hasVentilation(reagent)) {
      issues.push({
        type: 'ventilation',
        x: reagent.x, y: reagent.y,
        message: `试剂储存室(${reagent.x},${reagent.y})缺少通风通道`
      });
    }
  }

  return issues;
}

function checkBufferConnection(grid) {
  const issues = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 'buffer') {
        const neighbors = getNeighbors(grid, x, y);
        const corridorCount = neighbors.filter(n => isWalkable(n.type) && n.type !== 'buffer').length;
        if (corridorCount < 1) {
          issues.push({
            type: 'buffer',
            x, y,
            message: `缓冲间(${x},${y})没有连接到通道`
          });
        }
      }
    }
  }
  return issues;
}

app.get('/api/levels', (req, res) => {
  res.json(LEVELS);
});

app.get('/api/levels/:id', (req, res) => {
  const level = LEVELS.find(l => l.id === parseInt(req.params.id));
  if (level) {
    res.json(level);
  } else {
    res.status(404).json({ error: '关卡不存在' });
  }
});

app.post('/api/validate', (req, res) => {
  const { grid, levelId, entrance, exit } = req.body;

  if (!grid || !Array.isArray(grid)) {
    return res.status(400).json({ error: '无效的网格数据' });
  }

  const level = LEVELS.find(l => l.id === levelId);
  if (!level) {
    return res.status(404).json({ error: '关卡不存在' });
  }

  const gridWithDoors = grid.map(row => [...row]);
  if (entrance && entrance.y >= 0 && entrance.y < gridWithDoors.length && 
      entrance.x >= 0 && entrance.x < gridWithDoors[0].length) {
    gridWithDoors[entrance.y][entrance.x] = 'entrance';
  }
  if (exit && exit.y >= 0 && exit.y < gridWithDoors.length && 
      exit.x >= 0 && exit.x < gridWithDoors[0].length) {
    gridWithDoors[exit.y][exit.x] = 'exit';
  }

  const path = findPath(gridWithDoors, entrance, exit);

  const safetyIssues = checkSafetyIsolation(grid);
  const accessIssues = checkLabAccess(grid);
  const ventilationIssues = checkVentilation(grid);
  const bufferIssues = checkBufferConnection(grid);

  const allIssues = [...safetyIssues, ...accessIssues, ...ventilationIssues, ...bufferIssues];

  let labCount = 0;
  let reagentCount = 0;
  let bufferCount = 0;
  let corridorCount = 0;

  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 'lab') labCount++;
      if (grid[y][x] === 'reagent') reagentCount++;
      if (grid[y][x] === 'buffer') bufferCount++;
      if (grid[y][x] === 'corridor') corridorCount++;
    }
  }

  const requirementChecks = {
    hasPath: path !== null,
    hasLabs: labCount >= (level.requirements.labs || 0),
    hasReagents: reagentCount >= (level.requirements.reagents || 0),
    hasBuffers: bufferCount >= (level.requirements.buffers || 0),
    noSafetyIssues: safetyIssues.length === 0,
    hasVentilation: ventilationIssues.length === 0,
    hasAccess: accessIssues.length === 0
  };

  const passed = Object.values(requirementChecks).every(v => v) && allIssues.length === 0;

  res.json({
    passed,
    path,
    issues: allIssues,
    stats: {
      labs: labCount,
      reagents: reagentCount,
      buffers: bufferCount,
      corridors: corridorCount
    },
    requirements: requirementChecks
  });
});

app.post('/api/simulate', (req, res) => {
  const { grid, entrance, exit } = req.body;

  const gridWithDoors = grid.map(row => [...row]);
  if (entrance) gridWithDoors[entrance.y][entrance.x] = 'entrance';
  if (exit) gridWithDoors[exit.y][exit.x] = 'exit';

  const path = findPath(gridWithDoors, entrance, exit);

  if (path) {
    res.json({ success: true, path });
  } else {
    res.json({ success: false, error: '无法找到通行动线' });
  }
});

const PORT = 9838;
app.listen(PORT, () => {
  console.log(`动线判定逻辑服务运行在端口 ${PORT}`);
});

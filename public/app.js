const API_BASE = 'http://localhost:9838/api';

const COMPONENTS = {
  lab: { name: '实验室', icon: '🔬', color: 'lab' },
  corridor: { name: '通道', icon: '🚶', color: 'corridor' },
  buffer: { name: '缓冲间', icon: '🚪', color: 'buffer' },
  reagent: { name: '试剂储存室', icon: '🧪', color: 'reagent' }
};

let currentLevel = null;
let grid = [];
let history = [];
let componentCounts = {};
let isSimulating = false;
let currentPath = null;
let draggedComponent = null;

const gridEl = document.getElementById('grid');
const levelSelectorEl = document.getElementById('levelSelector');
const componentsListEl = document.getElementById('componentsList');
const levelInfoEl = document.getElementById('levelInfo');
const statusBarEl = document.getElementById('statusBar');
const validationResultEl = document.getElementById('validationResult');
const statsGridEl = document.getElementById('statsGrid');
const undoBtn = document.getElementById('undoBtn');
const clearBtn = document.getElementById('clearBtn');
const validateBtn = document.getElementById('validateBtn');
const simulateBtn = document.getElementById('simulateBtn');
const successModal = document.getElementById('successModal');
const nextLevelBtn = document.getElementById('nextLevelBtn');

async function loadLevels() {
  try {
    const response = await fetch(`${API_BASE}/levels`);
    const levels = await response.json();
    renderLevelSelector(levels);
    if (levels.length > 0) {
      loadLevel(levels[0].id);
    }
  } catch (error) {
    console.error('加载关卡失败:', error);
    setStatus('无法连接到判定服务，请确认9838端口服务已启动', 'error');
  }
}

function renderLevelSelector(levels) {
  levelSelectorEl.innerHTML = levels.map(level => `
    <button class="level-btn ${currentLevel && currentLevel.id === level.id ? 'active' : ''}" data-level-id="${level.id}">
      <div class="level-name">第${level.id}关 - ${level.name}</div>
      <div class="level-desc">${level.description}</div>
    </button>
  `).join('');

  levelSelectorEl.querySelectorAll('.level-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const levelId = parseInt(btn.dataset.levelId);
      loadLevel(levelId);
    });
  });
}

async function loadLevel(levelId) {
  try {
    const response = await fetch(`${API_BASE}/levels/${levelId}`);
    const level = await response.json();
    currentLevel = level;
    
    grid = Array(level.gridSize).fill(null).map(() => Array(level.gridSize).fill(null));
    history = [];
    currentPath = null;
    
    componentCounts = { ...level.availableComponents };
    
    renderLevelInfo();
    renderGrid();
    renderComponents();
    renderStats();
    updateUndoButton();
    clearValidation();
    
    setStatus(`加载第${level.id}关：${level.name}`, 'info');
    
    const levelBtns = levelSelectorEl.querySelectorAll('.level-btn');
    levelBtns.forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.levelId) === levelId);
    });
  } catch (error) {
    console.error('加载关卡失败:', error);
  }
}

function renderLevelInfo() {
  if (!currentLevel) return;
  
  levelInfoEl.innerHTML = `
    <h3>第${currentLevel.id}关：${currentLevel.name}</h3>
    <p>${currentLevel.description} · 网格大小 ${currentLevel.gridSize}×${currentLevel.gridSize}</p>
  `;
}

function renderGrid() {
  if (!currentLevel) return;
  
  const size = currentLevel.gridSize;
  gridEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
  gridEl.innerHTML = '';
  
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = document.createElement('div');
      cell.className = 'grid-cell';
      cell.dataset.x = x;
      cell.dataset.y = y;
      
      const cellValue = grid[y][x];
      
      if (x === currentLevel.entrance.x && y === currentLevel.entrance.y) {
        cell.classList.add('entrance');
        cell.innerHTML = '🚪';
      } else if (x === currentLevel.exit.x && y === currentLevel.exit.y) {
        cell.classList.add('exit');
        cell.innerHTML = '🏁';
      } else if (cellValue && COMPONENTS[cellValue]) {
        cell.classList.add(cellValue, 'has-component');
        cell.innerHTML = COMPONENTS[cellValue].icon;
      }
      
      cell.addEventListener('dragover', handleDragOver);
      cell.addEventListener('dragleave', handleDragLeave);
      cell.addEventListener('drop', handleDrop);
      cell.addEventListener('click', () => handleCellClick(x, y));
      
      gridEl.appendChild(cell);
    }
  }
}

function renderComponents() {
  componentsListEl.innerHTML = Object.entries(COMPONENTS).map(([key, comp]) => {
    const count = componentCounts[key] || 0;
    const disabled = count <= 0;
    return `
      <div class="component-item ${disabled ? 'disabled' : ''}" 
           draggable="${!disabled}" 
           data-component="${key}">
        <div class="component-icon">${comp.icon}</div>
        <div class="component-info">
          <div class="component-name">${comp.name}</div>
          <div class="component-count">剩余: ${count}</div>
        </div>
      </div>
    `;
  }).join('');
  
  componentsListEl.querySelectorAll('.component-item').forEach(item => {
    item.addEventListener('dragstart', handleDragStart);
    item.addEventListener('dragend', handleDragEnd);
    item.addEventListener('click', () => {
      const compType = item.dataset.component;
      if (componentCounts[compType] > 0) {
        selectComponent(compType);
      }
    });
  });
}

function selectComponent(type) {
  draggedComponent = type;
  setStatus(`已选择 ${COMPONENTS[type].name}，点击空格放置`, 'info');
  
  document.querySelectorAll('.component-item').forEach(item => {
    item.style.outline = item.dataset.component === type ? '2px solid #667eea' : 'none';
  });
}

function handleDragStart(e) {
  const compType = e.currentTarget.dataset.component;
  if (componentCounts[compType] <= 0) {
    e.preventDefault();
    return;
  }
  draggedComponent = compType;
  e.dataTransfer.effectAllowed = 'move';
  e.currentTarget.style.opacity = '0.5';
}

function handleDragEnd(e) {
  e.currentTarget.style.opacity = '1';
  draggedComponent = null;
  
  document.querySelectorAll('.grid-cell').forEach(cell => {
    cell.classList.remove('drag-over');
  });
}

function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  
  const x = parseInt(e.currentTarget.dataset.x);
  const y = parseInt(e.currentTarget.dataset.y);
  
  if (canPlaceAt(x, y)) {
    e.currentTarget.classList.add('drag-over');
  }
}

function handleDragLeave(e) {
  e.currentTarget.classList.remove('drag-over');
}

function handleDrop(e) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  
  const x = parseInt(e.currentTarget.dataset.x);
  const y = parseInt(e.currentTarget.dataset.y);
  
  if (draggedComponent && canPlaceAt(x, y)) {
    placeComponent(x, y, draggedComponent);
  }
}

function handleCellClick(x, y) {
  if (isSimulating) return;
  
  const cellValue = grid[y][x];
  
  if (draggedComponent && canPlaceAt(x, y)) {
    placeComponent(x, y, draggedComponent);
    return;
  }
  
  if (cellValue && COMPONENTS[cellValue]) {
    removeComponent(x, y);
  }
}

function canPlaceAt(x, y) {
  if (!currentLevel) return false;
  if (x < 0 || x >= currentLevel.gridSize || y < 0 || y >= currentLevel.gridSize) return false;
  if (x === currentLevel.entrance.x && y === currentLevel.entrance.y) return false;
  if (x === currentLevel.exit.x && y === currentLevel.exit.y) return false;
  if (grid[y][x] !== null) return false;
  return true;
}

function placeComponent(x, y, type) {
  if (componentCounts[type] <= 0) {
    setStatus(`${COMPONENTS[type].name}已用完`, 'error');
    return;
  }
  
  history.push({
    action: 'place',
    x, y, type,
    previous: grid[y][x]
  });
  
  grid[y][x] = type;
  componentCounts[type]--;
  
  renderGrid();
  renderComponents();
  renderStats();
  updateUndoButton();
  clearPathHighlight();
  clearValidation();
  
  setStatus(`放置 ${COMPONENTS[type].name} 到 (${x}, ${y})`, 'info');
}

function removeComponent(x, y) {
  const type = grid[y][x];
  if (!type || !COMPONENTS[type]) return;
  
  history.push({
    action: 'remove',
    x, y, type
  });
  
  grid[y][x] = null;
  componentCounts[type]++;
  
  renderGrid();
  renderComponents();
  renderStats();
  updateUndoButton();
  clearPathHighlight();
  clearValidation();
  
  setStatus(`移除 ${COMPONENTS[type].name} 从 (${x}, ${y})`, 'info');
}

function undo() {
  if (history.length === 0) return;
  
  const lastAction = history.pop();
  
  if (lastAction.action === 'place') {
    grid[lastAction.y][lastAction.x] = lastAction.previous;
    componentCounts[lastAction.type]++;
  } else if (lastAction.action === 'remove') {
    grid[lastAction.y][lastAction.x] = lastAction.type;
    componentCounts[lastAction.type]--;
  }
  
  renderGrid();
  renderComponents();
  renderStats();
  updateUndoButton();
  clearPathHighlight();
  clearValidation();
  
  setStatus('已撤销上一步操作', 'info');
}

function clearGrid() {
  if (confirm('确定要清空所有组件吗？')) {
    grid = grid.map(row => row.map(() => null));
    history = [];
    componentCounts = { ...currentLevel.availableComponents };
    
    renderGrid();
    renderComponents();
    renderStats();
    updateUndoButton();
    clearPathHighlight();
    clearValidation();
    
    setStatus('已清空所有组件', 'info');
  }
}

function updateUndoButton() {
  undoBtn.disabled = history.length === 0;
}

async function validateLayout() {
  if (!currentLevel) return;
  
  validateBtn.disabled = true;
  setStatus('正在验证布局...', 'info');
  
  try {
    const response = await fetch(`${API_BASE}/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grid,
        levelId: currentLevel.id,
        entrance: currentLevel.entrance,
        exit: currentLevel.exit
      })
    });
    
    const result = await response.json();
    displayValidationResult(result);
    
    if (result.path) {
      currentPath = result.path;
      highlightPath(result.path);
      simulateBtn.disabled = false;
    } else {
      currentPath = null;
      simulateBtn.disabled = true;
    }
    
    if (result.passed) {
      setStatus('🎉 恭喜！布局满足所有规范要求', 'success');
      showSuccessModal();
    } else {
      setStatus('布局不符合规范，请检查判定结果', 'error');
    }
  } catch (error) {
    console.error('验证失败:', error);
    setStatus('验证失败，请确认服务已启动', 'error');
  } finally {
    validateBtn.disabled = false;
  }
}

function displayValidationResult(result) {
  const reqs = result.requirements;
  const items = [];
  
  items.push({
    pass: reqs.hasPath,
    text: '入口到出口有通行路径'
  });
  
  if (currentLevel.requirements.labs) {
    items.push({
      pass: reqs.hasLabs,
      text: `实验室数量达标 (${result.stats.labs}/${currentLevel.requirements.labs})`
    });
  }
  
  if (currentLevel.requirements.reagents) {
    items.push({
      pass: reqs.hasReagents,
      text: `试剂储存室数量达标 (${result.stats.reagents}/${currentLevel.requirements.reagents})`
    });
  }
  
  if (currentLevel.requirements.buffers) {
    items.push({
      pass: reqs.hasBuffers,
      text: `缓冲间数量达标 (${result.stats.buffers}/${currentLevel.requirements.buffers})`
    });
  }
  
  items.push({
    pass: reqs.noSafetyIssues,
    text: '安全隔离规范'
  });
  
  items.push({
    pass: reqs.hasVentilation,
    text: '通风分区规范'
  });
  
  items.push({
    pass: reqs.hasAccess,
    text: '所有房间有出入口'
  });
  
  validationResultEl.innerHTML = `
    ${items.map(item => `
      <div class="result-item ${item.pass ? 'pass' : 'fail'}">
        <span class="result-icon">${item.pass ? '✅' : '❌'}</span>
        <span class="result-text">${item.text}</span>
      </div>
    `).join('')}
    ${result.issues.length > 0 ? `
      <div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid #e2e8f0;">
        <div style="font-weight: 600; margin-bottom: 8px; color: #e53e3e;">详细问题：</div>
        ${result.issues.map(issue => `
          <div style="font-size: 0.75rem; color: #718096; padding: 4px 0;">
            • ${issue.message}
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}

function clearValidation() {
  validationResultEl.innerHTML = '<p class="placeholder">点击「验证布局」查看判定结果</p>';
  simulateBtn.disabled = true;
}

function highlightPath(path) {
  clearPathHighlight();
  
  if (!path) return;
  
  path.forEach((point, index) => {
    if (index === 0 || index === path.length - 1) return;
    
    const cell = document.querySelector(`.grid-cell[data-x="${point.x}"][data-y="${point.y}"]`);
    if (cell) {
      cell.classList.add('path-highlight');
    }
  });
}

function clearPathHighlight() {
  document.querySelectorAll('.grid-cell.path-highlight').forEach(cell => {
    cell.classList.remove('path-highlight');
  });
}

async function simulateRoute() {
  if (!currentPath || currentPath.length === 0) return;
  
  isSimulating = true;
  simulateBtn.disabled = true;
  validateBtn.disabled = true;
  setStatus('正在模拟人员动线...', 'info');
  
  const gridContainer = document.getElementById('gridContainer');
  const person = document.createElement('div');
  person.className = 'person';
  person.innerHTML = '👨‍🔬';
  
  const startCell = document.querySelector(`.grid-cell[data-x="${currentPath[0].x}"][data-y="${currentPath[0].y}"]`);
  const cellRect = startCell.getBoundingClientRect();
  const containerRect = gridContainer.getBoundingClientRect();
  
  person.style.left = (cellRect.left - containerRect.left + cellRect.width / 2 - 15) + 'px';
  person.style.top = (cellRect.top - containerRect.top + cellRect.height / 2 - 15) + 'px';
  
  gridContainer.appendChild(person);
  
  for (let i = 1; i < currentPath.length; i++) {
    const point = currentPath[i];
    const cell = document.querySelector(`.grid-cell[data-x="${point.x}"][data-y="${point.y}"]`);
    const cellRect = cell.getBoundingClientRect();
    const containerRect = gridContainer.getBoundingClientRect();
    
    person.style.left = (cellRect.left - containerRect.left + cellRect.width / 2 - 15) + 'px';
    person.style.top = (cellRect.top - containerRect.top + cellRect.height / 2 - 15) + 'px';
    
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  
  person.remove();
  isSimulating = false;
  simulateBtn.disabled = false;
  validateBtn.disabled = false;
  setStatus('动线模拟完成', 'success');
}

function renderStats() {
  const stats = {
    labs: 0,
    corridors: 0,
    buffers: 0,
    reagents: 0
  };
  
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 'lab') stats.labs++;
      if (grid[y][x] === 'corridor') stats.corridors++;
      if (grid[y][x] === 'buffer') stats.buffers++;
      if (grid[y][x] === 'reagent') stats.reagents++;
    }
  }
  
  statsGridEl.innerHTML = `
    <div class="stat-item">
      <div class="stat-icon">🔬</div>
      <div class="stat-value">${stats.labs}</div>
      <div class="stat-label">实验室</div>
    </div>
    <div class="stat-item">
      <div class="stat-icon">🚶</div>
      <div class="stat-value">${stats.corridors}</div>
      <div class="stat-label">通道</div>
    </div>
    <div class="stat-item">
      <div class="stat-icon">🚪</div>
      <div class="stat-value">${stats.buffers}</div>
      <div class="stat-label">缓冲间</div>
    </div>
    <div class="stat-item">
      <div class="stat-icon">🧪</div>
      <div class="stat-value">${stats.reagents}</div>
      <div class="stat-label">试剂室</div>
    </div>
  `;
}

function setStatus(text, type = 'info') {
  const statusText = statusBarEl.querySelector('.status-text');
  statusText.textContent = text;
  statusText.className = `status-text ${type}`;
}

function showSuccessModal() {
  successModal.classList.add('show');
}

function hideSuccessModal() {
  successModal.classList.remove('show');
}

function nextLevel() {
  hideSuccessModal();
  
  const nextId = currentLevel.id + 1;
  loadLevels().then(() => {
    loadLevel(nextId).catch(() => {
      setStatus('已是最后一关！', 'success');
    });
  });
}

undoBtn.addEventListener('click', undo);
clearBtn.addEventListener('click', clearGrid);
validateBtn.addEventListener('click', validateLayout);
simulateBtn.addEventListener('click', simulateRoute);
nextLevelBtn.addEventListener('click', nextLevel);

successModal.addEventListener('click', (e) => {
  if (e.target === successModal) {
    hideSuccessModal();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    undo();
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (document.activeElement.tagName !== 'INPUT') {
    }
  }
});

loadLevels();

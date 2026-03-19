import { useReducer, useEffect, useRef } from 'react'

// ─── Constants ───────────────────────────────────────────────────────────────
const MAP_W = 22
const MAP_H = 16
const TILE_SIZE = 44
const FOG_RADIUS = 5

const TILE = {
  VOID:       0,
  FLOOR:      1,
  WALL:       2,
  TORCH_WALL: 3,
  STAIRS:     4,
  ENTRANCE:   5,
}

const ENEMY_TYPES = {
  goblin:   { emoji: '👺', name: 'Goblin',   hp: 8,  attack: 3, defense: 0, xp: 5  },
  skeleton: { emoji: '💀', name: 'Skeleton', hp: 14, attack: 4, defense: 1, xp: 8  },
  orc:      { emoji: '👹', name: 'Orc',      hp: 22, attack: 6, defense: 2, xp: 15 },
  demon:    { emoji: '😈', name: 'Demon',    hp: 30, attack: 8, defense: 3, xp: 25 },
}

const ITEM_TYPES = {
  gold:   { emoji: '🪙', name: 'Gold' },
  potion: { emoji: '🧪', name: 'Health Potion' },
  sword:  { emoji: '⚔️',  name: 'Better Sword' },
  chest:  { emoji: '🗝️',  name: 'Treasure Chest' },
}

const FLOOR_MESSAGES = [
  'You descend into suffocating darkness…',
  'The air grows thick with rot and shadow…',
  'Something ancient watches from the deep…',
  'The walls bleed. You press onward…',
  'Even the torches seem afraid here…',
  'Your torch gutters. Something stirs ahead…',
]

// ─── Map Generation ──────────────────────────────────────────────────────────
function generateMap(floor) {
  const grid = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(TILE.VOID))
  const rooms = []

  const maxRooms = 6 + Math.min(floor, 3)
  for (let attempt = 0; attempt < 200 && rooms.length < maxRooms; attempt++) {
    const rw = 3 + Math.floor(Math.random() * 4)
    const rh = 3 + Math.floor(Math.random() * 3)
    const rx = 1 + Math.floor(Math.random() * (MAP_W - rw - 2))
    const ry = 1 + Math.floor(Math.random() * (MAP_H - rh - 2))

    const overlap = rooms.some(r =>
      rx < r.x + r.w + 1 && rx + rw + 1 > r.x &&
      ry < r.y + r.h + 1 && ry + rh + 1 > r.y
    )
    if (overlap) continue

    for (let y = ry; y < ry + rh; y++)
      for (let x = rx; x < rx + rw; x++)
        grid[y][x] = TILE.FLOOR

    rooms.push({ x: rx, y: ry, w: rw, h: rh })
  }

  // L-shaped corridors between consecutive rooms
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1], b = rooms[i]
    let cx = Math.floor(a.x + a.w / 2)
    let cy = Math.floor(a.y + a.h / 2)
    const bx = Math.floor(b.x + b.w / 2)
    const by = Math.floor(b.y + b.h / 2)
    while (cx !== bx) { grid[cy][cx] = TILE.FLOOR; cx += cx < bx ? 1 : -1 }
    while (cy !== by) { grid[cy][cx] = TILE.FLOOR; cy += cy < by ? 1 : -1 }
  }

  // Border walls + rare torch walls
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (grid[y][x] === TILE.VOID) {
        const adj = [[0,-1],[0,1],[-1,0],[1,0]]
        const nextToFloor = adj.some(([dx,dy]) => grid[y+dy]?.[x+dx] === TILE.FLOOR)
        if (nextToFloor)
          grid[y][x] = Math.random() < 0.07 ? TILE.TORCH_WALL : TILE.WALL
      }
    }
  }

  const entrancePos = roomCenter(rooms[0])
  const stairsPos   = roomCenter(rooms[rooms.length - 1])
  grid[entrancePos.y][entrancePos.x] = TILE.ENTRANCE
  grid[stairsPos.y][stairsPos.x]     = TILE.STAIRS

  return { grid, rooms, entrancePos, stairsPos }
}

function roomCenter(r) {
  return { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) }
}

// ─── Enemy Spawning ──────────────────────────────────────────────────────────
function spawnEnemies(rooms, grid, floor, entrancePos) {
  const typePool = floor < 2
    ? ['goblin','goblin','skeleton']
    : floor < 4
    ? ['goblin','skeleton','skeleton','orc']
    : ['skeleton','orc','orc','demon']

  const enemies = []
  rooms.slice(1).forEach((room, ri) => {
    const count = 1 + Math.floor(Math.random() * 2)
    for (let i = 0; i < count; i++) {
      let x, y, tries = 0
      do {
        x = room.x + 1 + Math.floor(Math.random() * Math.max(1, room.w - 2))
        y = room.y + 1 + Math.floor(Math.random() * Math.max(1, room.h - 2))
        tries++
      } while (
        tries < 30 &&
        (grid[y]?.[x] !== TILE.FLOOR ||
         enemies.some(e => e.x === x && e.y === y) ||
         (x === entrancePos.x && y === entrancePos.y))
      )
      if (tries >= 30) continue

      const type = typePool[Math.floor(Math.random() * typePool.length)]
      const base = ENEMY_TYPES[type]
      enemies.push({
        id: `e-${ri}-${i}-${Date.now()}-${Math.random()}`,
        type, emoji: base.emoji, x, y,
        hp:    base.hp     + floor * 2,
        maxHp: base.hp     + floor * 2,
        attack:  base.attack + Math.floor(floor / 2),
        defense: base.defense,
        xp: base.xp,
      })
    }
  })
  return enemies
}

// ─── Item Spawning ───────────────────────────────────────────────────────────
function spawnItems(rooms, grid, enemies, stairsPos, entrancePos) {
  const blocked = new Set(
    enemies.map(e => `${e.x},${e.y}`)
      .concat([`${stairsPos.x},${stairsPos.y}`, `${entrancePos.x},${entrancePos.y}`])
  )
  const items = []
  rooms.forEach((room, ri) => {
    if (ri === 0) return
    const roll = Math.random()
    const type = roll < 0.45 ? 'gold' : roll < 0.7 ? 'potion' : roll < 0.88 ? 'chest' : 'sword'
    let x, y, tries = 0
    do {
      x = room.x + Math.floor(Math.random() * room.w)
      y = room.y + Math.floor(Math.random() * room.h)
      tries++
    } while (tries < 30 && (grid[y]?.[x] !== TILE.FLOOR || blocked.has(`${x},${y}`)))
    if (tries >= 30) return
    blocked.add(`${x},${y}`)
    items.push({ id: `i-${ri}-${Date.now()}-${Math.random()}`, type, x, y })
  })
  return items
}

// ─── Fog of War ──────────────────────────────────────────────────────────────
function computeVisible(px, py) {
  const v = new Set()
  for (let dy = -FOG_RADIUS; dy <= FOG_RADIUS; dy++)
    for (let dx = -FOG_RADIUS; dx <= FOG_RADIUS; dx++)
      if (dx*dx + dy*dy <= FOG_RADIUS*FOG_RADIUS)
        v.add(`${px+dx},${py+dy}`)
  return v
}

// ─── Build a floor ───────────────────────────────────────────────────────────
function buildFloor(floor, prevPlayer) {
  const { grid, rooms, entrancePos, stairsPos } = generateMap(floor)
  const enemies = spawnEnemies(rooms, grid, floor, entrancePos)
  const items   = spawnItems(rooms, grid, enemies, stairsPos, entrancePos)

  const player = prevPlayer
    ? { ...prevPlayer, x: entrancePos.x, y: entrancePos.y, floor }
    : { x: entrancePos.x, y: entrancePos.y, hp: 30, maxHp: 30,
        attack: 5, defense: 1, gold: 0, floor: 1, xp: 0, level: 1 }

  const visible  = computeVisible(player.x, player.y)
  const revealed = new Set(visible)

  return {
    grid, player, enemies, items, visible, revealed,
    stairsPos, entrancePos,
    gameOver: false,
    message: FLOOR_MESSAGES[(floor - 1) % FLOOR_MESSAGES.length],
    hitFlash: null,
    turn: 'player',
  }
}

// ─── Reducer ─────────────────────────────────────────────────────────────────
function reducer(state, action) {
  switch (action.type) {
    case 'MOVE':    return handleMove(state, action.dx, action.dy)
    case 'RESTART': return buildFloor(1, null)
    case 'CLEAR_FLASH': return { ...state, hitFlash: null }
    default: return state
  }
}

function handleMove(state, dx, dy) {
  if (state.gameOver || state.turn !== 'player') return state

  const { player, grid, enemies, items } = state
  const nx = player.x + dx
  const ny = player.y + dy

  const tile = grid[ny]?.[nx]
  if (tile === undefined || tile === TILE.VOID || tile === TILE.WALL || tile === TILE.TORCH_WALL)
    return state

  // Attack enemy
  const eIdx = enemies.findIndex(e => e.x === nx && e.y === ny)
  if (eIdx !== -1) return resolveAttack(state, eIdx)

  // Move player
  let newPlayer = { ...player, x: nx, y: ny }
  let newItems  = items
  let message   = state.message

  // Collect item
  const iIdx = items.findIndex(it => it.x === nx && it.y === ny)
  if (iIdx !== -1) {
    const item = items[iIdx]
    newItems = items.filter((_, i) => i !== iIdx)
    if (item.type === 'gold') {
      const amt = 5 + Math.floor(Math.random() * 15)
      newPlayer = { ...newPlayer, gold: newPlayer.gold + amt }
      message = `Found ${amt} gold!`
    } else if (item.type === 'potion') {
      const heal = 8 + Math.floor(Math.random() * 8)
      newPlayer = { ...newPlayer, hp: Math.min(newPlayer.hp + heal, newPlayer.maxHp) }
      message = `Drank a health potion. +${heal} HP`
    } else if (item.type === 'chest') {
      const gold = 15 + Math.floor(Math.random() * 25)
      newPlayer = { ...newPlayer, gold: newPlayer.gold + gold }
      message = `Opened a chest! Found ${gold} gold!`
    } else if (item.type === 'sword') {
      newPlayer = { ...newPlayer, attack: newPlayer.attack + 2 }
      message = `Found a better sword! +2 ATK`
    }
  }

  // Stairs → next floor
  if (tile === TILE.STAIRS) {
    const nextFloor = player.floor + 1
    return buildFloor(nextFloor, { ...newPlayer, floor: nextFloor })
  }

  // Update fog
  const visible  = computeVisible(newPlayer.x, newPlayer.y)
  const revealed = new Set([...state.revealed, ...visible])

  return runEnemyTurns({
    ...state, player: newPlayer, items: newItems,
    visible, revealed, message, hitFlash: null,
  })
}

function resolveAttack(state, eIdx) {
  const { player, enemies } = state
  const enemy = enemies[eIdx]
  const dmg = Math.max(1, player.attack - enemy.defense + Math.floor(Math.random() * 3) - 1)
  const newHp = enemy.hp - dmg

  let newEnemies, message
  let newPlayer = { ...player }

  if (newHp <= 0) {
    newEnemies = enemies.filter((_, i) => i !== eIdx)
    newPlayer.xp += enemy.xp
    message = `Slew the ${ENEMY_TYPES[enemy.type].name}! (+${enemy.xp} XP)`
    // Level up
    const xpNeeded = newPlayer.level * 20
    if (newPlayer.xp >= xpNeeded) {
      newPlayer.xp     -= xpNeeded
      newPlayer.level  += 1
      newPlayer.maxHp  += 5
      newPlayer.hp      = Math.min(newPlayer.hp + 5, newPlayer.maxHp)
      newPlayer.attack += 1
      message += `  ✦ LEVEL UP! (Lv.${newPlayer.level})`
    }
  } else {
    newEnemies = enemies.map((e, i) => i === eIdx ? { ...e, hp: newHp } : e)
    message = `Hit ${ENEMY_TYPES[enemy.type].name} for ${dmg} dmg!`
  }

  return runEnemyTurns({
    ...state, player: newPlayer, enemies: newEnemies,
    message, hitFlash: `enemy-${enemy.id}`,
  })
}

function runEnemyTurns(state) {
  let { player, enemies, grid } = state
  let message  = state.message
  let hitFlash = state.hitFlash
  let gameOver = false

  const newEnemies = enemies.map(enemy => {
    const dist = Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y)

    if (dist === 1) {
      // Attack
      const dmg = Math.max(1, enemy.attack - player.defense + Math.floor(Math.random() * 3) - 1)
      player = { ...player, hp: Math.max(0, player.hp - dmg) }
      message  = `${ENEMY_TYPES[enemy.type].name} hits you for ${dmg}!`
      hitFlash = 'player'
      if (player.hp <= 0) gameOver = true
      return enemy
    } else if (dist <= 6) {
      // Pathfind toward player (greedy)
      const candidates = [[-1,0],[1,0],[0,-1],[0,1]]
        .map(([ex, ey]) => ({ ex: enemy.x+ex, ey: enemy.y+ey }))
        .filter(({ ex, ey }) => {
          const t = grid[ey]?.[ex]
          return (t === TILE.FLOOR || t === TILE.STAIRS || t === TILE.ENTRANCE) &&
            !enemies.some(e => e !== enemy && e.x === ex && e.y === ey) &&
            !(player.x === ex && player.y === ey)
        })
        .sort((a,b) =>
          (Math.abs(a.ex-player.x)+Math.abs(a.ey-player.y)) -
          (Math.abs(b.ex-player.x)+Math.abs(b.ey-player.y))
        )
      if (candidates.length > 0)
        return { ...enemy, x: candidates[0].ex, y: candidates[0].ey }
    }
    return enemy
  })

  const visible  = computeVisible(player.x, player.y)
  const revealed = new Set([...state.revealed, ...visible])

  return { ...state, player, enemies: newEnemies, message, hitFlash, gameOver, visible, revealed, turn: 'player' }
}

// ─── Tile helpers ─────────────────────────────────────────────────────────────
function getTileBg(tile) {
  switch (tile) {
    case TILE.FLOOR:
    case TILE.STAIRS:
    case TILE.ENTRANCE: return '#1a1220'
    default:            return '#0e0912'
  }
}

function getTileChar(tile) {
  if (tile === TILE.STAIRS)   return '🪜'
  if (tile === TILE.ENTRANCE) return '🚪'
  if (tile === TILE.FLOOR)    return '·'
  return ''
}

// ─── App ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, () => buildFloor(1, null))
  const flashTimer = useRef(null)

  useEffect(() => {
    const handler = e => {
      const dirs = {
        ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0],
        w:[0,-1], s:[0,1], a:[-1,0], d:[1,0],
        W:[0,-1], S:[0,1], A:[-1,0], D:[1,0],
      }
      const dir = dirs[e.key]
      if (dir) { e.preventDefault(); dispatch({ type:'MOVE', dx:dir[0], dy:dir[1] }) }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (state.hitFlash) {
      clearTimeout(flashTimer.current)
      flashTimer.current = setTimeout(() => dispatch({ type: 'CLEAR_FLASH' }), 320)
    }
  }, [state.hitFlash])

  const { grid, player, enemies, items, visible, revealed, gameOver, message } = state

  return (
    <div style={S.root}>
      <style>{CSS}</style>

      {/* Title bar */}
      <div style={S.titleRow}>
        <span style={S.title}>DUNGEON DESCENT</span>
        <span style={S.subtitle}>— Floor {player.floor} —</span>
      </div>

      <div style={S.main}>
        {/* MAP */}
        <div style={S.mapWrapper}>
          <div
            style={{
              ...S.mapGrid,
              gridTemplateColumns: `repeat(${MAP_W}, ${TILE_SIZE}px)`,
              gridTemplateRows:    `repeat(${MAP_H}, ${TILE_SIZE}px)`,
            }}
            className={state.hitFlash === 'player' ? 'player-flash' : ''}
          >
            {grid.map((row, y) => row.map((tile, x) => {
              const key  = `${x},${y}`
              const isVis = visible.has(key)
              const isRev = revealed.has(key)

              if (!isRev && tile !== TILE.TORCH_WALL && tile !== TILE.WALL)
                return <div key={key} style={S.void} />

              if (!isRev) return <div key={key} style={{ ...S.void }} />

              const opacity  = isVis ? 1 : 0.25
              const enemy    = isVis && enemies.find(e => e.x === x && e.y === y)
              const item     = isVis && items.find(it => it.x === x && it.y === y)
              const isPlayer = player.x === x && player.y === y
              const isTorch  = tile === TILE.TORCH_WALL
              const eFlash   = enemy && state.hitFlash === `enemy-${enemy.id}`

              return (
                <div
                  key={key}
                  style={{ ...S.tile, background: getTileBg(tile), opacity }}
                  className={isTorch ? 'torch' : ''}
                >
                  {isPlayer ? (
                    <span style={S.playerEmoji}>🧙</span>
                  ) : enemy ? (
                    <span className={eFlash ? 'enemy-flash' : ''} style={S.entity}
                          title={`${enemy.type} HP:${enemy.hp}/${enemy.maxHp}`}>
                      {enemy.emoji}
                      <span style={S.eHpBar}>
                        <span style={{ ...S.eHpFill, width: `${(enemy.hp/enemy.maxHp)*100}%` }} />
                      </span>
                    </span>
                  ) : item ? (
                    <span style={S.itemEmoji}>{ITEM_TYPES[item.type].emoji}</span>
                  ) : (
                    <span style={isTorch ? S.torchChar : S.tileChar}>
                      {isTorch ? '🔥' : getTileChar(tile)}
                    </span>
                  )}
                </div>
              )
            }))}
          </div>
          <div style={S.vignette} />
        </div>

        {/* STATS PANEL */}
        <div style={S.panel}>
          <PanelTitle>THE HERO</PanelTitle>

          <StatRow label="HP"    value={`${player.hp} / ${player.maxHp}`} />
          <Bar value={player.hp} max={player.maxHp} color="#c0392b" />

          <StatRow label="XP"    value={`${player.xp} / ${player.level * 20}`} />
          <Bar value={player.xp} max={player.level * 20} color="#8e44ad" />

          <Divider />
          <StatRow label="Level"  value={player.level}          gold />
          <StatRow label="ATK"    value={player.attack} />
          <StatRow label="DEF"    value={player.defense} />
          <StatRow label="Gold"   value={`🪙 ${player.gold}`}   gold />
          <StatRow label="Floor"  value={player.floor} />

          <Divider />
          <PanelTitle>ENEMIES</PanelTitle>
          {Object.entries(ENEMY_TYPES).map(([k,v]) => (
            <LegRow key={k} emoji={v.emoji} label={v.name} />
          ))}

          <Divider />
          <PanelTitle>LEGEND</PanelTitle>
          <LegRow emoji="🪜" label="Stairs down"   />
          <LegRow emoji="🚪" label="Entrance"      />
          <LegRow emoji="🪙" label="Gold"          />
          <LegRow emoji="🧪" label="Potion (+HP)"  />
          <LegRow emoji="🗝️" label="Chest"         />
          <LegRow emoji="⚔️" label="Sword (+ATK)"  />
          <LegRow emoji="🔥" label="Torch wall"    />

          <Divider />
          <div style={S.controls}>WASD / ↑↓←→ to move<br/>Walk into enemies to attack</div>
        </div>
      </div>

      {/* Message bar */}
      {message && (
        <div key={message} style={S.msgBar} className="msg-anim">
          {message}
        </div>
      )}

      {/* Death screen */}
      {gameOver && (
        <div style={S.deathOverlay}>
          <div style={S.deathBox}>
            <div style={S.deathTitle}>YOU HAVE FALLEN</div>
            <div style={S.deathSkull}>💀</div>
            <div style={S.deathStats}>
              <div>Floor reached: <b style={{color:'#d5c5a8'}}>{player.floor}</b></div>
              <div>Gold collected: <b style={{color:'#f1c40f'}}>🪙 {player.gold}</b></div>
              <div>Level reached: <b style={{color:'#d5c5a8'}}>{player.level}</b></div>
            </div>
            <div style={S.deathFlavour}>
              The darkness claims another soul…<br/>
              Your name shall not be remembered.
            </div>
            <button
              style={S.restartBtn}
              onClick={() => dispatch({ type: 'RESTART' })}
            >
              DESCEND AGAIN
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Panel sub-components ─────────────────────────────────────────────────────
const PanelTitle = ({ children }) => <div style={S.panelTitle}>{children}</div>
const Divider    = () => <div style={S.divider} />
const StatRow    = ({ label, value, gold }) => (
  <div style={S.statRow}>
    <span style={S.statLabel}>{label}</span>
    <span style={{ ...S.statValue, color: gold ? '#f1c40f' : '#d5c5a8' }}>{value}</span>
  </div>
)
const Bar = ({ value, max, color }) => (
  <div style={S.barTrack}>
    <div style={{ ...S.barFill, width:`${Math.max(0,Math.min(100,(value/max)*100))}%`, background:color }} />
  </div>
)
const LegRow = ({ emoji, label }) => (
  <div style={S.legRow}><span>{emoji}</span><span style={S.legLabel}>{label}</span></div>
)

// ─── CSS injected as string ───────────────────────────────────────────────────
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700;900&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0a0508; overflow: hidden; user-select: none; }

  @keyframes flicker {
    0%,100% { opacity:1;   filter:brightness(1);    }
    20%      { opacity:.78; filter:brightness(.65);  }
    50%      { opacity:1;   filter:brightness(1.15); }
    80%      { opacity:.85; filter:brightness(.9);   }
  }
  @keyframes flashRed {
    0%,100% { background:transparent; }
    50%     { background:rgba(180,0,0,.5); }
  }
  @keyframes flashEnemy {
    0%,100% { filter:brightness(1); }
    50%     { filter:brightness(3.5) sepia(1) hue-rotate(-30deg); }
  }
  @keyframes fadeUp {
    from { opacity:0; transform:translateY(-6px); }
    to   { opacity:1; transform:translateY(0); }
  }
  @keyframes deathIn {
    from { opacity:0; transform:scale(.85) translateY(18px); }
    to   { opacity:1; transform:scale(1)   translateY(0); }
  }
  @keyframes pulse {
    0%,100% { text-shadow:0 0 8px #c0392b; }
    50%     { text-shadow:0 0 24px #e74c3c, 0 0 48px #c0392b; }
  }

  .torch        { animation:flicker 1.8s ease-in-out infinite; }
  .torch:nth-child(3n)   { animation-duration:2.2s; animation-delay:.3s; }
  .torch:nth-child(5n)   { animation-duration:1.6s; animation-delay:.7s; }
  .torch:nth-child(7n+1) { animation-duration:2.5s; animation-delay:.15s; }
  .player-flash { animation:flashRed  .32s ease; }
  .enemy-flash  { animation:flashEnemy .32s ease; }
  .msg-anim     { animation:fadeUp .35s ease; }
`

// ─── Styles ───────────────────────────────────────────────────────────────────
const S = {
  root: {
    minHeight: '100vh',
    background: '#0a0508',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '12px 16px 8px',
    fontFamily: "'Cinzel', serif",
  },
  titleRow: {
    display: 'flex', alignItems: 'baseline', gap: 16, marginBottom: 10,
  },
  title: {
    fontSize: 26, fontWeight: 900, color: '#c0392b',
    letterSpacing: 5,
    animation: 'pulse 3s ease-in-out infinite',
  },
  subtitle: {
    fontSize: 12, color: '#5a3f6e', letterSpacing: 3, fontWeight: 400,
  },
  main: {
    display: 'flex', gap: 14, alignItems: 'flex-start',
  },
  mapWrapper: {
    position: 'relative', borderRadius: 4, overflow: 'hidden',
    border: '1px solid #2a1a38',
    boxShadow: '0 0 50px #120820, 0 0 90px rgba(80,0,100,.12)',
  },
  mapGrid: {
    display: 'grid', background: '#080408',
  },
  vignette: {
    position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: 4,
    background: 'radial-gradient(ellipse at center, transparent 30%, rgba(4,1,6,.5) 65%, rgba(2,0,4,.9) 100%)',
  },
  void: {
    width: TILE_SIZE, height: TILE_SIZE, background: '#080408',
  },
  tile: {
    width: TILE_SIZE, height: TILE_SIZE,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    position: 'relative', fontSize: 22,
  },
  tileChar: {
    color: '#2a1c3a', fontSize: 10, opacity: .55,
  },
  torchChar: {
    fontSize: 20,
  },
  playerEmoji: {
    fontSize: 24, filter: 'drop-shadow(0 0 9px #a67cff)', zIndex: 2,
  },
  entity: {
    fontSize: 21, display: 'flex', flexDirection: 'column',
    alignItems: 'center', gap: 1, cursor: 'default',
  },
  eHpBar: {
    display: 'block', width: 26, height: 3,
    background: '#3a1a1a', borderRadius: 2, overflow: 'hidden',
  },
  eHpFill: {
    display: 'block', height: '100%', background: '#c0392b',
    borderRadius: 2, transition: 'width .2s ease',
  },
  itemEmoji: {
    fontSize: 20, filter: 'drop-shadow(0 0 5px #8e6b1a)',
  },

  // Panel
  panel: {
    width: 170, background: '#0d0912',
    border: '1px solid #281838', borderRadius: 4,
    padding: '12px 13px',
    display: 'flex', flexDirection: 'column', gap: 5,
    boxShadow: '0 0 22px rgba(70,0,90,.2)',
    flexShrink: 0,
  },
  panelTitle: {
    fontSize: 9, letterSpacing: 3, color: '#4a3460', marginTop: 2,
  },
  statRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  },
  statLabel: { color: '#4a3a60', letterSpacing: 1, fontSize: 9 },
  statValue: { fontWeight: 700, fontSize: 11 },
  barTrack: {
    height: 4, background: '#180f20', borderRadius: 3, overflow: 'hidden', marginBottom: 3,
  },
  barFill: {
    height: '100%', borderRadius: 3, transition: 'width .3s ease',
  },
  divider: { height: 1, background: '#1c1028', margin: '3px 0' },
  legRow: { display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 },
  legLabel: { color: '#5a4870', fontSize: 9, letterSpacing: .5 },
  controls: {
    color: '#3a2e4a', fontSize: 8.5, lineHeight: 1.8, letterSpacing: .4, marginTop: 3,
  },

  // Message bar
  msgBar: {
    marginTop: 9, color: '#b09080', fontSize: 12, letterSpacing: 1.5,
    fontStyle: 'italic', minHeight: 20,
    textShadow: '0 0 10px rgba(160,80,40,.45)',
    fontFamily: "'Cinzel', serif",
  },

  // Death
  deathOverlay: {
    position: 'fixed', inset: 0, background: 'rgba(4,1,7,.93)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
  },
  deathBox: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16,
    animation: 'deathIn .65s ease',
    padding: '38px 58px',
    border: '1px solid #4a1010', borderRadius: 5,
    background: 'rgba(10,3,14,.97)',
    boxShadow: '0 0 70px rgba(150,0,0,.22), inset 0 0 50px rgba(6,0,8,.9)',
  },
  deathTitle: {
    fontSize: 30, fontWeight: 900, color: '#922b21', letterSpacing: 6,
    animation: 'pulse 2s ease-in-out infinite',
  },
  deathSkull: {
    fontSize: 62, filter: 'drop-shadow(0 0 22px rgba(180,0,0,.5))',
  },
  deathStats: {
    display: 'flex', flexDirection: 'column', gap: 6,
    color: '#7a6a5a', fontSize: 13, letterSpacing: 1.5,
    textAlign: 'center', lineHeight: 1.8,
    fontFamily: "'Cinzel', serif",
  },
  deathFlavour: {
    color: '#3e2e3e', fontSize: 11.5, fontStyle: 'italic',
    letterSpacing: .8, textAlign: 'center', lineHeight: 1.9,
  },
  restartBtn: {
    marginTop: 6, padding: '10px 30px',
    background: '#922b21', border: '1px solid #c0392b', borderRadius: 3,
    color: '#f5d0cc', fontFamily: "'Cinzel', serif", fontSize: 12.5,
    fontWeight: 700, letterSpacing: 3, cursor: 'pointer',
    boxShadow: '0 0 22px rgba(150,0,0,.3)',
    transition: 'background .2s',
  },
}

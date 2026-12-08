import { useCallback, useEffect, useRef, useState } from 'react'

type OverlayState = {
  show: boolean
  title: string
  text: string
  score: string | null
  startLabel: string
}

type GameRecord = {
  id: string
  name: string
  score: number
  lines: number
  level: number
  createdAt: string
}

type Piece = {
  type: string
  matrix: number[][]
  x: number
  y: number
}

const COLS = 10
const ROWS = 20
const CELL = 30
const COLORS: Record<string, string> = {
  I: '#00c2e8',
  J: '#4361ee',
  L: '#ff8a00',
  O: '#ffd60a',
  S: '#12c07a',
  T: '#9d4edd',
  Z: '#ef476f',
}
const SHAPES: Record<string, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
}
const TYPES = ['I', 'J', 'L', 'O', 'S', 'T', 'Z']

export default function App() {
  const boardRef = useRef<HTMLCanvasElement | null>(null)
  const holdRef = useRef<HTMLCanvasElement | null>(null)
  const nextRef = useRef<HTMLCanvasElement | null>(null)
  const swipeStart = useRef({ x: 0, y: 0 })
  const repeatTimers = useRef<Record<string, ReturnType<typeof setInterval>>>({})

  const [score, setScore] = useState(0)
  const [best, setBest] = useState(0)
  const [lines, setLines] = useState(0)
  const [level, setLevel] = useState(1)
  const [overlay, setOverlay] = useState<OverlayState>({
    show: true,
    title: 'Pronto pra jogar?',
    text: 'Use as setas ou os botões na tela. Complete linhas horizontais pra pontuar e subir de nível.',
    score: null,
    startLabel: '▶ Jogar',
  })
  const [isPaused, setIsPaused] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
  const [combo, setCombo] = useState('')
  const [records, setRecords] = useState<GameRecord[]>([])
  const [playerName, setPlayerName] = useState('')
  const [finalScore, setFinalScore] = useState<number | null>(null)
  const [recordSaved, setRecordSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  const apiRef = useRef<{
    start: () => void
    togglePause: () => void
    toggleSound: () => void
    act: (a: string) => void
    swipe: (dx: number, dy: number) => void
  }>({
    start: () => {},
    togglePause: () => {},
    toggleSound: () => {},
    act: () => {},
    swipe: () => {},
  })

  const loadRecords = useCallback(async () => {
    try {
      const res = await fetch('/api/records')
      if (!res.ok) return
      const data = (await res.json()) as GameRecord[]
      setRecords(data)
    } catch {
      // API indisponível (ex.: rodando só o frontend em dev) — ignora.
    }
  }, [])

  const saveRecord = async () => {
    if (finalScore === null) return
    setSaving(true)
    try {
      const res = await fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: playerName.trim() || 'Anônimo',
          score: finalScore,
          lines,
          level,
        }),
      })
      if (res.ok) {
        setRecordSaved(true)
        setFinalScore(null)
        await loadRecords()
      }
    } catch {
      // Falha de rede — o jogo continua normal.
    }
    setSaving(false)
  }

  useEffect(() => {
    const boardCanvas = boardRef.current
    const holdCanvas = holdRef.current
    const nextCanvas = nextRef.current
    if (!boardCanvas || !holdCanvas || !nextCanvas) return
    const ctx = boardCanvas.getContext('2d')
    const holdCtx = holdCanvas.getContext('2d')
    const nextCtx = nextCanvas.getContext('2d')
    if (!ctx || !holdCtx || !nextCtx) return

    let board: (string | null)[][] = []
    let current: Piece | null = null
    let holdType: string | null = null
    let canHold = true
    let queue: string[] = []
    let bag: string[] = []
    let scoreV = 0
    let bestV = 0
    let linesV = 0
    let levelV = 1
    let dropCounter = 0
    let dropInterval = 1000
    let lastTime = 0
    let rafId = 0
    let playing = false
    let paused = false
    let gameOver = false
    let clearingRows: number[] | null = null
    let soundOnV = true
    let audioCtx: AudioContext | null = null
    let comboTimer: ReturnType<typeof setTimeout> | undefined

    const beep = (
      freq = 440,
      dur = 0.07,
      type: OscillatorType = 'square',
      vol = 0.04,
    ) => {
      if (!soundOnV) return
      try {
        if (!audioCtx) {
          const AC =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext
          if (!AC) return
          audioCtx = new AC()
        }
        if (audioCtx.state === 'suspended') void audioCtx.resume()
        const o = audioCtx.createOscillator()
        const g = audioCtx.createGain()
        o.type = type
        o.frequency.value = freq
        g.gain.value = vol
        g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur)
        o.connect(g)
        g.connect(audioCtx.destination)
        o.start()
        o.stop(audioCtx.currentTime + dur)
      } catch {
        // Sem áudio — o jogo continua.
      }
    }

    const emptyBoard = (): (string | null)[][] => {
      const b: (string | null)[][] = []
      for (let y = 0; y < ROWS; y++) {
        const r: (string | null)[] = []
        for (let x = 0; x < COLS; x++) r.push(null)
        b.push(r)
      }
      return b
    }

    const shuffle = (a: string[]): string[] => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const t = a[i]
        a[i] = a[j]
        a[j] = t
      }
      return a
    }

    const refillBag = () => {
      bag = shuffle(TYPES.slice())
    }

    const ensureQueue = () => {
      while (queue.length < 5) {
        if (bag.length === 0) refillBag()
        const t = bag.pop()
        if (t) queue.push(t)
      }
    }

    const makePiece = (type: string): Piece => {
      const matrix = SHAPES[type].map((r) => r.slice())
      return {
        type,
        matrix,
        x: Math.floor(COLS / 2) - Math.floor(matrix[0].length / 2),
        y: type === 'I' ? -1 : 0,
      }
    }

    const collide = (
      piece: Piece,
      matrix: number[][] = piece.matrix,
      ox: number = piece.x,
      oy: number = piece.y,
    ): boolean => {
      for (let y = 0; y < matrix.length; y++) {
        for (let x = 0; x < matrix[y].length; x++) {
          if (!matrix[y][x]) continue
          const bx = ox + x
          const by = oy + y
          if (bx < 0 || bx >= COLS || by >= ROWS) return true
          if (by >= 0 && board[by][bx]) return true
        }
      }
      return false
    }

    const ghostY = (): number => {
      const cur = current
      if (!cur) return 0
      let gy = cur.y
      while (!collide(cur, cur.matrix, cur.x, gy + 1)) gy++
      return gy
    }

    const drawCell = (
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      size: number,
      color: string,
      alpha?: number,
    ) => {
      c.save()
      if (alpha !== undefined) c.globalAlpha = alpha
      c.fillStyle = color
      const r = Math.max(3, size * 0.16)
      const px = x * size + 1.5
      const py = y * size + 1.5
      const s = size - 3
      c.beginPath()
      c.roundRect(px, py, s, s, r)
      c.fill()
      c.fillStyle = 'rgba(255,255,255,.28)'
      c.beginPath()
      c.roundRect(px + 3, py + 3, s - 6, s * 0.36, 4)
      c.fill()
      c.restore()
    }

    const draw = () => {
      ctx.clearRect(0, 0, boardCanvas.width, boardCanvas.height)
      ctx.fillStyle = '#101223'
      ctx.fillRect(0, 0, boardCanvas.width, boardCanvas.height)
      ctx.strokeStyle = '#23263f'
      ctx.lineWidth = 1
      for (let x = 1; x < COLS; x++) {
        ctx.beginPath()
        ctx.moveTo(x * CELL, 0)
        ctx.lineTo(x * CELL, 600)
        ctx.stroke()
      }
      for (let y = 1; y < ROWS; y++) {
        ctx.beginPath()
        ctx.moveTo(0, y * CELL)
        ctx.lineTo(300, y * CELL)
        ctx.stroke()
      }
      for (let by = 0; by < ROWS; by++) {
        for (let bx = 0; bx < COLS; bx++) {
          const t = board[by][bx]
          if (t) {
            const isClear =
              clearingRows !== null && clearingRows.indexOf(by) > -1
            drawCell(ctx, bx, by, CELL, COLORS[t], isClear ? 0.35 : 1)
          }
        }
      }
      if (current && playing) {
        const cur = current
        const gy = ghostY()
        cur.matrix.forEach((row, y) => {
          row.forEach((v, x) => {
            if (v && gy + y >= 0)
              drawCell(ctx, cur.x + x, gy + y, CELL, COLORS[cur.type], 0.22)
          })
        })
        cur.matrix.forEach((row, y) => {
          row.forEach((v, x) => {
            if (v && cur.y + y >= 0)
              drawCell(ctx, cur.x + x, cur.y + y, CELL, COLORS[cur.type], 1)
          })
        })
      }
    }

    const drawMini = (
      c: CanvasRenderingContext2D,
      type: string,
      cell: number,
    ) => {
      const m = SHAPES[type]
      const w = m[0].length * cell
      const h = m.length * cell
      const ox = (c.canvas.width - w) / 2
      const oy = (c.canvas.height - h) / 2
      m.forEach((row, y) => {
        row.forEach((v, x) => {
          if (v) {
            c.save()
            c.fillStyle = COLORS[type]
            const px = ox + x * cell + 1.5
            const py = oy + y * cell + 1.5
            const s = cell - 3
            c.beginPath()
            c.roundRect(px, py, s, s, 5)
            c.fill()
            c.fillStyle = 'rgba(255,255,255,.28)'
            c.beginPath()
            c.roundRect(px + 3, py + 3, s - 6, s * 0.36, 3)
            c.fill()
            c.restore()
          }
        })
      })
    }

    const drawSide = () => {
      holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height)
      holdCtx.fillStyle = '#101223'
      holdCtx.fillRect(0, 0, holdCanvas.width, holdCanvas.height)
      if (holdType) drawMini(holdCtx, holdType, 52)
      else {
        holdCtx.fillStyle = '#3a3e5e'
        holdCtx.font = '700 15px Archivo,sans-serif'
        holdCtx.textAlign = 'center'
        holdCtx.fillText('vazio', 120, 125)
      }
      if (!canHold && holdType) {
        holdCtx.fillStyle = 'rgba(16,18,35,.55)'
        holdCtx.fillRect(0, 0, holdCanvas.width, holdCanvas.height)
      }
      nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height)
      nextCtx.fillStyle = '#101223'
      nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height)
      ensureQueue()
      for (let i = 0; i < 3; i++) {
        const t = queue[i]
        if (!t) continue
        const tmp = document.createElement('canvas')
        tmp.width = 240
        tmp.height = 140
        const tc = tmp.getContext('2d')
        if (!tc) continue
        drawMini(tc, t, 44)
        nextCtx.drawImage(tmp, 0, i * 152)
        if (i < 2) {
          nextCtx.strokeStyle = '#23263f'
          nextCtx.beginPath()
          nextCtx.moveTo(14, (i + 1) * 152 - 6)
          nextCtx.lineTo(226, (i + 1) * 152 - 6)
          nextCtx.stroke()
        }
      }
    }

    const updateStats = () => {
      setScore(scoreV)
      setBest(bestV)
      setLines(linesV)
      setLevel(levelV)
    }

    const spawn = () => {
      ensureQueue()
      const t = queue.shift()
      ensureQueue()
      if (!t) return
      current = makePiece(t)
      if (collide(current)) {
        endGame()
        return
      }
      drawSide()
    }

    const merge = () => {
      const cur = current
      if (!cur) return
      cur.matrix.forEach((row, y) => {
        row.forEach((v, x) => {
          if (v) {
            const by = cur.y + y
            if (by >= 0) board[by][cur.x + x] = cur.type
          }
        })
      })
    }

    const finishClear = (full: number[]) => {
      const n = full.length
      full
        .slice()
        .sort((a, b) => a - b)
        .forEach((y) => {
          board.splice(y, 1)
          const r: (string | null)[] = []
          for (let x = 0; x < COLS; x++) r.push(null)
          board.unshift(r)
        })
      const pts = [0, 100, 300, 500, 800][n] * levelV
      scoreV += pts
      linesV += n
      levelV = Math.floor(linesV / 10) + 1
      dropInterval = Math.max(60, 1000 * Math.pow(0.82, levelV - 1))
      clearingRows = null
      canHold = true
      if (n === 4) {
        setCombo(`🎉 TETRIS! +${pts} pontos`)
        beep(880, 0.15, 'square', 0.06)
        setTimeout(() => {
          beep(1174, 0.18, 'square', 0.06)
        }, 90)
      } else if (n > 0) {
        setCombo(`${n} linha${n > 1 ? 's' : ''} · +${pts} pontos`)
        beep(660, 0.1, 'square', 0.05)
      }
      if (comboTimer) clearTimeout(comboTimer)
      comboTimer = setTimeout(() => {
        setCombo('')
      }, 2200)
      if (scoreV > bestV) bestV = scoreV
      updateStats()
      spawn()
      draw()
    }

    const lockPiece = () => {
      merge()
      beep(220, 0.05, 'square', 0.03)
      const full: number[] = []
      for (let y = 0; y < ROWS; y++) {
        if (board[y].every((c) => c)) full.push(y)
      }
      if (full.length) {
        clearingRows = full
        setTimeout(() => {
          finishClear(full)
        }, 130)
      } else {
        canHold = true
        spawn()
      }
      draw()
    }

    const rotate = (dir: number) => {
      const cur = current
      if (!cur || cur.type === 'O') return
      const m = cur.matrix
      const n = m.length
      const rot: number[][] = []
      for (let y = 0; y < n; y++) {
        rot.push([])
        for (let x = 0; x < n; x++) {
          rot[y][x] = dir > 0 ? m[n - 1 - x][y] : m[x][n - 1 - y]
        }
      }
      const kicks = [0, -1, 1, -2, 2]
      for (const k of kicks) {
        if (!collide(cur, rot, cur.x + k, cur.y)) {
          cur.matrix = rot
          cur.x += k
          beep(520, 0.05, 'square', 0.03)
          draw()
          return
        }
      }
    }

    const move = (dx: number) => {
      const cur = current
      if (!cur) return
      if (!collide(cur, cur.matrix, cur.x + dx, cur.y)) {
        cur.x += dx
        beep(300, 0.03, 'square', 0.02)
        draw()
      }
    }

    const softDrop = () => {
      const cur = current
      if (!cur) return
      if (!collide(cur, cur.matrix, cur.x, cur.y + 1)) {
        cur.y++
        scoreV += 1
      } else {
        lockPiece()
      }
      dropCounter = 0
      updateStats()
      draw()
    }

    const hardDrop = () => {
      const cur = current
      if (!cur) return
      const gy = ghostY()
      scoreV += (gy - cur.y) * 2
      cur.y = gy
      beep(180, 0.08, 'sawtooth', 0.05)
      lockPiece()
      updateStats()
    }

    const doHold = () => {
      const cur = current
      if (!canHold || !cur) return
      const t = cur.type
      if (holdType) {
        const swap = holdType
        holdType = t
        current = makePiece(swap)
        if (collide(current)) {
          endGame()
          return
        }
      } else {
        holdType = t
        spawn()
      }
      canHold = false
      beep(440, 0.06, 'square', 0.04)
      drawSide()
      draw()
    }

    const loop = (time: number) => {
      if (!playing || paused || gameOver || clearingRows) {
        rafId = requestAnimationFrame(loop)
        return
      }
      if (!lastTime) lastTime = time
      const delta = time - lastTime
      lastTime = time
      dropCounter += delta
      if (dropCounter > dropInterval) {
        const cur = current
        if (cur && !collide(cur, cur.matrix, cur.x, cur.y + 1)) cur.y++
        else if (cur) lockPiece()
        dropCounter = 0
      }
      draw()
      rafId = requestAnimationFrame(loop)
    }

    const startGame = () => {
      board = emptyBoard()
      queue = []
      bag = []
      refillBag()
      ensureQueue()
      scoreV = 0
      linesV = 0
      levelV = 1
      dropInterval = 1000
      dropCounter = 0
      lastTime = 0
      holdType = null
      canHold = true
      playing = true
      paused = false
      gameOver = false
      clearingRows = null
      setCombo('')
      setFinalScore(null)
      setRecordSaved(false)
      setOverlay((o) => ({ ...o, show: false }))
      setIsPaused(false)
      spawn()
      updateStats()
      draw()
      drawSide()
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(loop)
      beep(660, 0.08, 'square', 0.05)
    }

    const endGame = () => {
      gameOver = true
      playing = false
      if (scoreV > bestV) bestV = scoreV
      updateStats()
      draw()
      setFinalScore(scoreV)
      setRecordSaved(false)
      setOverlay({
        show: true,
        title: 'Fim de jogo',
        text: 'A pilha chegou no topo. Que tal tentar bater seu recorde?',
        score: `${scoreV.toLocaleString('pt-BR')} pts`,
        startLabel: '↻ Jogar de novo',
      })
      beep(196, 0.25, 'sawtooth', 0.06)
      setTimeout(() => {
        beep(147, 0.3, 'sawtooth', 0.06)
      }, 180)
    }

    const togglePause = () => {
      if (!playing || gameOver) return
      paused = !paused
      lastTime = 0
      setIsPaused(paused)
      if (paused) {
        setOverlay({
          show: true,
          title: 'Pausado',
          text: 'Respira. Quando estiver pronto, continua de onde parou.',
          score: null,
          startLabel: '▶ Continuar',
        })
      } else {
        setOverlay((o) => ({ ...o, show: false }))
      }
    }

    const toggleSound = () => {
      soundOnV = !soundOnV
      setSoundOn(soundOnV)
      if (soundOnV) beep(660, 0.06)
    }

    const act = (a: string) => {
      if (!playing || gameOver) return
      if (a === 'pause') {
        togglePause()
        return
      }
      if (paused) return
      if (a === 'left') move(-1)
      else if (a === 'right') move(1)
      else if (a === 'down') softDrop()
      else if (a === 'rotate') rotate(1)
      else if (a === 'drop') hardDrop()
      else if (a === 'hold') doHold()
    }

    const swipe = (dx: number, dy: number) => {
      if (!playing || paused || gameOver) return
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
        rotate(1)
        return
      }
      if (Math.abs(dy) > Math.abs(dx)) {
        if (dy > 36) hardDrop()
      } else {
        const steps = Math.round(dx / 28)
        const d = steps > 0 ? 1 : -1
        for (let i = 0; i < Math.abs(steps); i++) move(d)
      }
    }

    apiRef.current = { start: startGame, togglePause, toggleSound, act, swipe }

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' '].includes(e.key))
        e.preventDefault()
      if (!playing || gameOver) {
        if (e.key === 'Enter') startGame()
        return
      }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        togglePause()
        return
      }
      if (paused) return
      switch (e.key) {
        case 'ArrowLeft':
          move(-1)
          break
        case 'ArrowRight':
          move(1)
          break
        case 'ArrowDown':
          softDrop()
          break
        case 'ArrowUp':
        case 'x':
        case 'X':
          rotate(1)
          break
        case 'z':
        case 'Z':
          rotate(-1)
          break
        case ' ':
          hardDrop()
          break
        case 'c':
        case 'C':
          doHold()
          break
      }
    }
    document.addEventListener('keydown', onKeyDown)

    // Tela inicial: tabuleiro vazio + prévia das peças.
    board = emptyBoard()
    queue = []
    refillBag()
    ensureQueue()
    drawSide()
    ctx.fillStyle = '#101223'
    ctx.fillRect(0, 0, 300, 600)
    void loadRecords()

    return () => {
      cancelAnimationFrame(rafId)
      document.removeEventListener('keydown', onKeyDown)
      if (comboTimer) clearTimeout(comboTimer)
    }
  }, [loadRecords])

  const pressButton = (action: string) => {
    apiRef.current.act(action)
    if (['left', 'right', 'down'].includes(action)) {
      repeatTimers.current[action] = setInterval(
        () => apiRef.current.act(action),
        action === 'down' ? 50 : 110,
      )
    }
  }

  const releaseButton = (action: string) => {
    const t = repeatTimers.current[action]
    if (t) {
      clearInterval(t)
      delete repeatTimers.current[action]
    }
  }

  const cbtnProps = (action: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      pressButton(action)
    },
    onPointerUp: () => releaseButton(action),
    onPointerLeave: () => releaseButton(action),
    onPointerCancel: () => releaseButton(action),
  })

  return (
    <div className="wrap">
      <div className="top">
        <div className="title">
          <h1>
            TETRIS<span>.</span>
          </h1>
          <p>Empilhe, gire e limpe linhas. Não deixe a pilha chegar no topo.</p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn"
            id="soundBtn"
            aria-label="Som ligado ou desligado"
            onClick={() => apiRef.current.toggleSound()}
          >
            {soundOn ? '🔊 Som' : '🔇 Mudo'}
          </button>
          <button
            type="button"
            className="btn"
            id="pauseBtn"
            onClick={() => apiRef.current.togglePause()}
          >
            {isPaused ? '▶ Continuar' : '⏸ Pausar'}
          </button>
          <button
            type="button"
            className="btn primary"
            id="restartBtn"
            onClick={() => apiRef.current.start()}
          >
            ↻ Novo jogo
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <label>Pontos</label>
          <b id="score">{score.toLocaleString('pt-BR')}</b>
        </div>
        <div className="stat">
          <label>Recorde da sessão</label>
          <b id="best">{best.toLocaleString('pt-BR')}</b>
        </div>
        <div className="stat">
          <label>Linhas</label>
          <b id="lines">{lines}</b>
        </div>
        <div className="stat">
          <label>Nível</label>
          <b id="level">{level}</b>
        </div>
      </div>

      <div className="layout">
        <div className="side left">
          <div className="card">
            <h3>Guardar — C</h3>
            <canvas id="holdCanvas" ref={holdRef} className="mini" width="240" height="240"></canvas>
          </div>
          <div className="card score-card">
            <h3>Como pontua</h3>
            <div
              style={{
                fontSize: '13.5px',
                lineHeight: 1.9,
                color: 'var(--muted)',
                fontWeight: 600,
              }}
            >
              1 linha · 100
              <br />
              2 linhas · 300
              <br />
              3 linhas · 500
              <br />
              4 linhas ·{' '}
              <b style={{ color: 'var(--ink)' }}>800 — TETRIS!</b>
              <br />
              <span style={{ fontSize: '12.5px' }}>× nível atual</span>
            </div>
          </div>
        </div>

        <div className="board-col">
          <div className="board-wrap">
            <canvas
              id="board"
              ref={boardRef}
              width="300"
              height="600"
              onTouchStart={(e) => {
                const t = e.changedTouches[0]
                swipeStart.current = { x: t.clientX, y: t.clientY }
              }}
              onTouchEnd={(e) => {
                const t = e.changedTouches[0]
                const dx = t.clientX - swipeStart.current.x
                const dy = t.clientY - swipeStart.current.y
                apiRef.current.swipe(dx, dy)
              }}
            ></canvas>
            <div
              className={`overlay${overlay.show ? '' : ' hidden'}`}
              id="overlay"
            >
              <h2>{overlay.title}</h2>
              <p>{overlay.text}</p>
              {overlay.score && <div className="big">{overlay.score}</div>}
              {finalScore !== null && finalScore > 0 && !recordSaved && (
                <div className="save-row">
                  <input
                    type="text"
                    value={playerName}
                    maxLength={20}
                    placeholder="Seu nome"
                    aria-label="Seu nome"
                    onChange={(e) => setPlayerName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={saveRecord}
                    disabled={saving}
                  >
                    {saving ? 'Salvando…' : 'Salvar recorde'}
                  </button>
                </div>
              )}
              {recordSaved && <p className="saved-note">✅ Recorde salvo!</p>}
              <button
                type="button"
                className="btn primary"
                id="startBtn"
                style={{ minHeight: 50, padding: '0 26px', fontSize: 16 }}
                onClick={() => {
                  if (isPaused) apiRef.current.togglePause()
                  else apiRef.current.start()
                }}
              >
                {overlay.startLabel}
              </button>
            </div>
          </div>
          <div className="combo" id="combo" aria-live="polite">
            {combo}
          </div>

          <div className="controls" aria-label="Controles na tela">
            <div className="row sys">
              <button type="button" className="cbtn" {...cbtnProps('hold')}>
                ⇄<small>Guardar</small>
              </button>
              <button type="button" className="cbtn" {...cbtnProps('pause')}>
                ⏸<small>Pausar</small>
              </button>
              <button type="button" className="cbtn" {...cbtnProps('drop')}>
                ⤓<small>Queda</small>
              </button>
            </div>
            <div className="row move">
              <button type="button" className="cbtn" {...cbtnProps('left')}>
                ◀<small>Esq.</small>
              </button>
              <button type="button" className="cbtn" {...cbtnProps('rotate')}>
                ⟳<small>Girar</small>
              </button>
              <button type="button" className="cbtn" {...cbtnProps('down')}>
                ▼<small>Descer</small>
              </button>
              <button type="button" className="cbtn" {...cbtnProps('right')}>
                ▶<small>Dir.</small>
              </button>
            </div>
          </div>
        </div>

        <div className="side right">
          <div className="card">
            <h3>Próximas</h3>
            <canvas id="nextCanvas" ref={nextRef} className="mini tall" width="240" height="456"></canvas>
          </div>
        </div>
      </div>

      <div className="help">
        <div>
          <span>Mover</span>
          <kbd>← →</kbd>
        </div>
        <div>
          <span>Descer rápido</span>
          <kbd>↓</kbd>
        </div>
        <div>
          <span>Girar</span>
          <kbd>↑ ou X</kbd>
        </div>
        <div>
          <span>Queda instantânea</span>
          <kbd>Espaço</kbd>
        </div>
        <div>
          <span>Guardar / trocar</span>
          <kbd>C</kbd>
        </div>
        <div>
          <span>Pausar</span>
          <kbd>P</kbd>
        </div>
      </div>

      <div className="card records-card">
        <h3>🏆 Recordes</h3>
        {records.length === 0 ? (
          <p className="records-empty">
            Nenhum recorde ainda — seja o primeiro!
          </p>
        ) : (
          <ol className="records-list">
            {records.slice(0, 5).map((r, i) => (
              <li key={r.id}>
                <span className="records-pos">{i + 1}º</span>
                <span className="records-name">{r.name}</span>
                <span className="records-score">
                  {r.score.toLocaleString('pt-BR')} pts
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <p
        style={{
          textAlign: 'center',
          color: 'var(--muted)',
          fontSize: 13,
          fontWeight: 600,
          margin: '14px 0 0',
        }}
      >
        No celular: use os botões ou deslize na área do jogo — deslize pra
        baixo pra queda, toque pra girar.
      </p>
    </div>
  )
}

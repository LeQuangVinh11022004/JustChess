import {
  Chess,
  DEFAULT_POSITION,
  type PieceSymbol,
  type Square,
} from 'chess.js'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { BotTabPanel } from './components/BotTabPanel'
import {
  ChessBoard,
  type BoardArrow,
  type BoardMoveBadge,
  type LastMove,
  type PendingPromotion,
} from './components/ChessBoard'
import { EngineTabPanel } from './components/EngineTabPanel'
import { EvaluationBar } from './components/EvaluationBar'
import { GameReviewPanel } from './components/GameReviewPanel'
import {
  BotTabIcon,
  CopyIcon,
  DownloadIcon,
  EngineTabIcon,
  FirstMoveIcon,
  FlipIcon,
  GameTabIcon,
  LastMoveIcon,
  NextMoveIcon,
  PauseIcon,
  PlayIcon,
  PrevMoveIcon,
  ResetIcon,
  ReviewTabIcon,
  UndoIcon,
  UploadIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './components/Icons'
import type { ImportTab } from './components/ImportModal'
import { PlayerBar } from './components/PlayerBar'

const ImportModal = lazy(() =>
  import('./components/ImportModal').then((m) => ({ default: m.ImportModal })),
)
const PuzzleModal = lazy(() =>
  import('./components/PuzzleModal').then((m) => ({ default: m.PuzzleModal })),
)
import {
  BOT_PRESETS,
  getStockfishBotMove,
  resetStockfishBotCache,
  type BotPresetId,
} from './engine/botService'
import {
  CLASSIFICATION_META,
  classifyLiveMove,
  detectTimeControl,
  REVIEW_ENGINES,
  runFullGameReview,
  type GameOutcome,
  type GameReviewResult,
  type ReviewEngineId,
  type ReviewMoveInfo,
  type TimeControlCategory,
} from './engine/gameReview'
import {
  fetchLichessCloudEval,
  type LichessCloudEvalResult,
} from './engine/lichessCloudEval'
import type {
  MaiaInferenceResult,
  MaiaWorkerRequest,
  MaiaWorkerResponse,
} from './engine/maiaWorker'
import {
  downloadFullStockfish,
  isFullStockfishCached,
  type StockfishFlavor,
} from './engine/stockfishFullCache'
import {
  formatEvaluationScore,
  INITIAL_EVALUATION,
  StockfishService,
  type EngineEvaluation,
} from './engine/stockfishService'
import {
  BOARD_THEMES,
  getMaterialSummary,
  type BoardThemeId,
} from './utils/boardThemes'
import {
  buildGameAtPly,
  CLOCK_PRESETS,
  DEFAULT_PLAYERS,
  ENGINE_MODES,
  findCheckedKingSquare,
  getGameStatus,
  getInitialMoveInfo,
  parseUciMove,
  playSoundForMove,
  uciLineToSan,
  type EngineMode,
  type MaiaEloLevel,
  type PlayerInfo,
  type PlayersState,
  type SidebarTab,
  type StoredMove,
  type VariationBranch,
} from './utils/chessHelpers'
import { chessSounds, getSoundForSan } from './utils/chessSounds'
import {
  CLASSIFICATION_LABEL,
  getInitialLanguage,
  saveLanguage,
  type Language,
} from './utils/i18n'
import {
  fetchOnlinePlayerProfile,
  type OnlineGameSummary,
} from './utils/onlineGamesApi'
import { detectOpening } from './utils/openings'
import { parsePgnRobust } from './utils/pgnParser'

const ENGINE_DEPTH = 15

const SESSION_STORAGE_KEY = 'justchess-session-v1'
const HISTORY_STORAGE_KEY = 'justchess-history-v1'

interface SavedHistoryItem {
  id: string
  savedAt: string
  name: string
  startFen: string
  moves: StoredMove[]
  players: PlayersState
  gameMeta: string | null
  pgnResult: GameOutcome
}

interface SavedSession {
  startFen: string
  moves: StoredMove[]
  viewIndex: number
  players: PlayersState
  gameMeta: string | null
  sourcePlatform: 'chesscom' | 'lichess' | 'unknown'
  pgnResult: GameOutcome
  orientation: 'w' | 'b'
  themeId: BoardThemeId
  soundEnabled: boolean
  sidebarTab: SidebarTab
  reviewEngine: ReviewEngineId
  timeControl: TimeControlCategory
  reviewResult: GameReviewResult | null
}

function loadSavedSession(): Partial<SavedSession> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<SavedSession>
    if (!parsed || typeof parsed !== 'object') return {}

    // Verify startFen & moves are legally replayable so corrupt cache never crashes the app
    const safeStartFen =
      typeof parsed.startFen === 'string' && parsed.startFen.trim().length > 0
        ? parsed.startFen
        : DEFAULT_POSITION
    const safeMoves = Array.isArray(parsed.moves) ? parsed.moves : []
    buildGameAtPly(safeStartFen, safeMoves, safeMoves.length)

    const safeViewIndex =
      typeof parsed.viewIndex === 'number'
        ? Math.max(0, Math.min(safeMoves.length, parsed.viewIndex))
        : safeMoves.length

    const safeReview =
      parsed.reviewResult &&
      Array.isArray(parsed.reviewResult.moves) &&
      parsed.reviewResult.moves.length === safeMoves.length
        ? parsed.reviewResult
        : null

    return {
      ...parsed,
      startFen: safeStartFen,
      moves: safeMoves,
      viewIndex: safeViewIndex,
      reviewResult: safeReview,
    }
  } catch {
    return {}
  }
}

const INITIAL_SESSION = loadSavedSession()

export function App() {
  const [startFen, setStartFen] = useState<string>(
    INITIAL_SESSION.startFen ?? DEFAULT_POSITION,
  )
  const [moves, setMoves] = useState<StoredMove[]>(INITIAL_SESSION.moves ?? [])
  const [viewIndex, setViewIndex] = useState<number>(
    INITIAL_SESSION.viewIndex ?? 0,
  )
  const [variation, setVariation] = useState<VariationBranch | null>(null)
  const [players, setPlayers] = useState<PlayersState>(
    INITIAL_SESSION.players ?? DEFAULT_PLAYERS,
  )
  const [gameMeta, setGameMeta] = useState<string | null>(
    INITIAL_SESSION.gameMeta ?? null,
  )
  const [sourcePlatform, setSourcePlatform] = useState<
    'chesscom' | 'lichess' | 'unknown'
  >(INITIAL_SESSION.sourcePlatform ?? 'unknown')
  const [pgnResult, setPgnResult] = useState<GameOutcome>(
    INITIAL_SESSION.pgnResult ?? null,
  )

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null)
  const [orientation, setOrientation] = useState<'w' | 'b'>(
    INITIAL_SESSION.orientation ?? 'w',
  )
  const [themeId, setThemeId] = useState<BoardThemeId>(
    INITIAL_SESSION.themeId && INITIAL_SESSION.themeId in BOARD_THEMES
      ? INITIAL_SESSION.themeId
      : 'chesscom',
  )
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    INITIAL_SESSION.soundEnabled ?? true,
  )
  const [pendingPromotion, setPendingPromotion] =
    useState<PendingPromotion | null>(null)
  const [importModalTab, setImportModalTab] = useState<ImportTab | null>(null)
const [compactUI, setCompactUI] = useState<boolean>(() => {
  try {
    return window.localStorage.getItem('justchess-compact-ui') === '1'
  } catch {
    return false
  }
})
const [puzzleModalOpen, setPuzzleModalOpen] = useState<boolean>(false)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [historySavedFlash, setHistorySavedFlash] = useState(false)
  const [explorerOpen, setExplorerOpen] = useState(false)
  const [explorerData, setExplorerData] = useState<{
    fen: string
    moves: Array<{ san: string; uci: string; white: number; draws: number; black: number; avgRating?: number }>
    opening?: { eco?: string; name?: string }
  } | null>(null)
  const [explorerLoading, setExplorerLoading] = useState(false)
  const [explorerError, setExplorerError] = useState<string | null>(null)
  const [gameHistory, setGameHistory] = useState<SavedHistoryItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw) as SavedHistoryItem[]
      return Array.isArray(parsed) ? parsed.slice(0, 30) : []
    } catch {
      return []
    }
  })
  const [copiedType, setCopiedType] = useState<'fen' | 'pgn' | null>(null)
  const [lang, setLang] = useState<Language>(getInitialLanguage)
  const isEn = lang === 'en'

  useEffect(() => {
    try {
      window.localStorage.setItem('justchess-compact-ui', compactUI ? '1' : '0')
    } catch {
      // ignore
    }
  }, [compactUI])

  const handleToggleLanguage = () => {
    setLang((prev) => {
      const next: Language = prev === 'vi' ? 'en' : 'vi'
      saveLanguage(next)
      return next
    })
  }

  // Multi-Engine state
  const [engineEnabled, setEngineEnabled] = useState<boolean>(true)
  const [engineMode, setEngineMode] = useState<EngineMode>('stockfish')
  const [engineDepth, setEngineDepth] = useState<12 | 15 | 18 | 20>(ENGINE_DEPTH)
  const [sfFlavor, setSfFlavor] = useState<StockfishFlavor>('lite')
  const [sfFullStatus, setSfFullStatus] = useState<
    'idle' | 'downloading' | 'ready' | 'error'
  >('idle')
  const [sfFullProgress, setSfFullProgress] = useState<number>(0)
  const [sfFullError, setSfFullError] = useState<string | null>(null)
  const [showBestMoveArrow, setShowBestMoveArrow] = useState<boolean>(true)
  const [sfEvaluation, setSfEvaluation] =
    useState<EngineEvaluation>(INITIAL_EVALUATION)
  // Maia-3 ONNX Human-like Engine state
  const [maiaElo, setMaiaElo] = useState<MaiaEloLevel>(1500)
  const [maiaStatus, setMaiaStatus] = useState<
    'idle' | 'downloading' | 'loading' | 'ready' | 'error'
  >('idle')
  const [maiaProgress, setMaiaProgress] = useState<number>(0)
  const [maiaError, setMaiaError] = useState<string | null>(null)
  const [maiaState, setMaiaState] = useState<{
    fen: string
    elo: number
    data: MaiaInferenceResult
  } | null>(null)
  const [cloudState, setCloudState] = useState<{
    fen: string
    loading: boolean
    result: LichessCloudEvalResult | null
    error: string | null
  }>({
    fen: DEFAULT_POSITION,
    loading: false,
    result: null,
    error: null,
  })
  const engineRef = useRef<StockfishService | null>(null)
  const maiaWorkerRef = useRef<Worker | null>(null)
  const maiaReqIdRef = useRef<number>(0)

  // Live per-move review context (shows badge immediately on the piece you just moved!)
  const [liveMoveCtx, setLiveMoveCtx] = useState<{
    fenAfter: string
    fenBefore: string
    ply: number
    to: Square
    uci: string
    san: string
    color: 'w' | 'b'
    isCheckmate: boolean
    before: { cp: number | null; mate: number | null; bestMove: string | null }
  } | null>(null)
  const [sfEvalFen, setSfEvalFen] = useState<string>(DEFAULT_POSITION)
  const sfEvalForFenRef = useRef<{
    fen: string
    cp: number | null
    mate: number | null
    bestMove: string | null
  }>({
    fen: DEFAULT_POSITION,
    cp: 0,
    mate: null,
    bestMove: null,
  })

  // Play vs Bot & Chess Clock state
  const [botActive, setBotActive] = useState<boolean>(false)
  const [botPresetId, setBotPresetId] = useState<BotPresetId>('sf-1500')
  const [playerSide, setPlayerSide] = useState<'w' | 'b'>('w')
  const [botThinking, setBotThinking] = useState<boolean>(false)
  const [clockPresetId, setClockPresetId] = useState<string>('none')
  const [whiteClock, setWhiteClock] = useState<number | null>(null)
  const [blackClock, setBlackClock] = useState<number | null>(null)
  const [flaggedSide, setFlaggedSide] = useState<'w' | 'b' | null>(null)
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false)
  const botAbortRef = useRef<AbortController | null>(null)
  const botMaiaCallbackRef = useRef<((uci: string | null) => void) | null>(null)
  const botMaiaReqIdRef = useRef<number | null>(null)

  // Full Game Review state (Chess.com-style Coach, Scorecard, Badges & Win-Rate Graph)
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(
    INITIAL_SESSION.sidebarTab ?? 'game',
  )
  const [reviewEngine, setReviewEngine] = useState<ReviewEngineId>(
    INITIAL_SESSION.reviewEngine ?? 'stockfish-12',
  )
  const [timeControl, setTimeControl] = useState<TimeControlCategory>(
    INITIAL_SESSION.timeControl ?? 'rapid',
  )
  const [showBestMoveHint, setShowBestMoveHint] = useState<boolean>(false)
  const [reviewResult, setReviewResult] = useState<GameReviewResult | null>(
    INITIAL_SESSION.reviewResult ?? null,
  )
  const [reviewProgress, setReviewProgress] = useState<{
    completed: number
    total: number
  } | null>(null)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const reviewAbortRef = useRef<AbortController | null>(null)

  // Auto-save active game, PGN/FEN, review result & preferences to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload: SavedSession = {
          startFen,
          moves,
          viewIndex,
          players,
          gameMeta,
          sourcePlatform,
          pgnResult,
          orientation,
          themeId,
          soundEnabled,
          sidebarTab,
          reviewEngine,
          timeControl,
          reviewResult,
        }
        window.localStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify(payload),
        )
      } catch {
        // Ignore quota / private browsing errors
      }
    }, 150)
    return () => window.clearTimeout(timer)
  }, [
    startFen,
    moves,
    viewIndex,
    players,
    gameMeta,
    sourcePlatform,
    pgnResult,
    orientation,
    themeId,
    soundEnabled,
    sidebarTab,
    reviewEngine,
    timeControl,
    reviewResult,
  ])

  const activeMoveRef = useRef<HTMLButtonElement>(null)
  const moveListContainerRef = useRef<HTMLDivElement>(null)

  const displayGame = useMemo(() => {
    if (variation) {
      const combined = [
        ...moves.slice(0, variation.branchPly),
        ...variation.moves.slice(0, variation.cursor),
      ]
      return buildGameAtPly(startFen, combined, combined.length)
    }
    return buildGameAtPly(startFen, moves, viewIndex)
  }, [startFen, moves, viewIndex, variation])
  const fen = displayGame.fen()
  const isCheckmate = displayGame.isCheckmate()
  const isGameOver = displayGame.isGameOver() || flaggedSide !== null
  const theme = BOARD_THEMES[themeId]
  const board = displayGame.board()
  const turn = displayGame.turn()
  const status = getGameStatus(displayGame, lang, flaggedSide)
  const checkedKingSquare = findCheckedKingSquare(displayGame)
  const material = getMaterialSummary(displayGame)
  const activeClockPreset =
    CLOCK_PRESETS.find((p) => p.id === clockPresetId) ?? CLOCK_PRESETS[0]

  const detectedOpening = useMemo(() => {
    if (startFen !== DEFAULT_POSITION || moves.length === 0) return null
    const limit = Math.min(viewIndex > 0 ? viewIndex : moves.length, 24)
    return detectOpening(moves.slice(0, limit).map((m) => m.san))
  }, [startFen, moves, viewIndex])

  // Countdown Chess Clock (ticks every 100ms when active & game in progress)
  const isClockRunning =
    whiteClock !== null &&
    blackClock !== null &&
    !isGameOver &&
    !variation &&
    viewIndex === moves.length &&
    moves.length > 0

  useEffect(() => {
    if (!isClockRunning) return
    let lastTick = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const dt = (now - lastTick) / 1000
      lastTick = now
      if (turn === 'w') {
        setWhiteClock((prev) => {
          if (prev === null) return null
          const next = Math.max(0, prev - dt)
          if (next <= 0) {
            setFlaggedSide('w')
            if (soundEnabled) chessSounds.play('gameOver')
          }
          return next
        })
      } else {
        setBlackClock((prev) => {
          if (prev === null) return null
          const next = Math.max(0, prev - dt)
          if (next <= 0) {
            setFlaggedSide('b')
            if (soundEnabled) chessSounds.play('gameOver')
          }
          return next
        })
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [isClockRunning, turn, soundEnabled])

  // Auto-play replay timer (steps smoothly every 750ms until the end of the game)
  useEffect(() => {
    if (!isAutoPlaying) return
    const timer = window.setInterval(() => {
      setViewIndex((prev) => {
        if (prev >= moves.length) {
          setIsAutoPlaying(false)
          return prev
        }
        const next = prev + 1
        if (soundEnabled) {
          chessSounds.play(getSoundForSan(moves[next - 1]?.san))
        }
        if (next >= moves.length) {
          setIsAutoPlaying(false)
        }
        return next
      })
    }, 750)
    return () => window.clearInterval(timer)
  }, [isAutoPlaying, moves, soundEnabled])

  const lastMove: LastMove | null = variation
    ? variation.cursor > 0
      ? {
          from: variation.moves[variation.cursor - 1].from,
          to: variation.moves[variation.cursor - 1].to,
        }
      : null
    : viewIndex > 0
      ? {
          from: moves[viewIndex - 1].from,
          to: moves[viewIndex - 1].to,
        }
      : null

  // Map ply -> ReviewMoveInfo for O(1) lookup in move list
  const reviewMoveMap = useMemo(() => {
    const map = new Map<number, ReviewMoveInfo>()
    if (reviewResult) {
      for (const m of reviewResult.moves) {
        map.set(m.ply, m)
      }
    }
    return map
  }, [reviewResult])

  const moveTimes = useMemo(() => {
    const parseClock = (c?: string) => {
      if (!c) return null
      const m = c.match(/(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d+))?/)
      if (!m) return null
      const h = Number(m[1] ?? 0)
      const min = Number(m[2])
      const sec = Number(m[3])
      const frac = m[4] ? Number(`0.${m[4]}`) : 0
      return h * 3600 + min * 60 + sec + frac
    }
    if (moves.length < 2) return [] as Array<{ ply: number; seconds: number; color: 'w' | 'b' }>
    const times: Array<{ ply: number; seconds: number; color: 'w' | 'b' }> = []
    let prevW: number | null = null
    let prevB: number | null = null
    for (let i = 0; i < moves.length; i++) {
      const ply = i + 1
      const color: 'w' | 'b' = i % 2 === 0 ? 'w' : 'b'
      const cur = parseClock(moves[i].clock)
      const prev = color === 'w' ? prevW : prevB
      if (cur !== null && prev !== null) {
        const spent = Math.max(0, prev - cur)
        times.push({ ply, seconds: spent, color })
      }
      if (cur !== null) {
        if (color === 'w') prevW = cur
        else prevB = cur
      }
    }
    return times
  }, [moves])

  const currentReviewMove =
    !variation && viewIndex > 0 ? reviewMoveMap.get(viewIndex) ?? null : null

  const liveMoveVerdict = (() => {
    if (currentReviewMove || !liveMoveCtx || liveMoveCtx.fenAfter !== fen) {
      return null
    }
    const readyAfter =
      isGameOver ||
      (sfEvalFen === fen &&
        (sfEvaluation.depth >= 10 || !sfEvaluation.isSearching))
    if (!readyAfter) return null

    const afterEval = isCheckmate
      ? { cp: null, mate: turn === 'w' ? -1 : 1 }
      : isGameOver
        ? { cp: 0, mate: null }
        : { cp: sfEvaluation.cp, mate: sfEvaluation.mate }

    return classifyLiveMove({
      ply: liveMoveCtx.ply,
      isStandardStart: startFen === DEFAULT_POSITION,
      uci: liveMoveCtx.uci,
      san: liveMoveCtx.san,
      color: liveMoveCtx.color,
      fenBefore: liveMoveCtx.fenBefore,
      before: liveMoveCtx.before,
      after: afterEval,
      isCheckmate: liveMoveCtx.isCheckmate,
      lang,
    })
  })()

  const activeMoveBadge: BoardMoveBadge | null = currentReviewMove
    ? {
        square: currentReviewMove.to,
        symbol: CLASSIFICATION_META[currentReviewMove.classification].symbol,
        color: CLASSIFICATION_META[currentReviewMove.classification].color,
        textColor:
          CLASSIFICATION_META[currentReviewMove.classification].badgeText,
        label: CLASSIFICATION_LABEL[lang][currentReviewMove.classification],
      }
    : liveMoveCtx && liveMoveVerdict
      ? {
          square: liveMoveCtx.to,
          symbol: CLASSIFICATION_META[liveMoveVerdict.classification].symbol,
          color: CLASSIFICATION_META[liveMoveVerdict.classification].color,
          textColor:
            CLASSIFICATION_META[liveMoveVerdict.classification].badgeText,
          label: `${liveMoveCtx.san} — ${CLASSIFICATION_LABEL[lang][liveMoveVerdict.classification]}`,
        }
      : null

  const needsStockfish =
    engineEnabled &&
    !isGameOver &&
    reviewProgress === null &&
    (engineMode === 'stockfish' ||
      engineMode === 'compare' ||
      (liveMoveCtx !== null && liveMoveCtx.fenAfter === fen))

  // Lifecycle: preload sounds + start Stockfish 19 Worker once (Maia Worker is lazy-loaded on demand)
  useEffect(() => {
    chessSounds.preloadAll()
    const service = new StockfishService()
    engineRef.current = service
    service.start((nextEval) => {
      setSfEvaluation(nextEval)
      sfEvalForFenRef.current = {
        fen: sfEvalForFenRef.current.fen,
        cp: nextEval.cp,
        mate: nextEval.mate,
        bestMove: nextEval.bestMove,
      }
    })

    // Check if Stockfish 19 Full NNUE (94.5MB) was already downloaded & cached
    void isFullStockfishCached().then((cached) => {
      if (cached) setSfFullStatus('ready')
    })

    return () => {
      service.destroy()
      engineRef.current = null
      maiaWorkerRef.current?.terminate()
      maiaWorkerRef.current = null
      reviewAbortRef.current?.abort()
      botAbortRef.current?.abort()
    }
  }, [])

  // Lazy-start Maia-3 ONNX Worker ONLY when the user visits Bots tab or selects Maia/Compare mode
  const needsMaiaWorker =
    sidebarTab === 'bot' ||
    engineMode === 'maia' ||
    engineMode === 'compare' ||
    (botActive && botPresetId.startsWith('maia'))

  useEffect(() => {
    if (!needsMaiaWorker || maiaWorkerRef.current) return
    const maiaWorker = new Worker(
      new URL('./engine/maiaWorker.ts', import.meta.url),
      { type: 'module' },
    )
    maiaWorker.onmessage = (event: MessageEvent<MaiaWorkerResponse>) => {
      const msg = event.data
      if (msg.type === 'status') {
        setMaiaStatus(msg.status)
        if (msg.error) setMaiaError(msg.error)
        else if (msg.status === 'ready') setMaiaError(null)
      } else if (msg.type === 'progress') {
        setMaiaProgress(msg.percent)
      } else if (msg.type === 'result') {
        if (
          botMaiaReqIdRef.current !== null &&
          msg.id === botMaiaReqIdRef.current
        ) {
          botMaiaReqIdRef.current = null
          const cb = botMaiaCallbackRef.current
          botMaiaCallbackRef.current = null
          const top = msg.data.topMoves
          let chosen = msg.data.bestMove
          if (top.length >= 2) {
            const r = Math.random()
            if (
              r > top[0].probability &&
              r <= top[0].probability + top[1].probability
            ) {
              chosen = top[1].uci
            }
          }
          cb?.(chosen)
          return
        }
        if (msg.id === maiaReqIdRef.current) {
          setMaiaState({ fen: msg.fen, elo: msg.elo, data: msg.data })
        }
      } else if (msg.type === 'error') {
        if (
          botMaiaReqIdRef.current !== null &&
          msg.id === botMaiaReqIdRef.current
        ) {
          botMaiaReqIdRef.current = null
          botMaiaCallbackRef.current?.(null)
          botMaiaCallbackRef.current = null
        }
        setMaiaError(msg.message)
      }
    }
    const initMsg: MaiaWorkerRequest = { type: 'init' }
    maiaWorker.postMessage(initMsg)
    maiaWorkerRef.current = maiaWorker
  }, [needsMaiaWorker])

  // Trigger Stockfish analysis when needed (short debounce keeps rapid PGN scrubbing smooth)
  useEffect(() => {
    const service = engineRef.current
    if (!service) return

    if (!needsStockfish) {
      service.stop()
      return
    }

    const timer = window.setTimeout(() => {
      sfEvalForFenRef.current = {
        ...sfEvalForFenRef.current,
        fen,
      }
      setSfEvalFen(fen)
      const multiPv = engineMode === 'stockfish' ? 3 : 1
      const activeMoves = variation
        ? [
            ...moves.slice(0, variation.branchPly),
            ...variation.moves.slice(0, variation.cursor),
          ]
        : moves.slice(0, viewIndex)
      const uciHistory = activeMoves.map(
        (m) => `${m.from}${m.to}${m.promotion ?? ''}`,
      )
      const basePos =
        startFen === DEFAULT_POSITION ? 'position startpos' : `position fen ${startFen}`
      const positionCmd =
        uciHistory.length > 0
          ? `${basePos} moves ${uciHistory.join(' ')}`
          : basePos
      service.setFlavor(sfFlavor)
      service.analyze(fen, engineDepth, multiPv, positionCmd)
    }, 45)

    return () => window.clearTimeout(timer)
  }, [
    fen,
    needsStockfish,
    engineMode,
    engineDepth,
    sfFlavor,
    startFen,
    moves,
    viewIndex,
    variation,
  ])

  // Fetch Lichess Cloud Eval (depth 30-60+) when in 'cloud' mode
  useEffect(() => {
    if (!engineEnabled || isGameOver || engineMode !== 'cloud') return

    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setCloudState({ fen, loading: true, result: null, error: null })
      void fetchLichessCloudEval(fen, 3, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setCloudState({ fen, loading: false, result: res, error: null })
          }
        })
        .catch((err) => {
          if (controller.signal.aborted) return
          setCloudState({
            fen,
            loading: false,
            result: null,
            error:
              err instanceof Error
                ? err.message
                : 'Không thể kết nối Lichess Cloud Eval.',
          })
        })
    }, 120)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [fen, engineEnabled, engineMode, isGameOver])

  // Lichess Opening Explorer (masters DB) for current position
  useEffect(() => {
    if (!explorerOpen) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setExplorerLoading(true)
      setExplorerError(null)
      const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&topGames=0&moves=8`
      void fetch(url, { signal: controller.signal })
        .then((r) => {
          if (!r.ok) throw new Error(`Explorer ${r.status}`)
          return r.json() as Promise<any>
        })
        .then((data) => {
          if (controller.signal.aborted) return
          const moves = Array.isArray(data.moves)
            ? data.moves.map((m: any) => ({
                san: String(m.san ?? ''),
                uci: String(m.uci ?? ''),
                white: Number(m.white ?? 0),
                draws: Number(m.draws ?? 0),
                black: Number(m.black ?? 0),
                avgRating: typeof m.averageRating === 'number' ? m.averageRating : undefined,
              }))
            : []
          setExplorerData({
            fen,
            moves,
            opening: data.opening ? { eco: data.opening.eco, name: data.opening.name } : undefined,
          })
          setExplorerLoading(false)
        })
        .catch((err) => {
          if (controller.signal.aborted) return
          setExplorerError(err instanceof Error ? err.message : 'Explorer error')
          setExplorerLoading(false)
        })
    }, 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [explorerOpen, fen])

  // Run Maia-3 ONNX inference in Web Worker when model is ready and Maia/Compare is active
  useEffect(() => {
    const worker = maiaWorkerRef.current
    if (
      !worker ||
      !engineEnabled ||
      isGameOver ||
      maiaStatus !== 'ready' ||
      (engineMode !== 'maia' && engineMode !== 'compare')
    ) {
      return
    }

    const timer = window.setTimeout(() => {
      const nextId = maiaReqIdRef.current + 1
      maiaReqIdRef.current = nextId
      const req: MaiaWorkerRequest = {
        type: 'analyze',
        id: nextId,
        fen,
        elo: maiaElo,
      }
      worker.postMessage(req)
    }, 55)

    return () => window.clearTimeout(timer)
  }, [fen, engineEnabled, engineMode, isGameOver, maiaStatus, maiaElo])

  const activeBotPreset =
    BOT_PRESETS.find((b) => b.id === botPresetId) ?? BOT_PRESETS[0]
  const botColor: 'w' | 'b' = playerSide === 'w' ? 'b' : 'w'
  const isBotsTurn =
    botActive &&
    !isGameOver &&
    !variation &&
    viewIndex === moves.length &&
    turn === botColor

  // Automatic Bot Move Loop
  useEffect(() => {
    if (!isBotsTurn) return

    const controller = new AbortController()
    botAbortRef.current = controller

    const timer = window.setTimeout(() => {
      setBotThinking(true)

      const finishBotMove = (uci: string | null) => {
        if (controller.signal.aborted) return
        setBotThinking(false)
        const parsed = parseUciMove(uci)
        if (!parsed) return

        const nextGame = buildGameAtPly(startFen, moves, moves.length)
        const executed = nextGame.move({
          from: parsed.from,
          to: parsed.to,
          promotion: parsed.promotion,
        })
        if (soundEnabled) playSoundForMove(executed, nextGame)

        const updated: StoredMove[] = [
          ...moves,
          {
            from: executed.from,
            to: executed.to,
            san: executed.san,
            promotion: executed.promotion,
          },
        ]
        setMoves(updated)
        setViewIndex(updated.length)
        setSelectedSquare(null)
        setPendingPromotion(null)
      }

      if (activeBotPreset.engine === 'maia') {
        if (maiaStatus !== 'ready' || !maiaWorkerRef.current) {
          setBotThinking(false)
          return
        }
        const reqId = Date.now()
        botMaiaReqIdRef.current = reqId
        botMaiaCallbackRef.current = finishBotMove
        const req: MaiaWorkerRequest = {
          type: 'analyze',
          id: reqId,
          fen,
          elo: activeBotPreset.maiaElo ?? 1500,
        }
        maiaWorkerRef.current.postMessage(req)
      } else {
        void getStockfishBotMove(
          fen,
          {
            skillLevel: activeBotPreset.skillLevel,
            uciElo: activeBotPreset.uciElo,
            depth: activeBotPreset.depth ?? 10,
            movetimeMs: activeBotPreset.movetimeMs,
            flavor: sfFlavor,
          },
          controller.signal,
        )
          .then(finishBotMove)
          .catch(() => {
            if (!controller.signal.aborted) setBotThinking(false)
          })
      }
    }, 340)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
      botMaiaReqIdRef.current = null
      botMaiaCallbackRef.current = null
      setBotThinking(false)
    }
  }, [
    isBotsTurn,
    fen,
    startFen,
    moves,
    activeBotPreset,
    maiaStatus,
    soundEnabled,
    sfFlavor,
  ])

  const startBotMatch = (
    presetId: BotPresetId = botPresetId,
    side: 'w' | 'b' = playerSide,
  ) => {
    const preset = BOT_PRESETS.find((b) => b.id === presetId) ?? BOT_PRESETS[0]
    if (preset.engine === 'maia' && maiaStatus !== 'ready') {
      if (maiaStatus === 'idle' || maiaStatus === 'error') {
        triggerMaiaDownload()
      }
      return
    }

    botAbortRef.current?.abort()
    resetStockfishBotCache()
    clearReview()
    setIsAutoPlaying(false)
    setFlaggedSide(null)
    if (activeClockPreset.initialSec > 0) {
      setWhiteClock(activeClockPreset.initialSec)
      setBlackClock(activeClockPreset.initialSec)
    } else {
      setWhiteClock(null)
      setBlackClock(null)
    }
    setVariation(null)
    setLiveMoveCtx(null)
    setStartFen(DEFAULT_POSITION)
    setMoves([])
    setViewIndex(0)
    setOrientation(side)
    setBotPresetId(presetId)
    setPlayerSide(side)
    setBotActive(true)
    setSidebarTab('game')

    const botInfo: PlayerInfo = {
      name: `🤖 ${preset.name}`,
      title: 'BOT',
      rating: Number.parseInt(preset.eloLabel.replace(/\D/g, ''), 10) || undefined,
    }
    const humanInfo: PlayerInfo = { name: 'Bạn' }
    setPlayers(
      side === 'w'
        ? { white: humanInfo, black: botInfo }
        : { white: botInfo, black: humanInfo },
    )
    setGameMeta(`Đấu với ${preset.name} (${preset.eloLabel})`)
    setSelectedSquare(null)
    setPendingPromotion(null)
  }

  const stopBotMatch = () => {
    botAbortRef.current?.abort()
    setBotActive(false)
    setBotThinking(false)
  }

  const triggerMaiaDownload = () => {
    setMaiaError(null)
    const req: MaiaWorkerRequest = { type: 'download' }
    maiaWorkerRef.current?.postMessage(req)
  }

  const triggerFullStockfishDownload = async () => {
    if (sfFullStatus === 'downloading') return
    setSfFullError(null)
    setSfFullStatus('downloading')
    setSfFullProgress(0)
    try {
      await downloadFullStockfish((pct) => setSfFullProgress(pct))
      setSfFullStatus('ready')
      setSfFlavor('full')
    } catch (err) {
      setSfFullStatus('error')
      setSfFullError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to download Stockfish 19 Full NNUE.'
            : 'Không thể tải Stockfish 19 Full NNUE.',
      )
    }
  }

  const activeMaiaResult: MaiaInferenceResult | null =
    maiaState && maiaState.fen === fen && maiaState.elo === maiaElo
      ? maiaState.data
      : null
  const activeCloudResult =
    cloudState.fen === fen ? cloudState.result : null
  const isCloudLoading = cloudState.fen === fen && cloudState.loading
  const cloudError = cloudState.fen === fen ? cloudState.error : null

  // Choose primary evaluation for EvaluationBar based on active engine mode
  const activeEvalForBar: EngineEvaluation = (() => {
    if (isCheckmate) {
      return {
        ...sfEvaluation,
        cp: null,
        mate: turn === 'w' ? -1 : 1,
        bestMove: null,
        isSearching: false,
      }
    }
    if (isGameOver) {
      return {
        ...sfEvaluation,
        cp: 0,
        mate: null,
        bestMove: null,
        isSearching: false,
      }
    }
    // Keep EvaluationBar 100% in sync with Game Review eval when stepping through a reviewed game
    if (
      currentReviewMove &&
      !variation &&
      sidebarTab === 'review'
    ) {
      return {
        ...INITIAL_EVALUATION,
        cp: currentReviewMove.cp,
        mate: currentReviewMove.mate,
        depth: reviewEngine === 'stockfish-16' ? 16 : 12,
        targetDepth: reviewEngine === 'stockfish-16' ? 16 : 12,
        bestMove: currentReviewMove.bestMoveBefore,
        pv: [],
        isSearching: false,
        isReady: true,
      }
    }
    if (engineMode === 'cloud' && activeCloudResult?.lines[0]) {
      const top = activeCloudResult.lines[0]
      return {
        ...INITIAL_EVALUATION,
        cp: top.cp,
        mate: top.mate,
        depth: activeCloudResult.depth,
        targetDepth: activeCloudResult.depth,
        bestMove: top.moves[0] ?? null,
        pv: top.moves,
        isSearching: false,
        isReady: true,
      }
    }
    if (engineMode === 'maia' && activeMaiaResult) {
      // Convert Maia White win% (0–100) to approximate centipawn scale for EvaluationBar
      const p = Math.max(0.01, Math.min(0.99, activeMaiaResult.whiteWinPercent / 100))
      const approxCp = Math.round(Math.log(p / (1 - p)) / 0.00368208)
      return {
        ...INITIAL_EVALUATION,
        cp: approxCp,
        mate: null,
        depth: 1,
        targetDepth: 1,
        bestMove: activeMaiaResult.bestMove,
        pv: activeMaiaResult.bestMove ? [activeMaiaResult.bestMove] : [],
        isSearching: false,
        isReady: true,
      }
    }
    return sfEvaluation
  })()

  // Build engine suggestion arrows (or Coach "Best Move" hint arrow in Review tab)
  const engineArrows: BoardArrow[] = (() => {
    if (
      sidebarTab === 'review' &&
      showBestMoveHint &&
      currentReviewMove?.bestMoveBefore
    ) {
      const parsed = parseUciMove(currentReviewMove.bestMoveBefore)
      if (parsed) {
        return [
          {
            from: parsed.from,
            to: parsed.to,
            color: '#81b64c',
            opacity: 0.9,
          },
        ]
      }
    }

    if (!engineEnabled || !showBestMoveArrow || isGameOver) return []
    const arrows: BoardArrow[] = []

    const pushUnique = (uci: string | null, color: string, opacity = 0.8) => {
      const parsed = parseUciMove(uci)
      if (!parsed) return
      const duplicate = arrows.some(
        (a) => a.from === parsed.from && a.to === parsed.to,
      )
      if (!duplicate) {
        arrows.push({ from: parsed.from, to: parsed.to, color, opacity })
      }
    }

    if (engineMode === 'stockfish' || engineMode === 'compare') {
      pushUnique(sfEvaluation.bestMove, '#16a34a', 0.82) // Green: Stockfish 19
    }
    if (engineMode === 'cloud') {
      pushUnique(activeCloudResult?.lines[0]?.moves[0] ?? null, '#06b6d4', 0.84) // Cyan: Lichess Cloud
    }
    if (engineMode === 'maia' || engineMode === 'compare') {
      pushUnique(activeMaiaResult?.bestMove ?? null, '#c026d3', 0.8) // Fuchsia/Purple: Maia Human Move
    }

    return arrows
  })()

  // Build move rows supporting custom starting FEN (including Black to move first)
  const moveRows = useMemo(() => {
    const { startNumber, startsWithBlack } = getInitialMoveInfo(startFen)
    const rows: Array<{
      moveNumber: number
      white?: { san: string; ply: number; clock?: string }
      black?: { san: string; ply: number; clock?: string }
    }> = []

    let cursor = 0
    let currentNumber = startNumber
    if (startsWithBlack && moves.length > 0) {
      rows.push({
        moveNumber: currentNumber,
        black: { san: moves[0].san, ply: 1, clock: moves[0].clock },
      })
      cursor = 1
      currentNumber += 1
    }
    while (cursor < moves.length) {
      const whiteMove = { san: moves[cursor].san, ply: cursor + 1, clock: moves[cursor].clock }
      const blackMove =
        cursor + 1 < moves.length
          ? { san: moves[cursor + 1].san, ply: cursor + 2, clock: moves[cursor + 1].clock }
          : undefined
      rows.push({
        moveNumber: currentNumber,
        white: whiteMove,
        black: blackMove,
      })
      cursor += 2
      currentNumber += 1
    }
    return rows
  }, [startFen, moves])

  // Keep active move visible ONLY inside the move list container (never scroll the page/window on mobile)
  useEffect(() => {
    const container = moveListContainerRef.current
    const activeEl = activeMoveRef.current
    if (!container || !activeEl) return

    const containerRect = container.getBoundingClientRect()
    const itemRect = activeEl.getBoundingClientRect()
    const padding = 8

    if (itemRect.top < containerRect.top + padding) {
      container.scrollTop -= containerRect.top + padding - itemRect.top
    } else if (itemRect.bottom > containerRect.bottom - padding) {
      container.scrollTop += itemRect.bottom - (containerRect.bottom - padding)
    }
  }, [viewIndex])

  // Keyboard navigation for replay (ArrowLeft / ArrowRight / ArrowUp / ArrowDown / Home / End)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (importModalTab !== null) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        if (variation) {
          if (variation.cursor <= 1) {
            setViewIndex(variation.branchPly)
            setVariation(null)
            if (soundEnabled) {
              chessSounds.play(
                variation.branchPly > 0
                  ? getSoundForSan(moves[variation.branchPly - 1]?.san)
                  : 'move',
              )
            }
          } else {
            const nextCursor = variation.cursor - 1
            setVariation({ ...variation, cursor: nextCursor })
            if (soundEnabled) {
              chessSounds.play(getSoundForSan(variation.moves[nextCursor - 1]?.san))
            }
          }
        } else {
          setViewIndex((prev) => {
            const next = Math.max(0, prev - 1)
            if (next !== prev && soundEnabled) {
              chessSounds.play(
                next > 0 ? getSoundForSan(moves[next - 1]?.san) : 'move',
              )
            }
            return next
          })
        }
        setShowBestMoveHint(false)
        setSelectedSquare(null)
        setPendingPromotion(null)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (variation) {
          if (variation.cursor < variation.moves.length) {
            const nextCursor = variation.cursor + 1
            setVariation({ ...variation, cursor: nextCursor })
            if (soundEnabled) {
              chessSounds.play(getSoundForSan(variation.moves[nextCursor - 1]?.san))
            }
          }
        } else {
          setViewIndex((prev) => {
            const next = Math.min(moves.length, prev + 1)
            if (next !== prev && soundEnabled) {
              chessSounds.play(getSoundForSan(moves[next - 1]?.san))
            }
            return next
          })
        }
        setShowBestMoveHint(false)
        setSelectedSquare(null)
        setPendingPromotion(null)
      } else if (e.key === 'Home' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (variation) {
          setViewIndex(variation.branchPly)
          setVariation(null)
          if (soundEnabled) chessSounds.play('move')
        } else {
          setViewIndex((prev) => {
            if (prev !== 0 && soundEnabled) chessSounds.play('move')
            return 0
          })
        }
        setShowBestMoveHint(false)
        setSelectedSquare(null)
        setPendingPromotion(null)
      } else if (e.key === 'End' || e.key === 'ArrowDown') {
        e.preventDefault()
        if (variation) {
          if (variation.cursor !== variation.moves.length) {
            setVariation({ ...variation, cursor: variation.moves.length })
            if (soundEnabled) {
              chessSounds.play(
                getSoundForSan(variation.moves[variation.moves.length - 1]?.san),
              )
            }
          }
        } else {
          setViewIndex((prev) => {
            if (prev !== moves.length && soundEnabled) {
              chessSounds.play(getSoundForSan(moves[moves.length - 1]?.san))
            }
            return moves.length
          })
        }
        setShowBestMoveHint(false)
        setSelectedSquare(null)
        setPendingPromotion(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [importModalTab, moves, soundEnabled, variation])

  const cancelReview = () => {
    reviewAbortRef.current?.abort()
    reviewAbortRef.current = null
    setReviewProgress(null)
  }

  const clearReview = () => {
    cancelReview()
    setReviewResult(null)
    setReviewError(null)
  }

  const startGameReview = async (
    targetStartFen = startFen,
    targetMoves = moves,
    engineId: ReviewEngineId = reviewEngine,
  ) => {
    if (targetMoves.length === 0) return

    cancelReview()
    const controller = new AbortController()
    reviewAbortRef.current = controller
    setReviewError(null)
    setReviewResult(null)
    setShowBestMoveHint(false)
    setSidebarTab('review')
    setReviewProgress({ completed: 0, total: targetMoves.length + 1 })

    try {
      let lastProgressUiMs = 0
      const result = await runFullGameReview(targetStartFen, targetMoves, {
        engineId,
        stockfishFlavor: sfFlavor,
        lang,
        signal: controller.signal,
        onProgress: (completed, total) => {
          const now = performance.now()
          if (completed >= total || now - lastProgressUiMs >= 65) {
            lastProgressUiMs = now
            setReviewProgress({ completed, total })
          }
        },
      })
      if (!controller.signal.aborted) {
        setReviewResult(result)
        setReviewProgress(null)
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setReviewError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not complete full game review.'
            : 'Không thể hoàn tất phân tích toàn ván.',
      )
      setReviewProgress(null)
    }
  }

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return new Set<Square>()
    const moves = displayGame.moves({ square: selectedSquare, verbose: true })
    return new Set<Square>(moves.map((m) => m.to))
  }, [selectedSquare, displayGame])

  const commitMove = (
    from: Square,
    to: Square,
    promotion?: PieceSymbol,
    atPly?: number,
  ) => {
    // 1. If already inside a variation (and not jumping to a specific mainline ply), extend variation
    if (variation && atPly === undefined) {
      const prefix = [
        ...moves.slice(0, variation.branchPly),
        ...variation.moves.slice(0, variation.cursor),
      ]
      const nextGame = buildGameAtPly(startFen, prefix, prefix.length)
      const fenBefore = nextGame.fen()
      const moverColor = nextGame.turn()
      const beforeSnapshot =
        sfEvalForFenRef.current.fen === fenBefore
          ? {
              cp: sfEvalForFenRef.current.cp,
              mate: sfEvalForFenRef.current.mate,
              bestMove: sfEvalForFenRef.current.bestMove,
            }
          : { cp: 0, mate: null, bestMove: null }

      const executed = nextGame.move({ from, to, promotion })
      const nextVarMoves: StoredMove[] = [
        ...variation.moves.slice(0, variation.cursor),
        {
          from: executed.from,
          to: executed.to,
          san: executed.san,
          promotion: executed.promotion,
        },
      ]

      if (soundEnabled) playSoundForMove(executed, nextGame)

      setVariation({
        branchPly: variation.branchPly,
        moves: nextVarMoves,
        cursor: nextVarMoves.length,
      })
      setLiveMoveCtx({
        fenAfter: nextGame.fen(),
        fenBefore,
        ply: variation.branchPly + nextVarMoves.length,
        to: executed.to,
        uci: `${executed.from}${executed.to}${executed.promotion ?? ''}`,
        san: executed.san,
        color: moverColor,
        isCheckmate: nextGame.isCheckmate(),
        before: beforeSnapshot,
      })
      setSelectedSquare(null)
      setPendingPromotion(null)
      return
    }

    const targetPly = atPly ?? viewIndex
    const nextGame = buildGameAtPly(startFen, moves, targetPly)
    const fenBefore = nextGame.fen()
    const moverColor = nextGame.turn()
    const beforeSnapshot =
      sfEvalForFenRef.current.fen === fenBefore
        ? {
            cp: sfEvalForFenRef.current.cp,
            mate: sfEvalForFenRef.current.mate,
            bestMove: sfEvalForFenRef.current.bestMove,
          }
        : { cp: 0, mate: null, bestMove: null }

    const executed = nextGame.move({ from, to, promotion })
    const fenAfter = nextGame.fen()
    const newMove: StoredMove = {
      from: executed.from,
      to: executed.to,
      san: executed.san,
      promotion: executed.promotion,
    }

    if (soundEnabled) {
      playSoundForMove(executed, nextGame)
    }

    // 2. If user played the exact next mainline move while reviewing, simply step forward along mainline
    const existingNext = moves[targetPly]
    if (
      existingNext &&
      existingNext.from === newMove.from &&
      existingNext.to === newMove.to &&
      (existingNext.promotion ?? undefined) === (newMove.promotion ?? undefined)
    ) {
      setVariation(null)
      setViewIndex(targetPly + 1)
      setShowBestMoveHint(false)
      setSelectedSquare(null)
      setPendingPromotion(null)
      return
    }

    // 3. Branch non-destructively into a variation when exploring earlier in the game,
    //    when Game Review is active, or when trying a suggested Coach move
    const shouldBranch =
      targetPly < moves.length ||
      reviewResult !== null ||
      atPly !== undefined

    if (shouldBranch) {
      setVariation({
        branchPly: targetPly,
        moves: [newMove],
        cursor: 1,
      })
      setShowBestMoveHint(false)
      setLiveMoveCtx({
        fenAfter,
        fenBefore,
        ply: targetPly + 1,
        to: executed.to,
        uci: `${executed.from}${executed.to}${executed.promotion ?? ''}`,
        san: executed.san,
        color: moverColor,
        isCheckmate: nextGame.isCheckmate(),
        before: beforeSnapshot,
      })
      setSelectedSquare(null)
      setPendingPromotion(null)
      return
    }

    // 4. Normal live play at the end of mainline
    const updatedMoves: StoredMove[] = [...moves, newMove]
    clearReview()
    setLiveMoveCtx({
      fenAfter,
      fenBefore,
      ply: updatedMoves.length,
      to: executed.to,
      uci: `${executed.from}${executed.to}${executed.promotion ?? ''}`,
      san: executed.san,
      color: moverColor,
      isCheckmate: nextGame.isCheckmate(),
      before: beforeSnapshot,
    })
    setMoves(updatedMoves)
    setViewIndex(updatedMoves.length)
    if (activeClockPreset.incrementSec > 0 && whiteClock !== null && blackClock !== null) {
      if (moverColor === 'w') {
        setWhiteClock((prev) => (prev !== null ? prev + activeClockPreset.incrementSec : null))
      } else {
        setBlackClock((prev) => (prev !== null ? prev + activeClockPreset.incrementSec : null))
      }
    }
    setSelectedSquare(null)
    setPendingPromotion(null)
  }

  const tryMove = (from: Square, to: Square) => {
    if (isGameOver || isBotsTurn || botThinking) return

    const candidateMoves = displayGame
      .moves({ square: from, verbose: true })
      .filter((m) => m.to === to)

    if (candidateMoves.length === 0) {
      setSelectedSquare(null)
      return
    }

    const isPromotion = candidateMoves.some((m) => m.promotion)
    if (isPromotion) {
      setPendingPromotion({ from, to, color: displayGame.turn() })
      return
    }

    commitMove(from, to)
  }

  const handleSquareSelect = (square: Square) => {
    if (isGameOver || pendingPromotion || isBotsTurn || botThinking) return

    if (selectedSquare && legalTargets.has(square)) {
      tryMove(selectedSquare, square)
      return
    }

    const piece = displayGame.get(square)
    if (piece && piece.color === displayGame.turn()) {
      setSelectedSquare(selectedSquare === square ? null : square)
    } else {
      setSelectedSquare(null)
    }
  }

  const handleSelectPromotion = (promotionPiece: PieceSymbol) => {
    if (!pendingPromotion) return
    commitMove(pendingPromotion.from, pendingPromotion.to, promotionPiece)
  }

  const handleUndo = () => {
    if (variation) {
      if (variation.cursor <= 1) {
        setViewIndex(variation.branchPly)
        setVariation(null)
      } else {
        const nextVarMoves = variation.moves.slice(0, variation.cursor - 1)
        setVariation({
          branchPly: variation.branchPly,
          moves: nextVarMoves,
          cursor: nextVarMoves.length,
        })
      }
      setPendingPromotion(null)
      setSelectedSquare(null)
      if (soundEnabled) chessSounds.play('move')
      return
    }

    if (viewIndex === 0) return
    clearReview()
    const nextMoves = moves.slice(0, viewIndex - 1)
    setMoves(nextMoves)
    setViewIndex(nextMoves.length)
    setPendingPromotion(null)
    setSelectedSquare(null)
    if (soundEnabled) chessSounds.play('move')
  }

  const handleReset = () => {
    botAbortRef.current?.abort()
    setBotActive(false)
    setBotThinking(false)
    setIsAutoPlaying(false)
    setFlaggedSide(null)
    if (activeClockPreset.initialSec > 0) {
      setWhiteClock(activeClockPreset.initialSec)
      setBlackClock(activeClockPreset.initialSec)
    } else {
      setWhiteClock(null)
      setBlackClock(null)
    }
    clearReview()
    setVariation(null)
    setLiveMoveCtx(null)
    setStartFen(DEFAULT_POSITION)
    setMoves([])
    setViewIndex(0)
    setPlayers(DEFAULT_PLAYERS)
    setGameMeta(null)
    setSourcePlatform('unknown')
    setPgnResult(null)
    setPendingPromotion(null)
    setSelectedSquare(null)
  }

  const handleImportFen = (loadedFen: string) => {
    botAbortRef.current?.abort()
    setBotActive(false)
    setBotThinking(false)
    setIsAutoPlaying(false)
    setFlaggedSide(null)
    if (activeClockPreset.initialSec > 0) {
      setWhiteClock(activeClockPreset.initialSec)
      setBlackClock(activeClockPreset.initialSec)
    } else {
      setWhiteClock(null)
      setBlackClock(null)
    }
    clearReview()
    setVariation(null)
    setLiveMoveCtx(null)
    setStartFen(loadedFen)
    setMoves([])
    setViewIndex(0)
    setPlayers(DEFAULT_PLAYERS)
    setGameMeta('Thế cờ tùy chỉnh (FEN)')
    setPendingPromotion(null)
    setSelectedSquare(null)
  }

  const loadPgnInternal = (
    pgnText: string,
    opts?: {
      autoReview?: boolean
      orientation?: 'w' | 'b'
      fallbackWhite?: string
      fallbackBlack?: string
      whiteTitle?: string
      blackTitle?: string
      whiteRating?: number
      blackRating?: number
      metaOverride?: string
      explicitTimeControl?: string
      explicitResult?: '1-0' | '0-1' | '1/2-1/2' | '*'
      platform?: 'chesscom' | 'lichess' | 'unknown'
    },
  ) => {
    botAbortRef.current?.abort()
    setBotActive(false)
    setBotThinking(false)
    setIsAutoPlaying(false)
    setFlaggedSide(null)
    if (activeClockPreset.initialSec > 0) {
      setWhiteClock(activeClockPreset.initialSec)
      setBlackClock(activeClockPreset.initialSec)
    } else {
      setWhiteClock(null)
      setBlackClock(null)
    }
    clearReview()
    const {
      chess: parsed,
      headers,
      startFen: customStartFen,
    } = parsePgnRobust(pgnText)
    setTimeControl(detectTimeControl(headers, opts?.explicitTimeControl))
    const siteStr = (headers.Site ?? '').toLowerCase()
    setSourcePlatform(
      opts?.platform ??
        (siteStr.includes('lichess')
          ? 'lichess'
          : siteStr.includes('chess.com')
            ? 'chesscom'
            : 'unknown'),
    )
    const rawRes = opts?.explicitResult ?? headers.Result
    setPgnResult(
      rawRes === '1-0' || rawRes === '0-1' || rawRes === '1/2-1/2'
        ? rawRes
        : null,
    )

    const verboseMoves = parsed.history({ verbose: true })

    // Extract per-move clock (remaining time) from PGN comments like {[%clk 0:09:58]}
    const comments =
      typeof parsed.getComments === 'function' ? parsed.getComments() : []
    const clockByFen = new Map<string, string>()
    for (const c of comments) {
      const m = c.comment?.match(/\[%clk ([^\]]+)\]/)
      if (m && c.fen) clockByFen.set(c.fen, m[1])
    }

    const tempGame = new Chess()
    if (customStartFen !== DEFAULT_POSITION) {
      try {
        tempGame.load(customStartFen)
      } catch {
        // ignore
      }
    }
    const importedMoves: StoredMove[] = verboseMoves.map((m) => {
      try {
        tempGame.move({ from: m.from, to: m.to, promotion: m.promotion })
      } catch {
        // ignore
      }
      const clock = clockByFen.get(tempGame.fen())
      return {
        from: m.from,
        to: m.to,
        san: m.san,
        promotion: m.promotion,
        clock,
      }
    })

    setVariation(null)
    setLiveMoveCtx(null)
    setStartFen(customStartFen)
    setMoves(importedMoves)
    setViewIndex(0)
    if (opts?.orientation) {
      setOrientation(opts.orientation)
    }
    const parseElo = (raw?: string): number | undefined => {
      if (!raw) return undefined
      const n = Number.parseInt(raw, 10)
      return Number.isNaN(n) || n <= 0 ? undefined : n
    }

    const whiteName =
      headers.White && headers.White !== '?'
        ? headers.White
        : opts?.fallbackWhite ?? DEFAULT_PLAYERS.white.name
    const blackName =
      headers.Black && headers.Black !== '?'
        ? headers.Black
        : opts?.fallbackBlack ?? DEFAULT_PLAYERS.black.name

    setPlayers({
      white: {
        name: whiteName,
        title: headers.WhiteTitle || opts?.whiteTitle,
        rating: parseElo(headers.WhiteElo) ?? opts?.whiteRating,
      },
      black: {
        name: blackName,
        title: headers.BlackTitle || opts?.blackTitle,
        rating: parseElo(headers.BlackElo) ?? opts?.blackRating,
      },
    })

    if (opts?.metaOverride) {
      setGameMeta(opts.metaOverride)
    } else {
      const metaParts = [headers.Event, headers.Date?.slice(0, 4)].filter(
        (v) => v && v !== '?' && v !== '????',
      )
      setGameMeta(metaParts.length > 0 ? metaParts.join(' • ') : 'Ván đấu PGN')
    }

    setPendingPromotion(null)
    setSelectedSquare(null)

    if (opts?.autoReview && importedMoves.length > 0) {
      void startGameReview(customStartFen, importedMoves)
    }
  }

  const handleImportPgn = (pgnText: string, autoReview = false) => {
    loadPgnInternal(pgnText, { autoReview })
  }

  const handleImportOnlineGame = (game: OnlineGameSummary) => {
    const platformLabel = game.platform === 'chesscom' ? 'Chess.com' : 'Lichess'
    const meta = [platformLabel, game.timeControl.toUpperCase(), game.dateLabel]
      .filter(Boolean)
      .join(' • ')

    loadPgnInternal(game.pgn, {
      autoReview: true,
      orientation: game.userColor,
      fallbackWhite: game.whiteName,
      fallbackBlack: game.blackName,
      whiteTitle: game.whiteTitle,
      blackTitle: game.blackTitle,
      whiteRating: game.whiteRating,
      blackRating: game.blackRating,
      metaOverride: meta,
      explicitTimeControl: game.timeControl,
      explicitResult: game.result,
      platform: game.platform,
    })

    // Enrich both players asynchronously with official Title & FIDE rating from platform profile API
    void Promise.all([
      fetchOnlinePlayerProfile(game.platform, game.whiteName),
      fetchOnlinePlayerProfile(game.platform, game.blackName),
    ]).then(([whiteProfile, blackProfile]) => {
      setPlayers((prev) => ({
        white:
          prev.white.name.toLowerCase() === game.whiteName.toLowerCase()
            ? {
                ...prev.white,
                title: prev.white.title ?? whiteProfile?.title,
                fideRating: whiteProfile?.fideRating ?? prev.white.fideRating,
              }
            : prev.white,
        black:
          prev.black.name.toLowerCase() === game.blackName.toLowerCase()
            ? {
                ...prev.black,
                title: prev.black.title ?? blackProfile?.title,
                fideRating: blackProfile?.fideRating ?? prev.black.fideRating,
              }
            : prev.black,
      }))
    })
  }

  const jumpToPly = (ply: number) => {
    const clamped = Math.max(0, Math.min(moves.length, ply))
    if ((clamped !== viewIndex || variation !== null) && soundEnabled) {
      chessSounds.play(
        clamped > 0 ? getSoundForSan(moves[clamped - 1]?.san) : 'move',
      )
    }
    setVariation(null)
    setViewIndex(clamped)
    setShowBestMoveHint(false)
    setSelectedSquare(null)
    setPendingPromotion(null)
  }

  const exitVariation = () => {
    if (!variation) return
    setViewIndex(variation.branchPly)
    setVariation(null)
    setSelectedSquare(null)
    setPendingPromotion(null)
    if (soundEnabled) {
      chessSounds.play(
        variation.branchPly > 0
          ? getSoundForSan(moves[variation.branchPly - 1]?.san)
          : 'move',
      )
    }
  }

  const stepPrev = () => {
    if (variation) {
      if (variation.cursor <= 1) {
        exitVariation()
      } else {
        const nextCursor = variation.cursor - 1
        setVariation({ ...variation, cursor: nextCursor })
        if (soundEnabled) {
          chessSounds.play(getSoundForSan(variation.moves[nextCursor - 1]?.san))
        }
      }
      return
    }
    jumpToPly(viewIndex - 1)
  }

  const stepNext = () => {
    if (variation) {
      if (variation.cursor < variation.moves.length) {
        const nextCursor = variation.cursor + 1
        setVariation({ ...variation, cursor: nextCursor })
        if (soundEnabled) {
          chessSounds.play(getSoundForSan(variation.moves[nextCursor - 1]?.san))
        }
      }
      return
    }
    jumpToPly(viewIndex + 1)
  }

  const stepStart = () => {
    if (variation) {
      exitVariation()
      return
    }
    jumpToPly(0)
  }

  const stepEnd = () => {
    if (variation) {
      if (variation.cursor < variation.moves.length) {
        setVariation({ ...variation, cursor: variation.moves.length })
        if (soundEnabled) {
          chessSounds.play(
            getSoundForSan(variation.moves[variation.moves.length - 1]?.san),
          )
        }
      }
      return
    }
    jumpToPly(moves.length)
  }

  const handleCopy = async (type: 'fen' | 'pgn') => {
    try {
      const text =
        type === 'fen'
          ? fen
          : buildGameAtPly(startFen, moves, moves.length).pgn()
      await navigator.clipboard.writeText(text)
      setCopiedType(type)
      setTimeout(() => setCopiedType(null), 1500)
    } catch {
      // Ignore clipboard errors in restricted environments
    }
  }

  const handleDownloadPgn = () => {
    if (moves.length === 0) return
    const pgnText = buildGameAtPly(startFen, moves, moves.length).pgn()
    const blob = new Blob([pgnText], { type: 'application/x-chess-pgn;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `justchess-${new Date().toISOString().slice(0, 10)}.pgn`
    link.click()
    URL.revokeObjectURL(url)
  }

  const playUciMoveIfValid = (uci: string | null, atPly?: number) => {
    const parsed = parseUciMove(uci)
    if (!parsed) return
    const targetPly = atPly ?? viewIndex
    if (atPly === undefined && isGameOver) return
    commitMove(parsed.from, parsed.to, parsed.promotion, targetPly)
  }

  const saveCurrentGameToHistory = () => {
    if (moves.length === 0) return
    const item: SavedHistoryItem = {
      id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      savedAt: new Date().toISOString(),
      name:
        gameMeta ||
        `${players.white.name} vs ${players.black.name}`,
      startFen,
      moves,
      players,
      gameMeta,
      pgnResult,
    }
    setGameHistory((prev) => {
      const next = [item, ...prev].slice(0, 30)
      try { window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next)) } catch {}
      return next
    })
    setHistorySavedFlash(true)
    setTimeout(() => setHistorySavedFlash(false), 1500)
  }

  const loadHistoryItem = (item: SavedHistoryItem) => {
    clearReview()
    setVariation(null)
    setLiveMoveCtx(null)
    setStartFen(item.startFen)
    setMoves(item.moves)
    setViewIndex(item.moves.length)
    setPlayers(item.players)
    setGameMeta(item.name)
    setPgnResult(item.pgnResult)
    setSelectedSquare(null)
    setPendingPromotion(null)
    setShowHistory(false)
  }

  const deleteHistoryItem = (id: string) => {
    setGameHistory((prev) => {
      const next = prev.filter((i) => i.id !== id)
      try { window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }

  const handlePlayFromHere = () => {
    const currentFen = fen
    const nextMoves = moves.slice(0, viewIndex)
    clearReview()
    setVariation(null)
    setLiveMoveCtx(null)
    setStartFen(currentFen === DEFAULT_POSITION ? DEFAULT_POSITION : currentFen)
    setMoves(nextMoves)
    setViewIndex(nextMoves.length)
    setSelectedSquare(null)
    setPendingPromotion(null)
    setBotActive(false)
    setBotThinking(false)
    setGameMeta(isEn ? 'Position continued' : 'Tiếp tục từ thế cờ')
  }

  const topColor: 'w' | 'b' = orientation === 'w' ? 'b' : 'w'
  const bottomColor: 'w' | 'b' = orientation
  const isReviewingEarlier = viewIndex < moves.length

  return (
    <div className={`flex min-h-screen flex-col bg-transparent text-stone-200 ${compactUI ? 'compact-ui' : ''}`}>
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0f1115]/72 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#95d154] to-[#6ea83a] text-lg font-black text-[#12110f] shadow-[0_8px_24px_-12px_rgba(129,182,76,0.8)]">
              ♞
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                  JustChess
                </h1>
                <span className="hidden rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-stone-400 sm:inline">
                  {isEn ? 'Play & Analyze' : 'Chơi & Phân tích'}
                </span>
              </div>
              <p className="hidden truncate text-xs text-stone-500 sm:block">
                {gameMeta ?? (isEn ? 'Clean board. Strong analysis.' : 'Bàn cờ gọn gàng. Phân tích mạnh mẽ.')}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setImportModalTab('online')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#81b64c] px-3 py-2 text-xs font-bold text-[#12110f] shadow-[0_8px_20px_-12px_rgba(129,182,76,0.9)] transition hover:bg-[#93c85a] active:scale-[0.98]"
            >
              <UploadIcon className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{isEn ? 'Load Game' : 'Tải ván'}</span>
              <span className="sm:hidden">{isEn ? 'Load' : 'Tải'}</span>
            </button>

            <button
              type="button"
              onClick={() => setPuzzleModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] px-3 py-2 text-xs font-semibold text-stone-200 ring-1 ring-white/[0.08] transition hover:bg-white/[0.09] active:scale-[0.98]"
            >
              <span className="text-sm leading-none">🧩</span>
              <span className="hidden sm:inline">{isEn ? 'Puzzles' : 'Bài tập'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHistory(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] px-3 py-2 text-xs font-semibold text-stone-200 ring-1 ring-white/[0.08] transition hover:bg-white/[0.09] active:scale-[0.98]"
            >
              <span className="text-sm leading-none">🗂</span>
              <span className="hidden sm:inline">{isEn ? 'History' : 'Lịch sử'}</span>
            </button>

            <div className="hidden h-6 w-px bg-white/[0.08] sm:block" />

            <div
              className="hidden items-center gap-1 rounded-xl bg-white/[0.04] p-1 ring-1 ring-white/[0.07] md:flex"
              role="group"
              aria-label={isEn ? 'Board theme' : 'Chọn màu bàn cờ'}
            >
              {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                const t = BOARD_THEMES[id]
                const active = id === themeId
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setThemeId(id)}
                    title={t.name}
                    aria-label={t.name}
                    className={[
                      'rounded-lg p-1.5 transition',
                      active
                        ? 'bg-white/[0.1] ring-1 ring-white/[0.12]'
                        : 'hover:bg-white/[0.06]',
                    ].join(' ')}
                  >
                    <span className="grid h-4 w-4 grid-cols-2 overflow-hidden rounded-[3px] ring-1 ring-black/30">
                      <span style={{ backgroundColor: t.light }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.dark }} />
                      <span style={{ backgroundColor: t.light }} />
                    </span>
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={handleToggleLanguage}
              title={isEn ? 'Switch to Vietnamese' : 'Chuyển sang tiếng Anh'}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-[11px] font-bold text-stone-300 ring-1 ring-white/[0.08] transition hover:bg-white/[0.08] hover:text-white"
            >
              {lang === 'vi' ? 'VI' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => setCompactUI((prev) => !prev)}
              title={compactUI ? (isEn ? 'Comfortable layout' : 'Giao diện thoáng') : (isEn ? 'Compact layout' : 'Giao diện gọn')}
              className={[
                'flex h-9 w-9 items-center justify-center rounded-xl ring-1 transition',
                compactUI
                  ? 'bg-[#81b64c]/15 text-[#b4e07c] ring-[#81b64c]/30'
                  : 'bg-white/[0.04] text-stone-300 ring-white/[0.08] hover:bg-white/[0.08]',
              ].join(' ')}
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                {compactUI ? <path d="M5 12h14" /> : <><path d="M5 12h14" /><path d="M12 5v14" /></>}
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              title={soundEnabled ? (isEn ? 'Mute sound' : 'Tắt âm thanh') : (isEn ? 'Enable sound' : 'Bật âm thanh')}
              className={[
                'flex h-9 w-9 items-center justify-center rounded-xl ring-1 transition',
                soundEnabled
                  ? 'bg-white/[0.04] text-stone-300 ring-white/[0.08] hover:bg-white/[0.08]'
                  : 'bg-white/[0.02] text-stone-500 ring-white/[0.05] hover:text-stone-300',
              ].join(' ')}
            >
              {soundEnabled ? <VolumeOnIcon className="h-4 w-4" /> : <VolumeOffIcon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShowShortcuts(true)}
              title={isEn ? 'Keyboard shortcuts' : 'Phím tắt'}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-stone-300 ring-1 ring-white/[0.08] transition hover:bg-white/[0.08] hover:text-white"
            >
              <span className="text-sm font-bold">?</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1400px] flex-1 items-start gap-4 px-3 py-4 sm:px-4 sm:py-5 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-5 xl:gap-6">
        {/* Left column: Evaluation Bar + Player Bars + Chessboard */}
        <section className="flex flex-col items-center gap-2 sm:gap-3">
          {/* Top PlayerBar aligned with chessboard */}
          <div className="flex w-full max-w-[min(100%,760px)] gap-1.5 sm:gap-2.5">
            <div className="w-4.5 shrink-0 sm:w-7" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <PlayerBar
                lang={lang}
                name={
                  topColor === 'w' ? players.white.name : players.black.name
                }
                title={
                  topColor === 'w' ? players.white.title : players.black.title
                }
                rating={
                  topColor === 'w' ? players.white.rating : players.black.rating
                }
                fideRating={
                  topColor === 'w'
                    ? players.white.fideRating
                    : players.black.fideRating
                }
                color={topColor}
                isTurn={!isGameOver && turn === topColor}
                isInCheck={displayGame.inCheck() && turn === topColor}
                capturedPieces={
                  topColor === 'w'
                    ? material.capturedByWhite
                    : material.capturedByBlack
                }
                materialAdvantage={
                  topColor === 'w'
                    ? material.whiteAdvantage
                    : material.blackAdvantage
                }
                clockSeconds={topColor === 'w' ? whiteClock : blackClock}
              />
            </div>
          </div>

          {/* Evaluation Bar + Chessboard row */}
          <div className="flex w-full max-w-[min(100%,760px)] items-stretch gap-1.5 sm:gap-2.5">
            <EvaluationBar
              lang={lang}
              evaluation={activeEvalForBar}
              orientation={orientation}
              enabled={engineEnabled}
              gameResult={
                isCheckmate
                  ? turn === 'w'
                    ? '0-1'
                    : '1-0'
                  : isGameOver
                    ? '1/2-1/2'
                    : null
              }
            />
            <div className="min-w-0 flex-1">
              <ChessBoard
                board={board}
                fenKey={fen}
                turn={turn}
                orientation={orientation}
                theme={theme}
                selectedSquare={selectedSquare}
                legalTargets={legalTargets}
                lastMove={lastMove}
                moveBadge={activeMoveBadge}
                engineArrows={engineArrows}
                checkedKingSquare={checkedKingSquare}
                pendingPromotion={pendingPromotion}
                onSquareSelect={handleSquareSelect}
                onMoveAttempt={tryMove}
                onSelectPromotion={handleSelectPromotion}
                onCancelPromotion={() => setPendingPromotion(null)}
              />
            </div>
          </div>

          {/* Bottom PlayerBar aligned with chessboard */}
          <div className="flex w-full max-w-[min(100%,760px)] gap-1.5 sm:gap-2.5">
            <div className="w-4.5 shrink-0 sm:w-7" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <PlayerBar
                lang={lang}
                name={
                  bottomColor === 'w' ? players.white.name : players.black.name
                }
                title={
                  bottomColor === 'w'
                    ? players.white.title
                    : players.black.title
                }
                rating={
                  bottomColor === 'w'
                    ? players.white.rating
                    : players.black.rating
                }
                fideRating={
                  bottomColor === 'w'
                    ? players.white.fideRating
                    : players.black.fideRating
                }
                color={bottomColor}
                isTurn={!isGameOver && turn === bottomColor}
                isInCheck={displayGame.inCheck() && turn === bottomColor}
                capturedPieces={
                  bottomColor === 'w'
                    ? material.capturedByWhite
                    : material.capturedByBlack
                }
                materialAdvantage={
                  bottomColor === 'w'
                    ? material.whiteAdvantage
                    : material.blackAdvantage
                }
                clockSeconds={bottomColor === 'w' ? whiteClock : blackClock}
              />
            </div>
          </div>

          <div className="flex w-full max-w-[min(100%,760px)] gap-1.5 sm:gap-2.5 lg:hidden">
            <div className="w-5 shrink-0 sm:w-7" aria-hidden="true" />
            <div className="grid min-w-0 flex-1 grid-cols-5 gap-1 rounded-2xl bg-white/[0.04] p-1.5 ring-1 ring-white/[0.07]">
              <button type="button" onClick={stepStart} disabled={!variation && viewIndex === 0} aria-label="First" className="flex min-h-[44px] items-center justify-center rounded-xl text-stone-300 transition hover:bg-white/[0.06] disabled:opacity-30"><FirstMoveIcon className="h-5 w-5" /></button>
              <button type="button" onClick={stepPrev} disabled={!variation && viewIndex === 0} aria-label="Previous" className="flex min-h-[44px] items-center justify-center rounded-xl text-stone-300 transition hover:bg-white/[0.06] disabled:opacity-30"><PrevMoveIcon className="h-5 w-5" /></button>
              <button type="button" onClick={() => { if (isAutoPlaying) setIsAutoPlaying(false); else { setVariation(null); if (viewIndex >= moves.length) setViewIndex(0); setIsAutoPlaying(true) } }} disabled={moves.length === 0} aria-label="Play" className={`flex min-h-[44px] items-center justify-center rounded-xl transition disabled:opacity-30 ${isAutoPlaying ? 'bg-[#81b64c] text-[#12110f]' : 'text-stone-300 hover:bg-white/[0.06]'}`}>{isAutoPlaying ? <PauseIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5" />}</button>
              <button type="button" onClick={stepNext} disabled={variation ? variation.cursor >= variation.moves.length : viewIndex >= moves.length} aria-label="Next" className="flex min-h-[44px] items-center justify-center rounded-xl text-stone-300 transition hover:bg-white/[0.06] disabled:opacity-30"><NextMoveIcon className="h-5 w-5" /></button>
              <button type="button" onClick={() => setOrientation((prev) => (prev === 'w' ? 'b' : 'w'))} aria-label="Flip" className="flex min-h-[44px] items-center justify-center rounded-xl text-stone-300 transition hover:bg-white/[0.06]"><FlipIcon className="h-5 w-5" /></button>
            </div>
          </div>

          <div className="hidden w-full max-w-[min(100%,760px)] items-center justify-center gap-4 px-2 text-[11px] text-stone-500 lg:flex">
            <span>{isEn ? 'Right-click to draw arrows/highlights' : 'Chuột phải để vẽ mũi tên/đánh dấu ô'}</span>
            <span className="h-3 w-px bg-white/[0.08]" />
            <span>{isEn ? '← → move • ↑ ↓ start/end' : '← → từng nước • ↑ ↓ đầu/cuối'}</span>
          </div>
        </section>

        <aside className="mx-auto flex min-h-[520px] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl bg-[#171a20]/88 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.8)] ring-1 ring-white/[0.08] backdrop-blur-sm lg:mx-0 lg:h-[calc(100vh-140px)] lg:max-h-[860px] lg:min-h-[640px] lg:max-w-none">
          <div
            className={[
              'flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3',
              status.tone === 'over'
                ? 'bg-[#81b64c]/10'
                : status.tone === 'check'
                  ? 'bg-red-500/10'
                  : 'bg-transparent',
            ].join(' ')}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-stone-500">
                {isEn ? 'Status' : 'Trạng thái'}
              </div>
              <div
                className={[
                  'mt-0.5 truncate text-sm font-semibold',
                  status.tone === 'over'
                    ? 'text-[#b9e07f]'
                    : status.tone === 'check'
                      ? 'text-red-300'
                      : 'text-stone-100',
                ].join(' ')}
              >
                {botThinking
                  ? `🤖 ${activeBotPreset.name} ${isEn ? 'is thinking...' : 'đang suy nghĩ...'}`
                  : status.text}
              </div>
            </div>
            {moves.length > 0 && (
              <div className="shrink-0 rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-[11px] text-stone-400 ring-1 ring-white/[0.06]">
                {viewIndex}/{moves.length}
              </div>
            )}
          </div>

          {/* Active Bot Match Banner */}
          {botActive && (
            <div className="flex items-center justify-between gap-2 border-b border-emerald-500/20 bg-emerald-500/10 px-3.5 py-1.5 text-xs">
              <span className="font-semibold text-emerald-300">
                🤖 {isEn ? 'Playing vs' : 'Đang đấu với'} {activeBotPreset.name} (
                {activeBotPreset.eloLabel})
              </span>
              <button
                type="button"
                onClick={stopBotMatch}
                className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-stone-200 hover:bg-white/20"
              >
                {isEn ? 'Stop Bot' : 'Dừng Bot'}
              </button>
            </div>
          )}

          {/* Variation Branch Banner (Non-destructive exploration) */}
          {variation && (
            <div className="border-b border-purple-500/25 bg-purple-500/12 px-3.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-purple-300">
                  🌿{' '}
                  {isEn
                    ? `Variation (from ply ${variation.branchPly})`
                    : `Nhánh biến thử (từ nước ${variation.branchPly})`}
                </span>
                <button
                  type="button"
                  onClick={exitVariation}
                  className="rounded-md bg-purple-500/25 px-2.5 py-1 text-[11px] font-bold text-purple-100 transition hover:bg-purple-500/40"
                >
                  {isEn ? '↩ Main Line' : '↩ Về ván chính'}
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[11px]">
                {variation.moves.map((vm, idx) => {
                  const step = idx + 1
                  const active = variation.cursor === step
                  return (
                    <button
                      key={`${vm.san}-${idx}`}
                      type="button"
                      onClick={() =>
                        setVariation({ ...variation, cursor: step })
                      }
                      className={[
                        'rounded px-1.5 py-0.5 transition',
                        active
                          ? 'bg-purple-500 text-white font-bold'
                          : 'bg-black/25 text-purple-200 hover:bg-purple-500/30',
                      ].join(' ')}
                    >
                      {vm.san}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-4 gap-1 border-b border-white/[0.06] bg-black/10 p-1.5">
            {([
              { id: 'game', label: isEn ? 'Game' : 'Ván đấu', icon: <GameTabIcon className="h-4 w-4" />, dot: false },
              { id: 'bot', label: isEn ? 'Bots' : 'Đấu Bot', icon: <BotTabIcon className="h-4 w-4" />, dot: botActive },
              { id: 'review', label: isEn ? 'Review' : 'Đánh giá', icon: <ReviewTabIcon className="h-4 w-4" />, dot: !!reviewResult },
              { id: 'engine', label: 'Engine', icon: <EngineTabIcon className="h-4 w-4" />, dot: engineEnabled },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSidebarTab(tab.id)}
                className={[
                  'relative flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] font-semibold transition sm:text-xs',
                  sidebarTab === tab.id
                    ? 'bg-white/[0.08] text-white shadow-sm ring-1 ring-white/[0.08]'
                    : 'text-stone-400 hover:bg-white/[0.04] hover:text-stone-200',
                ].join(' ')}
              >
                {tab.icon}
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.label}</span>
                {tab.dot && (
                  <span className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${tab.id === 'review' ? 'bg-[#81b64c]' : 'bg-emerald-400'}`} />
                )}
              </button>
            ))}
          </div>

          {/* TAB: ĐẤU BOT (Play vs Maia / Stockfish Bot + Chess Clock) */}
          {sidebarTab === 'bot' && (
            <BotTabPanel
              lang={lang}
              playerSide={playerSide}
              botPresetId={botPresetId}
              activeBotPreset={activeBotPreset}
              botActive={botActive}
              clockPresetId={clockPresetId}
              maiaStatus={maiaStatus}
              maiaProgress={maiaProgress}
              onSelectSide={setPlayerSide}
              onSelectPreset={setBotPresetId}
              onSelectClockPreset={(id) => {
                setClockPresetId(id)
                const preset = CLOCK_PRESETS.find((p) => p.id === id)
                if (preset && preset.initialSec > 0) {
                  setWhiteClock(preset.initialSec)
                  setBlackClock(preset.initialSec)
                  setFlaggedSide(null)
                } else {
                  setWhiteClock(null)
                  setBlackClock(null)
                  setFlaggedSide(null)
                }
              }}
              onTriggerMaiaDownload={triggerMaiaDownload}
              onStartBotMatch={startBotMatch}
              onStopBotMatch={stopBotMatch}
            />
          )}

          {/* TAB 1: VÁN ĐẤU (Clean Move List + Opening Badge + Live Move Feedback + Quick Review CTA) */}
          {sidebarTab === 'game' && (
            <div className="flex min-h-0 flex-1 flex-col">
              {(detectedOpening || pgnResult || gameMeta) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/[0.06] bg-[#151922] px-4 py-2 text-xs">
                  {detectedOpening && (
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded bg-[#81b64c]/18 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#a3d160]">
                        {detectedOpening.eco}
                      </span>
                      <span className="truncate font-medium text-stone-300">{detectedOpening.name}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-stone-500">
                    {pgnResult && <span className="font-mono text-stone-300">{pgnResult}</span>}
                    {moves.length > 0 && <span>{Math.ceil(moves.length / 2)} {isEn ? 'moves' : 'nước'}</span>}
                  </div>
                </div>
              )}
              {/* Live instant feedback strip for the move just played */}
              {liveMoveCtx && liveMoveVerdict && (
                <div
                  className="border-b border-white/[0.07] px-4 py-2.5"
                  style={{
                    backgroundColor:
                      CLASSIFICATION_META[liveMoveVerdict.classification].bg,
                  }}
                >
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black"
                      style={{
                        backgroundColor:
                          CLASSIFICATION_META[liveMoveVerdict.classification]
                            .color,
                        color:
                          CLASSIFICATION_META[liveMoveVerdict.classification]
                            .badgeText,
                      }}
                    >
                      {
                        CLASSIFICATION_META[liveMoveVerdict.classification]
                          .symbol
                      }
                    </span>
                    <span className="font-mono font-bold text-white">
                      {liveMoveCtx.san}
                    </span>
                    <span
                      className="font-bold"
                      style={{
                        color:
                          CLASSIFICATION_META[liveMoveVerdict.classification]
                            .color,
                      }}
                    >
                      {
                        CLASSIFICATION_META[liveMoveVerdict.classification]
                          .label
                      }
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-stone-200">
                    {liveMoveVerdict.commentary}
                  </p>
                </div>
              )}

              {/* Compact 1-line Quick Engine Bar */}
              {engineEnabled && !isGameOver && (
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#151922] px-4 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#2e2c28] px-2 py-0.5 font-mono text-xs font-bold text-[#a3d160]">
                      {formatEvaluationScore(activeEvalForBar)}
                    </span>
                    <span className="text-stone-400">
                      {ENGINE_MODES.find((m) => m.id === engineMode)?.label}
                    </span>
                  </div>
                  {activeEvalForBar.bestMove && (
                    <button
                      type="button"
                      onClick={() =>
                        playUciMoveIfValid(activeEvalForBar.bestMove)
                      }
                      className="rounded-md bg-[#2e2c28] px-2.5 py-1 font-mono text-xs font-semibold text-stone-100 transition hover:bg-[#3d3a36]"
                    >
                      Gợi ý:{' '}
                      {uciLineToSan(fen, [activeEvalForBar.bestMove], 1)}
                    </button>
                  )}
                </div>
              )}

              {isReviewingEarlier && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
                  <span>
                    {isEn ? `Viewing move ${viewIndex}/${moves.length}` : `Đang xem lại nước ${viewIndex}/${moves.length}`}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePlayFromHere}
                      className="rounded-md bg-white/[0.08] px-2 py-1 font-semibold text-stone-100 hover:bg-white/[0.14]"
                    >
                      {isEn ? 'Play from here' : 'Chơi từ đây'}
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToPly(moves.length)}
                      className="font-semibold text-amber-300 underline hover:text-amber-200"
                    >
                      {isEn ? 'Latest' : 'Mới nhất'}
                    </button>
                  </div>
                </div>
              )}

              {/* Spacious 2-column Move List */}
              <div
                ref={moveListContainerRef}
                className="min-h-52 flex-1 overflow-y-auto px-3 py-2.5"
              >
                {moveRows.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.04] text-2xl">
                      ♟
                    </div>
                    <div>
                      <p className="text-sm font-bold text-stone-200">
                        {isEn
                          ? 'Ready for a new game'
                          : 'Sẵn sàng bắt đầu ván mới'}
                      </p>
                      <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-stone-400">
                        {isEn
                          ? 'Drag or click a White piece to play, or load an existing game to review.'
                          : 'Kéo thả hoặc nhấp chọn quân Trắng để đi, hoặc tải ván đấu có sẵn để phân tích.'}
                      </p>
                    </div>
                    <div className="mt-1 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setImportModalTab('online')}
                        className="rounded-lg bg-[#81b64c] px-3.5 py-2 text-xs font-bold text-[#161512] transition hover:bg-[#95c75d]"
                      >
                        🔍{' '}
                        {isEn
                          ? 'Search Lichess / Chess.com'
                          : 'Tìm ván Lichess / Chess.com'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportModalTab('pgn')}
                        className="rounded-lg bg-[#34312d] px-3.5 py-2 text-xs font-semibold text-stone-200 transition hover:bg-[#423f3a]"
                      >
                        {isEn ? 'Paste PGN / FEN' : 'Dán PGN / FEN'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="font-mono text-sm">
                    {moveRows.map((row, idx) => {
                      const whiteReview = row.white
                        ? reviewMoveMap.get(row.white.ply)
                        : undefined
                      const blackReview = row.black
                        ? reviewMoveMap.get(row.black.ply)
                        : undefined

                      return (
                        <div
                          key={`${row.moveNumber}-${idx}`}
                          className={[
                            'move-list-item grid grid-cols-[42px_1fr_1fr] items-center rounded-lg px-2 py-0.5',
                            idx % 2 === 1 ? 'bg-white/[0.025]' : '',
                          ].join(' ')}
                        >
                          <span className="text-xs text-stone-500">
                            {row.moveNumber}.
                          </span>

                          {row.white ? (
                            <button
                              ref={
                                viewIndex === row.white.ply
                                  ? activeMoveRef
                                  : null
                              }
                              type="button"
                              onClick={() => jumpToPly(row.white!.ply)}
                              className={[
                                'flex items-center justify-between gap-1 rounded-md px-2.5 py-1.5 text-left font-medium transition',
                                viewIndex === row.white.ply
                                  ? 'bg-[#81b64c]/18 text-[#d8f0a8] ring-1 ring-[#81b64c]/20'
                                  : 'text-stone-100 hover:bg-white/10',
                              ].join(' ')}
                            >
                              <span>{row.white.san}</span>
                            {row.white.clock && (
                              <span className="ml-1.5 text-[10px] text-stone-400">
                                {row.white.clock}
                              </span>
                            )}
                              {whiteReview &&
                                whiteReview.classification !== 'good' && (
                                  <span
                                    title={
                                      CLASSIFICATION_META[
                                        whiteReview.classification
                                      ].label
                                    }
                                    style={{
                                      color:
                                        CLASSIFICATION_META[
                                          whiteReview.classification
                                        ].color,
                                    }}
                                    className="text-xs font-black"
                                  >
                                    {
                                      CLASSIFICATION_META[
                                        whiteReview.classification
                                      ].symbol
                                    }
                                  </span>
                                )}
                            </button>
                          ) : (
                            <span className="px-2.5 py-1.5 text-stone-600">
                              ...
                            </span>
                          )}

                          {row.black ? (
                            <button
                              ref={
                                viewIndex === row.black.ply
                                  ? activeMoveRef
                                  : null
                              }
                              type="button"
                              onClick={() => jumpToPly(row.black!.ply)}
                              className={[
                                'flex items-center justify-between gap-1 rounded-md px-2.5 py-1.5 text-left font-medium transition',
                                viewIndex === row.black.ply
                                  ? 'bg-[#81b64c]/18 text-[#d8f0a8] ring-1 ring-[#81b64c]/20'
                                  : 'text-stone-300 hover:bg-white/10',
                              ].join(' ')}
                            >
                              <span>{row.black.san}</span>
                            {row.black.clock && (
                              <span className="ml-1.5 text-[10px] text-stone-400">
                                {row.black.clock}
                              </span>
                            )}
                              {blackReview &&
                                blackReview.classification !== 'good' && (
                                  <span
                                    title={
                                      CLASSIFICATION_META[
                                        blackReview.classification
                                      ].label
                                    }
                                    style={{
                                      color:
                                        CLASSIFICATION_META[
                                          blackReview.classification
                                        ].color,
                                    }}
                                    className="text-xs font-black"
                                  >
                                    {
                                      CLASSIFICATION_META[
                                        blackReview.classification
                                      ].symbol
                                    }
                                  </span>
                                )}
                            </button>
                          ) : (
                            <span />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="border-t border-white/[0.06] bg-black/10">
                <button
                  type="button"
                  onClick={() => setExplorerOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-white/[0.03]"
                >
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">{isEn ? 'Opening Explorer' : 'Khám phá khai cuộc'}</div>
                    <div className="text-[10px] text-stone-500">{isEn ? 'Lichess Masters book moves' : 'Nước đi từ Lichess Masters'}</div>
                  </div>
                  <span className="text-stone-400">{explorerOpen ? '▾' : '▸'}</span>
                </button>
                {explorerOpen && (
                  <div className="px-4 pb-3">
                    {explorerLoading && <div className="text-xs text-stone-500">{isEn ? 'Loading...' : 'Đang tải...'}</div>}
                    {explorerError && <div className="text-xs text-red-400">{explorerError}</div>}
                    {!explorerLoading && !explorerError && explorerData && explorerData.fen === fen && (
                      <div className="space-y-1.5">
                        {explorerData.opening?.name && (
                          <div className="text-[11px] text-stone-400">{explorerData.opening.eco ? `${explorerData.opening.eco} · ` : ''}{explorerData.opening.name}</div>
                        )}
                        {explorerData.moves.length === 0 ? (
                          <div className="text-xs text-stone-500">{isEn ? 'No book moves in this position.' : 'Không có nước sách cho thế cờ này.'}</div>
                        ) : (
                          explorerData.moves.map((m) => {
                            const total = m.white + m.draws + m.black || 1
                            const wPct = (m.white / total) * 100
                            const dPct = (m.draws / total) * 100
                            const bPct = (m.black / total) * 100
                            return (
                              <button
                                key={m.uci + m.san}
                                type="button"
                                onClick={() => playUciMoveIfValid(m.uci)}
                                className="flex w-full items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5 text-left hover:bg-white/[0.06]"
                              >
                                <span className="w-12 shrink-0 font-mono text-xs font-semibold text-stone-100">{m.san}</span>
                                <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-black/20">
                                  <div className="bg-stone-200/80" style={{ width: `${wPct}%` }} />
                                  <div className="bg-stone-500/70" style={{ width: `${dPct}%` }} />
                                  <div className="bg-slate-600/80" style={{ width: `${bPct}%` }} />
                                </div>
                                <span className="w-14 shrink-0 text-right text-[10px] text-stone-500">{total >= 1000 ? `${(total/1000).toFixed(1)}k` : total}</span>
                              </button>
                            )
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {moveTimes.length > 0 && (
                <div className="border-t border-white/[0.06] bg-black/10 px-4 py-2.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">{isEn ? 'Move times' : 'Thời gian nghĩ'}</span>
                    <span className="text-[10px] text-stone-500">{isEn ? 'per move' : 'mỗi nước'}</span>
                  </div>
                  <div className="flex h-16 items-end gap-[2px] overflow-hidden">
                    {moveTimes.slice(-40).map((t) => {
                      const max = Math.max(1, ...moveTimes.map((x) => x.seconds))
                      const h = Math.max(2, (t.seconds / max) * 100)
                      return (
                        <div
                          key={t.ply}
                          title={`${t.ply}. ${t.seconds.toFixed(1)}s`}
                          className={`flex-1 rounded-sm ${t.color === 'w' ? 'bg-stone-200/70' : 'bg-[#81b64c]/70'}`}
                          style={{ height: `${h}%` }}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Quick Game Review banner when game has moves but not yet reviewed */}
              {moves.length >= 2 && !reviewResult && !reviewProgress && (
                <div className="border-t border-white/[0.06] bg-[#151922] px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => void startGameReview()}
                    className="w-full rounded-lg bg-[#81b64c]/18 py-2 text-xs font-bold text-[#b4e07c] ring-1 ring-[#81b64c]/35 transition hover:bg-[#81b64c]/28"
                  >
                    📊{' '}
                    {isEn
                      ? 'Run Full Game Review'
                      : 'Chấm điểm toàn ván (Game Review)'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ĐÁNH GIÁ (Chess.com-style Game Review) */}
          {sidebarTab === 'review' &&
            (reviewProgress ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
                <div className="text-4xl">🎓</div>
                <div className="text-sm font-bold text-white">
                  {isEn
                    ? 'Stockfish 19 is reviewing your game...'
                    : 'Stockfish 19 đang chấm điểm ván đấu...'}
                </div>
                <p className="text-xs text-stone-400">
                  {isEn ? 'Analyzing ply' : 'Đang phân tích nước'}{' '}
                  {reviewProgress.completed} / {reviewProgress.total}
                </p>
                <div className="h-2.5 w-full max-w-[260px] overflow-hidden rounded-full bg-[#34312d]">
                  <div
                    className="h-full bg-[#81b64c] transition-[width] duration-200"
                    style={{
                      width: `${Math.round((reviewProgress.completed / Math.max(1, reviewProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={cancelReview}
                  className="mt-1 rounded-lg bg-[#34312d] px-4 py-2 text-xs font-semibold text-stone-200 hover:bg-[#423f3a]"
                >
                  {isEn ? 'Cancel Review' : 'Hủy phân tích'}
                </button>
              </div>
            ) : reviewResult ? (
              <GameReviewPanel
                lang={lang}
                review={reviewResult}
                selectedEngine={reviewEngine}
                timeControl={timeControl}
                whiteName={players.white.name}
                blackName={players.black.name}
                whiteTitle={players.white.title}
                blackTitle={players.black.title}
                whiteRating={players.white.rating}
                blackRating={players.black.rating}
                sourcePlatform={sourcePlatform}
                gameOutcome={
                  pgnResult ??
                  (() => {
                    const finalGame = buildGameAtPly(
                      startFen,
                      moves,
                      moves.length,
                    )
                    if (finalGame.isCheckmate()) {
                      return finalGame.turn() === 'w' ? '0-1' : '1-0'
                    }
                    if (finalGame.isDraw()) return '1/2-1/2'
                    return null
                  })()
                }
                currentPly={viewIndex}
                totalPlies={moves.length}
                showBestMoveHint={showBestMoveHint}
                onToggleBestMoveHint={() =>
                  setShowBestMoveHint((prev) => !prev)
                }
                onSelectPly={jumpToPly}
                onPlayBestMove={(uci, atPly) => playUciMoveIfValid(uci, atPly)}
                onChangeReviewEngine={(nextEngine) =>
                  setReviewEngine(nextEngine)
                }
                onChangeTimeControl={(tc) => setTimeControl(tc)}
                onReRunReview={(nextEngine) =>
                  void startGameReview(
                    startFen,
                    moves,
                    nextEngine ?? reviewEngine,
                  )
                }
              />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3.5 px-6 py-8 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#81b64c]/15 text-3xl ring-1 ring-[#81b64c]/30">
                  🎓
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {isEn
                      ? 'Multi-Engine Game Review'
                      : 'Đánh giá ván đấu (Đa Engine)'}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-400">
                    {isEn ? (
                      <>
                        Calculate Accuracy %, estimate{' '}
                        <strong className="text-amber-300">FIDE</strong> /{' '}
                        <strong className="text-[#a3d160]">Chess.com</strong> /{' '}
                        <strong className="text-sky-300">Lichess</strong>{' '}
                        ratings, show on-board move badges, and get Coach
                        commentary.
                      </>
                    ) : (
                      <>
                        Chấm điểm Accuracy %, ước lượng Elo{' '}
                        <strong className="text-amber-300">FIDE</strong> /{' '}
                        <strong className="text-[#a3d160]">Chess.com</strong> /{' '}
                        <strong className="text-sky-300">Lichess</strong>, gắn
                        huy hiệu trực tiếp trên bàn cờ và HLV nhận xét từng nước
                        đi.
                      </>
                    )}
                  </p>
                </div>

                {/* Review Engine Selector before starting */}
                <div className="w-full max-w-[300px] rounded-xl bg-[#151922] p-2.5 text-left ring-1 ring-white/[0.06]">
                  <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-stone-400 uppercase">
                    {isEn ? 'Select Review Engine' : 'Chọn Engine chấm điểm'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {REVIEW_ENGINES.map((eng) => (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => setReviewEngine(eng.id)}
                        title={eng.desc}
                        className={[
                          'rounded-lg px-2 py-1.5 text-left text-[11px] font-semibold transition',
                          reviewEngine === eng.id
                            ? 'bg-[#34312d] text-[#b4e07c] ring-1 ring-[#81b64c]/60'
                            : 'bg-[#262421] text-stone-300 hover:bg-[#2f2d29]',
                        ].join(' ')}
                      >
                        {eng.shortLabel}
                      </button>
                    ))}
                  </div>

                  {/* Quick Lite vs Full NNUE toggle right inside Review setup */}
                  {reviewEngine !== 'maia-1500' && (
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
                      <span className="text-[10px] font-semibold text-stone-400">
                        {isEn ? 'NNUE Model:' : 'Bản NNUE:'}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setSfFlavor('lite')}
                          className={[
                            'rounded px-2 py-0.5 text-[10px] font-bold transition',
                            sfFlavor === 'lite'
                              ? 'bg-[#81b64c] text-[#161512]'
                              : 'bg-[#262421] text-stone-400 hover:text-stone-200',
                          ].join(' ')}
                        >
                          Lite (1.7MB)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (sfFullStatus === 'ready') {
                              setSfFlavor('full')
                            } else {
                              void triggerFullStockfishDownload()
                            }
                          }}
                          disabled={sfFullStatus === 'downloading'}
                          className={[
                            'rounded px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-60',
                            sfFlavor === 'full'
                              ? 'bg-amber-400 text-[#161512]'
                              : 'bg-[#262421] text-amber-300 hover:bg-[#2f2d29]',
                          ].join(' ')}
                        >
                          {sfFullStatus === 'ready'
                            ? 'Full NNUE ★'
                            : sfFullStatus === 'downloading'
                              ? `${sfFullProgress}%`
                              : 'Full (94.5MB)'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {moves.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => void startGameReview()}
                    className="rounded-lg bg-[#81b64c] px-5 py-2.5 text-xs font-bold text-[#161512] shadow-md transition hover:bg-[#95c75d]"
                  >
                    📊{' '}
                    {isEn
                      ? `Start Game Review (${moves.length} plies)`
                      : `Bắt đầu Game Review (${moves.length} nước)`}
                  </button>
                ) : (
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setImportModalTab('online')}
                      className="rounded-lg bg-[#81b64c] px-3.5 py-2 text-xs font-bold text-[#161512] transition hover:bg-[#95c75d]"
                    >
                      🔍{' '}
                      {isEn
                        ? 'Load Lichess / Chess.com'
                        : 'Tải ván Lichess / Chess.com'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportModalTab('pgn')}
                      className="rounded-lg bg-[#34312d] px-3.5 py-2 text-xs font-semibold text-stone-200 transition hover:bg-[#423f3a]"
                    >
                      {isEn ? 'Paste PGN' : 'Dán PGN'}
                    </button>
                  </div>
                )}

                {reviewError && (
                  <p className="text-xs text-red-400">{reviewError}</p>
                )}
              </div>
            ))}

          {/* TAB 3: ĐA ENGINE (Dedicated Spacious Analysis Lab) */}
          {sidebarTab === 'engine' && (
            <EngineTabPanel
              lang={lang}
              fen={fen}
              isGameOver={isGameOver}
              engineEnabled={engineEnabled}
              engineMode={engineMode}
              engineDepth={engineDepth}
              sfFlavor={sfFlavor}
              sfFullStatus={sfFullStatus}
              sfFullProgress={sfFullProgress}
              sfFullError={sfFullError}
              showBestMoveArrow={showBestMoveArrow}
              needsStockfish={needsStockfish}
              sfEvaluation={sfEvaluation}
              activeCloudResult={activeCloudResult}
              isCloudLoading={isCloudLoading}
              cloudError={cloudError}
              maiaElo={maiaElo}
              maiaStatus={maiaStatus}
              maiaProgress={maiaProgress}
              maiaError={maiaError}
              activeMaiaResult={activeMaiaResult}
              onToggleEngine={() => setEngineEnabled((prev) => !prev)}
              onToggleArrow={() => setShowBestMoveArrow((prev) => !prev)}
              onSelectEngineMode={setEngineMode}
              onSelectEngineDepth={setEngineDepth}
              onSelectSfFlavor={setSfFlavor}
              onTriggerFullStockfishDownload={() =>
                void triggerFullStockfishDownload()
              }
              onSelectMaiaElo={setMaiaElo}
              onTriggerMaiaDownload={triggerMaiaDownload}
              onPlayUciMove={(uci) => playUciMoveIfValid(uci)}
            />
          )}

          <div className="grid grid-cols-5 gap-1 border-t border-white/[0.06] bg-black/10 p-2">
            {[
              { label: isEn ? 'Start' : 'Đầu', icon: <FirstMoveIcon className="h-4 w-4" />, onClick: () => { setIsAutoPlaying(false); stepStart() }, disabled: !variation && viewIndex === 0 },
              { label: isEn ? 'Prev' : 'Trước', icon: <PrevMoveIcon className="h-4 w-4" />, onClick: () => { setIsAutoPlaying(false); stepPrev() }, disabled: !variation && viewIndex === 0 },
              { label: isAutoPlaying ? (isEn ? 'Pause' : 'Dừng') : (isEn ? 'Play' : 'Phát'), icon: isAutoPlaying ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />, onClick: () => { if (isAutoPlaying) { setIsAutoPlaying(false) } else { setVariation(null); if (viewIndex >= moves.length) setViewIndex(0); setIsAutoPlaying(true) } }, disabled: moves.length === 0, primary: isAutoPlaying },
              { label: isEn ? 'Next' : 'Sau', icon: <NextMoveIcon className="h-4 w-4" />, onClick: () => { setIsAutoPlaying(false); stepNext() }, disabled: variation ? variation.cursor >= variation.moves.length : viewIndex >= moves.length },
              { label: isEn ? 'End' : 'Cuối', icon: <LastMoveIcon className="h-4 w-4" />, onClick: () => { setIsAutoPlaying(false); stepEnd() }, disabled: variation ? variation.cursor >= variation.moves.length : viewIndex >= moves.length },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={btn.onClick}
                disabled={btn.disabled}
                title={btn.label}
                className={[
                  'flex items-center justify-center rounded-xl py-2.5 transition disabled:opacity-30',
                  btn.primary
                    ? 'bg-[#81b64c] text-[#12110f] hover:bg-[#93c85a]'
                    : 'text-stone-300 hover:bg-white/[0.06] hover:text-white',
                ].join(' ')}
              >
                {btn.icon}
              </button>
            ))}
          </div>

          <div className="border-t border-white/[0.06] bg-black/10 p-3">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setOrientation((prev) => (prev === 'w' ? 'b' : 'w'))}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] px-3 py-2 text-xs font-medium text-stone-200 ring-1 ring-white/[0.06] transition hover:bg-white/[0.08]"
              >
                <FlipIcon className="h-4 w-4" />
                <span>{isEn ? 'Flip' : 'Xoay'}</span>
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={!variation && viewIndex === 0}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] px-3 py-2 text-xs font-medium text-stone-200 ring-1 ring-white/[0.06] transition hover:bg-white/[0.08] disabled:opacity-30"
              >
                <UndoIcon className="h-4 w-4" />
                <span>{isEn ? 'Undo' : 'Hoàn tác'}</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#81b64c] px-3 py-2 text-xs font-bold text-[#12110f] transition hover:bg-[#93c85a]"
              >
                <ResetIcon className="h-4 w-4" />
                <span>{isEn ? 'New' : 'Ván mới'}</span>
              </button>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={saveCurrentGameToHistory}
                disabled={moves.length === 0}
                className="inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium text-stone-400 transition hover:bg-white/[0.05] hover:text-stone-200 disabled:opacity-30"
              >
                <span>💾</span>
                <span>{historySavedFlash ? (isEn ? 'Saved' : 'Đã lưu') : (isEn ? 'Save' : 'Lưu')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy('fen')}
                title={fen}
                className="inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium text-stone-400 transition hover:bg-white/[0.05] hover:text-stone-200"
              >
                <CopyIcon className="h-3.5 w-3.5" />
                <span>{copiedType === 'fen' ? (isEn ? 'Copied' : 'Đã chép') : 'FEN'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy('pgn')}
                disabled={moves.length === 0}
                className="inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium text-stone-400 transition hover:bg-white/[0.05] hover:text-stone-200 disabled:opacity-30"
              >
                <CopyIcon className="h-3.5 w-3.5" />
                <span>{copiedType === 'pgn' ? (isEn ? 'Copied' : 'Đã chép') : 'PGN'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPgn}
                disabled={moves.length === 0}
                className="inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium text-stone-400 transition hover:bg-white/[0.05] hover:text-stone-200 disabled:opacity-30"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                <span>{isEn ? 'Export' : 'Tải'}</span>
              </button>
            </div>
          </div>
        </aside>
      </main>

      {/* Legal & Open-Source Attribution Footer (GPL-3.0 compliance) */}
      <footer className="border-t border-white/[0.06] bg-[#141821] px-4 py-3 text-center text-[11px] text-stone-500">
        {isEn ? (
          <>
            JustChess • Licensed under{' '}
            <span className="font-medium text-stone-400">GPL-3.0-or-later</span>{' '}
            • Engines: Stockfish 19 (GPL-3.0), Maia-3 ONNX (GPL-3.0), chess.js
            (BSD-2-Clause) • Independent open-source project, not affiliated
            with Lichess or Chess.com.
          </>
        ) : (
          <>
            JustChess • Giấy phép{' '}
            <span className="font-medium text-stone-400">GPL-3.0-or-later</span>{' '}
            • Engine: Stockfish 19 (GPL-3.0), Maia-3 ONNX (GPL-3.0), chess.js
            (BSD-2-Clause) • Dự án độc lập, không liên kết chính thức với
            Lichess hay Chess.com.
          </>
        )}
      </footer>

      {/* Lazy-loaded Puzzle Training Modal */}
      {puzzleModalOpen && (
        <Suspense fallback={null}>
          <PuzzleModal
            lang={lang}
            theme={theme}
            onClose={() => setPuzzleModalOpen(false)}
          />
        </Suspense>
      )}

      {showShortcuts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowShortcuts(false)}>
          <div className="w-full max-w-lg rounded-2xl bg-[#151922] p-5 ring-1 ring-white/[0.08] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-white">{isEn ? 'Keyboard shortcuts' : 'Phím tắt'}</h2>
              <button type="button" onClick={() => setShowShortcuts(false)} className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-stone-300 hover:bg-white/[0.1]">{isEn ? 'Close' : 'Đóng'}</button>
            </div>
            <div className="space-y-2 text-sm">
              {[
                ['← / →', isEn ? 'Previous / next move' : 'Nước trước / sau'],
                ['↑ / Home', isEn ? 'Start of game' : 'Về đầu ván'],
                ['↓ / End', isEn ? 'End of game' : 'Về cuối ván'],
                ['Right click', isEn ? 'Draw arrows / highlight squares' : 'Vẽ mũi tên / đánh dấu ô'],
                ['Shift/Alt/Ctrl + Right click', isEn ? 'Arrow/highlight colors' : 'Đổi màu mũi tên/đánh dấu'],
              ].map(([k, d]) => (
                <div key={k} className="flex items-center justify-between gap-4 rounded-lg bg-white/[0.03] px-3 py-2">
                  <span className="font-mono text-xs text-stone-200">{k}</span>
                  <span className="text-stone-400 text-xs">{d}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowHistory(false)}>
          <div className="w-full max-w-2xl rounded-2xl bg-[#151922] p-5 ring-1 ring-white/[0.08] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-white">{isEn ? 'Game history' : 'Lịch sử ván đấu'}</h2>
              <button type="button" onClick={() => setShowHistory(false)} className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-stone-300 hover:bg-white/[0.1]">{isEn ? 'Close' : 'Đóng'}</button>
            </div>
            {gameHistory.length === 0 ? (
              <div className="rounded-xl bg-white/[0.03] p-6 text-center text-sm text-stone-400">
                {isEn ? 'No saved games yet. Use "Save" to store a game.' : 'Chưa có ván đã lưu. Bấm "Lưu" để lưu ván.'}
              </div>
            ) : (
              <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
                {gameHistory.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-white/[0.05]">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-stone-100">{item.name}</div>
                      <div className="text-[11px] text-stone-500">
                        {new Date(item.savedAt).toLocaleString()} • {item.moves.length} {isEn ? 'plies' : 'nước'}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button type="button" onClick={() => loadHistoryItem(item)} className="rounded-lg bg-[#81b64c]/15 px-2.5 py-1.5 text-xs font-semibold text-[#b4e07c] hover:bg-[#81b64c]/25">{isEn ? 'Load' : 'Mở'}</button>
                      <button type="button" onClick={() => deleteHistoryItem(item.id)} className="rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-xs text-stone-400 hover:bg-red-500/15 hover:text-red-300">{isEn ? 'Delete' : 'Xóa'}</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lazy-loaded Import Online / PGN / FEN Modal */}
      {importModalTab !== null && (
        <Suspense fallback={null}>
          <ImportModal
            lang={lang}
            initialTab={importModalTab}
            currentFen={fen}
            onImportFen={handleImportFen}
            onImportPgn={handleImportPgn}
            onImportOnlineGame={handleImportOnlineGame}
            onClose={() => setImportModalTab(null)}
          />
        </Suspense>
      )}
    </div>
  )
}

export default App

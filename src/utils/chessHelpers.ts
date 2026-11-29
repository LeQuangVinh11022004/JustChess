import {
  Chess,
  DEFAULT_POSITION,
  type Move,
  type PieceSymbol,
  type Square,
} from 'chess.js'
import { chessSounds } from './chessSounds'
import type { Language } from './i18n'

export type EngineMode = 'stockfish' | 'maia' | 'cloud' | 'compare'
export type MaiaEloLevel = 1100 | 1300 | 1500 | 1700 | 1900
export type SidebarTab = 'game' | 'bot' | 'review' | 'engine'

export const MAIA_ELO_LEVELS: MaiaEloLevel[] = [1100, 1300, 1500, 1700, 1900]

export interface StoredMove {
  from: Square
  to: Square
  san: string
  promotion?: PieceSymbol
  clock?: string
}

export interface VariationBranch {
  branchPly: number
  moves: StoredMove[]
  cursor: number
}

export interface PlayerInfo {
  name: string
  title?: string
  rating?: number
  fideRating?: number
}

export interface PlayersState {
  white: PlayerInfo
  black: PlayerInfo
}

export const DEFAULT_PLAYERS: PlayersState = {
  white: { name: 'Quân Trắng' },
  black: { name: 'Quân Đen' },
}

export interface ClockPreset {
  id: string
  label: string
  initialSec: number
  incrementSec: number
}

export const CLOCK_PRESETS: ClockPreset[] = [
  { id: 'none', label: '∞', initialSec: 0, incrementSec: 0 },
  { id: '1+0', label: '1+0', initialSec: 60, incrementSec: 0 },
  { id: '3+2', label: '3+2', initialSec: 180, incrementSec: 2 },
  { id: '5+0', label: '5+0', initialSec: 300, incrementSec: 0 },
  { id: '10+0', label: '10+0', initialSec: 600, incrementSec: 0 },
]

export function formatClockTime(seconds: number): string {
  const clamped = Math.max(0, seconds)
  if (clamped < 10) {
    return `0:0${clamped.toFixed(1)}`
  }
  const mins = Math.floor(clamped / 60)
  const secs = Math.floor(clamped % 60)
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`
}

export const ENGINE_MODES: Array<{
  id: EngineMode
  label: string
  descVi: string
  descEn: string
}> = [
  {
    id: 'stockfish',
    label: 'Stockfish 19',
    descVi: 'NNUE WASM • Lite & Full 3600+',
    descEn: 'NNUE WASM • Lite & Full 3600+',
  },
  {
    id: 'maia',
    label: 'Maia Chess',
    descVi: 'Mô phỏng người thật 1100–1900',
    descEn: 'Human-like AI 1100–1900',
  },
  {
    id: 'cloud',
    label: 'Lichess Cloud',
    descVi: 'Stockfish Cloud depth 30–60+',
    descEn: 'Stockfish Cloud depth 30–60+',
  },
  {
    id: 'compare',
    label: 'SF19 vs Maia',
    descVi: 'So sánh Máy tối ưu vs Người thật',
    descEn: 'Compare Best Engine vs Human',
  },
]

export function buildGameAtPly(
  startFen: string,
  moves: StoredMove[],
  ply: number,
): Chess {
  const instance = new Chess()
  if (startFen !== DEFAULT_POSITION) {
    instance.load(startFen)
  }
  const limit = Math.min(ply, moves.length)
  for (let i = 0; i < limit; i++) {
    const m = moves[i]
    instance.move({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
    })
  }
  return instance
}

export function getGameStatus(
  game: Chess,
  lang: Language = 'vi',
  flaggedSide: 'w' | 'b' | null = null,
): { text: string; tone: 'normal' | 'check' | 'over' } {
  const isEn = lang === 'en'
  if (flaggedSide) {
    const winner =
      flaggedSide === 'w'
        ? isEn
          ? 'Black'
          : 'Đen'
        : isEn
          ? 'White'
          : 'Trắng'
    return {
      text: isEn
        ? `Time out • ${winner} wins`
        : `Hết giờ • Quân ${winner} thắng`,
      tone: 'over',
    }
  }
  if (game.isCheckmate()) {
    const winner =
      game.turn() === 'w'
        ? isEn
          ? 'Black'
          : 'Đen'
        : isEn
          ? 'White'
          : 'Trắng'
    return {
      text: isEn
        ? `Checkmate • ${winner} wins`
        : `Chiếu hết • Quân ${winner} thắng`,
      tone: 'over',
    }
  }
  if (game.isStalemate()) {
    return {
      text: isEn ? 'Draw • Stalemate' : 'Hòa cờ • Stalemate',
      tone: 'over',
    }
  }
  if (game.isThreefoldRepetition()) {
    return {
      text: isEn ? 'Draw • Threefold Repetition' : 'Hòa cờ • Lặp nước 3 lần',
      tone: 'over',
    }
  }
  if (game.isInsufficientMaterial()) {
    return {
      text: isEn
        ? 'Draw • Insufficient Material'
        : 'Hòa cờ • Không đủ lực lượng',
      tone: 'over',
    }
  }
  if (game.isDraw()) return { text: isEn ? 'Draw' : 'Hòa cờ', tone: 'over' }

  const turnLabel =
    game.turn() === 'w'
      ? isEn
        ? 'White'
        : 'Trắng'
      : isEn
        ? 'Black'
        : 'Đen'
  if (game.inCheck()) {
    return {
      text: isEn
        ? `${turnLabel} to move • Check!`
        : `Lượt ${turnLabel} • Đang bị chiếu!`,
      tone: 'check',
    }
  }
  return {
    text: isEn ? `${turnLabel} to move` : `Lượt của quân ${turnLabel}`,
    tone: 'normal',
  }
}

export function findCheckedKingSquare(game: Chess): Square | null {
  if (!game.inCheck()) return null
  const turn = game.turn()
  for (const row of game.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === turn) {
        return cell.square
      }
    }
  }
  return null
}

export function getInitialMoveInfo(startFen: string): {
  startNumber: number
  startsWithBlack: boolean
} {
  const parts = startFen.split(' ')
  const startsWithBlack = parts[1] === 'b'
  const parsedNumber = Number.parseInt(parts[5] ?? '1', 10)
  return {
    startNumber: Number.isNaN(parsedNumber) ? 1 : parsedNumber,
    startsWithBlack,
  }
}

export function parseUciMove(
  uci: string | null,
): { from: Square; to: Square; promotion?: PieceSymbol } | null {
  if (!uci || uci.length < 4) return null
  const from = uci.slice(0, 2) as Square
  const to = uci.slice(2, 4) as Square
  const promo = uci[4] as PieceSymbol | undefined
  return { from, to, promotion: promo }
}

export function uciLineToSan(fen: string, pv: string[], maxMoves = 4): string {
  const temp = new Chess()
  try {
    temp.load(fen)
  } catch {
    return pv.slice(0, maxMoves).join(' ')
  }

  const sans: string[] = []
  for (const uci of pv.slice(0, maxMoves)) {
    const parsed = parseUciMove(uci)
    if (!parsed) break
    try {
      const m = temp.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
      })
      sans.push(m.san)
    } catch {
      break
    }
  }
  return sans.join(' ')
}

export function playSoundForMove(executed: Move, nextGame: Chess): void {
  if (nextGame.isGameOver()) {
    chessSounds.play('gameOver')
    return
  }
  if (nextGame.inCheck()) {
    chessSounds.play('check')
    return
  }
  if (executed.promotion) {
    chessSounds.play('promote')
    return
  }
  if (executed.san === 'O-O' || executed.san === 'O-O-O') {
    chessSounds.play('castle')
    return
  }
  if (executed.captured) {
    chessSounds.play('capture')
    return
  }
  chessSounds.play('move')
}

import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BoardTheme } from '../utils/boardThemes'
import { ChessBoard } from './ChessBoard'
import { findCheckedKingSquare } from '../utils/chessHelpers'
import { parseUciMove } from '../utils/chessHelpers'
import { PUZZLES, type Puzzle } from '../utils/puzzles'

interface PuzzleModalProps {
  lang: 'vi' | 'en'
  theme: BoardTheme
  onClose: () => void
}

export const PuzzleModal = memo(function PuzzleModal({
  lang,
  theme,
  onClose,
}: PuzzleModalProps) {
  const isEn = lang === 'en'
  const [puzzles, setPuzzles] = useState<Puzzle[]>(() => [...PUZZLES])
  const [index, setIndex] = useState(0)
  const [game, setGame] = useState<Chess>(() => new Chess(PUZZLES[0].fen))
  const [orientation, setOrientation] = useState<'w' | 'b'>(
    PUZZLES[0].fen.split(' ')[1] === 'b' ? 'b' : 'w',
  )
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null)
  const [pendingPromotion, setPendingPromotion] =
    useState<{ from: Square; to: Square; color: 'w' | 'b' } | null>(null)
  const [cursor, setCursor] = useState(0)
  const [status, setStatus] = useState<'playing' | 'solved' | 'wrong'>('playing')
  const [message, setMessage] = useState<string>('')
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(
    null,
  )
  const autoTimerRef = useRef<number | null>(null)

  const puzzle = puzzles[index]

  const loadPuzzle = useCallback(
    (i: number) => {
      const p = puzzles[i]
      const g = new Chess(p.fen)
      setGame(g)
      setOrientation(p.fen.split(' ')[1] === 'b' ? 'b' : 'w')
      setSelectedSquare(null)
      setPendingPromotion(null)
      setCursor(0)
      setStatus('playing')
      setMessage('')
      setLastMove(null)
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current)
        autoTimerRef.current = null
      }
    },
    [puzzles],
  )

  useEffect(() => {
    loadPuzzle(index)
  }, [index, loadPuzzle])

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return new Set<Square>()
    const moves = game.moves({ square: selectedSquare, verbose: true })
    return new Set<Square>(moves.map((m) => m.to))
  }, [selectedSquare, game])

  const checkedKingSquare = useMemo(() => findCheckedKingSquare(game), [game])

  const commitMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      const candidate = game
        .moves({ square: from, verbose: true })
        .find((m) => m.to === to && (!m.promotion || m.promotion === promotion))
      if (!candidate) {
        setSelectedSquare(null)
        return
      }

      const expected = puzzle.solution[cursor]
      const move = game.move({ from, to, promotion })
      if (!move) {
        setSelectedSquare(null)
        return
      }

      const played = `${move.from}${move.to}${move.promotion ?? ''}`
      if (played !== expected) {
        game.undo()
        setStatus('wrong')
        setMessage(isEn ? 'Try again' : 'Sai rồi, thử lại')
        setSelectedSquare(null)
        setPendingPromotion(null)
        setGame(new Chess(game.fen()))
        return
      }

      setLastMove({ from: move.from, to: move.to })
      const nextCursor = cursor + 1
      setCursor(nextCursor)
      setSelectedSquare(null)
      setPendingPromotion(null)

      if (nextCursor >= puzzle.solution.length) {
        setStatus('solved')
        setMessage(isEn ? 'Puzzle solved! 🎉' : 'Giải đúng! 🎉')
        setGame(new Chess(game.fen()))
        return
      }

      // Auto-play the opponent's reply from the solution (if provided)
      if (nextCursor % 2 === 1) {
        autoTimerRef.current = window.setTimeout(() => {
          const reply = puzzle.solution[nextCursor]
          const parsed = parseUciMove(reply)
          if (!parsed) return
          const replyMove = game.move({
            from: parsed.from,
            to: parsed.to,
            promotion: parsed.promotion,
          })
          if (replyMove) {
            setLastMove({ from: replyMove.from, to: replyMove.to })
            const after = nextCursor + 1
            setCursor(after)
            if (after >= puzzle.solution.length) {
              setStatus('solved')
              setMessage(isEn ? 'Puzzle solved! 🎉' : 'Giải đúng! 🎉')
            }
          }
          setGame(new Chess(game.fen()))
        }, 450)
      }
      setGame(new Chess(game.fen()))
    },
    [game, puzzle, cursor, isEn],
  )

  const handleSquareSelect = useCallback(
    (square: Square) => {
      if (status === 'solved') return
      if (pendingPromotion) return
      if (selectedSquare && legalTargets.has(square)) {
        // promotion check
        const cand = game
          .moves({ square: selectedSquare, verbose: true })
          .find((m) => m.to === square)
        if (cand?.promotion) {
          setPendingPromotion({
            from: selectedSquare,
            to: square,
            color: game.turn(),
          })
          return
        }
        commitMove(selectedSquare, square)
        return
      }
      const piece = game.get(square)
      if (piece && piece.color === game.turn()) {
        setSelectedSquare(selectedSquare === square ? null : square)
      } else {
        setSelectedSquare(null)
      }
    },
    [status, pendingPromotion, selectedSquare, legalTargets, game, commitMove],
  )

  const handleMoveAttempt = useCallback(
    (from: Square, to: Square) => {
      if (status === 'solved') return
      const cand = game.moves({ square: from, verbose: true }).find((m) => m.to === to)
      if (cand?.promotion) {
        setPendingPromotion({ from, to, color: game.turn() })
        return
      }
      commitMove(from, to)
    },
    [status, game, commitMove],
  )

  const handleSelectPromotion = useCallback(
    (piece: PieceSymbol) => {
      if (!pendingPromotion) return
      commitMove(pendingPromotion.from, pendingPromotion.to, piece)
    },
    [pendingPromotion, commitMove],
  )

  const handleNext = () => {
    setIndex((prev) => (prev + 1) % puzzles.length)
  }
  const handlePrev = () => {
    setIndex((prev) => (prev - 1 + puzzles.length) % puzzles.length)
  }

  // Daily puzzle from Lichess
  const [dailyLoading, setDailyLoading] = useState(false)
  const loadDaily = async () => {
    setDailyLoading(true)
    try {
      const res = await fetch('https://lichess.org/api/puzzle/daily')
      if (!res.ok) throw new Error('fetch failed')
      const data = await res.json()
      const fen = data.puzzle?.fen
      const plays: string[] = data.puzzle?.solution ?? []
      const g = new Chess(fen)
      const newPuzzle: Puzzle = {
        id: data.puzzle?.id ?? 'daily',
        fen: g.fen(),
        solution: plays,
        title: isEn ? 'Lichess Daily Puzzle' : 'Bài tập hàng ngày Lichess',
        rating: data.puzzle?.rating,
        theme: (data.puzzle?.themes ?? []).slice(0, 2).join(', '),
      }
      setPuzzles((prev) => [newPuzzle, ...prev])
      setIndex(0)
    } catch {
      setMessage(isEn ? 'Could not load daily puzzle' : 'Không tải được bài tập')
    } finally {
      setDailyLoading(false)
    }
  }

  const board = game.board()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-[720px] rounded-2xl bg-[#262421] p-4 shadow-2xl ring-1 ring-white/10">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEn ? 'Puzzle Training' : 'Luyện giải bài tập'}
            </h2>
            <p className="text-xs text-stone-400">
              {puzzle.title}
              {puzzle.rating ? ` • ${puzzle.rating}` : ''}
              {puzzle.theme ? ` • ${puzzle.theme}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#32302c] px-3 py-1.5 text-xs font-semibold text-stone-200 hover:bg-[#403d38]"
          >
            {isEn ? 'Close' : 'Đóng'}
          </button>
        </div>

        {message && (
          <div
            className={[
              'mb-3 rounded-lg px-3 py-2 text-sm font-semibold',
              status === 'solved'
                ? 'bg-emerald-500/20 text-emerald-300'
                : status === 'wrong'
                  ? 'bg-red-500/20 text-red-300'
                  : 'bg-[#1f1d1a] text-stone-200',
            ].join(' ')}
          >
            {message}
          </div>
        )}

        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <div className="w-full max-w-[420px]">
            <ChessBoard
              board={board as any}
              fenKey={game.fen()}
              turn={game.turn()}
              orientation={orientation}
              theme={theme}
              selectedSquare={selectedSquare}
              legalTargets={legalTargets}
              lastMove={lastMove}
              checkedKingSquare={checkedKingSquare}
              pendingPromotion={pendingPromotion as any}
              onSquareSelect={handleSquareSelect}
              onMoveAttempt={handleMoveAttempt}
              onSelectPromotion={handleSelectPromotion}
              onCancelPromotion={() => setPendingPromotion(null)}
            />
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-48">
            <button
              type="button"
              onClick={handlePrev}
              className="rounded-lg bg-[#32302c] px-3 py-2 text-xs font-semibold text-stone-100 hover:bg-[#403d38]"
            >
              {isEn ? 'Previous' : 'Trước'}
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="rounded-lg bg-[#32302c] px-3 py-2 text-xs font-semibold text-stone-100 hover:bg-[#403d38]"
            >
              {isEn ? 'Next' : 'Sau'}
            </button>
            <button
              type="button"
              onClick={() => loadPuzzle(index)}
              className="rounded-lg bg-[#32302c] px-3 py-2 text-xs font-semibold text-stone-100 hover:bg-[#403d38]"
            >
              {isEn ? 'Reset' : 'Làm lại'}
            </button>
            <button
              type="button"
              onClick={() => void loadDaily()}
              disabled={dailyLoading}
              className="rounded-lg bg-[#81b64c] px-3 py-2 text-xs font-bold text-[#161512] hover:bg-[#95c75d] disabled:opacity-60"
            >
              {dailyLoading
                ? isEn
                  ? 'Loading...'
                  : 'Đang tải...'
                : isEn
                  ? 'Daily (Lichess)'
                  : 'Hàng ngày (Lichess)'}
            </button>
            <button
              type="button"
              onClick={() =>
                setOrientation((prev) => (prev === 'w' ? 'b' : 'w'))
              }
              className="rounded-lg bg-[#32302c] px-3 py-2 text-xs font-semibold text-stone-100 hover:bg-[#403d38]"
            >
              {isEn ? 'Flip' : 'Xoay'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
})

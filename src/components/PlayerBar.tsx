import type { PieceSymbol } from 'chess.js'
import { memo } from 'react'
import { formatClockTime } from '../utils/chessHelpers'
import type { Language } from '../utils/i18n'
import { ChessPiece } from './ChessPiece'

interface PlayerBarProps {
  lang?: Language
  name: string
  title?: string
  rating?: number
  fideRating?: number
  color: 'w' | 'b'
  isTurn: boolean
  isInCheck: boolean
  capturedPieces: PieceSymbol[]
  materialAdvantage: number
  clockSeconds?: number | null
}

export const PlayerBar = memo(function PlayerBar({
  lang = 'vi',
  name,
  title,
  rating,
  fideRating,
  color,
  isTurn,
  isInCheck,
  capturedPieces,
  materialAdvantage,
  clockSeconds = null,
}: PlayerBarProps) {
  const isEn = lang === 'en'
  const capturedColor: 'w' | 'b' = color === 'w' ? 'b' : 'w'
  const isLowTime = clockSeconds !== null && clockSeconds <= 15

  return (
    <div
      className={[
        'flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 transition-all sm:px-4',
        isTurn
          ? 'bg-white/[0.06] ring-1 ring-[#81b64c]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
          : 'bg-white/[0.03] ring-1 ring-white/[0.06]',
      ].join(' ')}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={[
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 sm:h-10 sm:w-10',
            color === 'w'
              ? 'bg-stone-100 ring-stone-200/50'
              : 'bg-[#2f2d29] ring-white/[0.08]',
          ].join(' ')}
        >
          <ChessPiece type="k" color={color} className="h-6 w-6 sm:h-7 sm:w-7" />
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {title && (
              <span className="rounded-md bg-[#b33a2b] px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white uppercase">
                {title}
              </span>
            )}
            <span className="truncate text-sm font-semibold text-stone-100">
              {name}
            </span>
            {rating && (
              <span className="font-mono text-xs text-stone-400">({rating})</span>
            )}
            {fideRating && (
              <span
                title={isEn ? 'Official FIDE rating' : 'Hệ số FIDE chính thức'}
                className="rounded-md bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/20"
              >
                FIDE {fideRating}
              </span>
            )}
            {isInCheck && (
              <span className="rounded-md bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold text-red-300 ring-1 ring-red-500/25">
                {isEn ? 'Check' : 'Chiếu'}
              </span>
            )}
          </div>

          <div className="mt-1 flex min-h-4 items-center gap-0.5">
            {capturedPieces.length > 0 ? (
              <>
                {capturedPieces.map((piece, idx) => (
                  <ChessPiece
                    key={`${piece}-${idx}`}
                    type={piece}
                    color={capturedColor}
                    className="-mr-1 h-3.5 w-3.5 opacity-90 sm:h-4 sm:w-4"
                  />
                ))}
                {materialAdvantage > 0 && (
                  <span className="ml-2 text-[11px] font-semibold text-stone-400">
                    +{materialAdvantage}
                  </span>
                )}
              </>
            ) : (
              <span className="text-[11px] text-stone-500">
                {color === 'w'
                  ? isEn ? 'Playing White' : 'Cầm quân Trắng'
                  : isEn ? 'Playing Black' : 'Cầm quân Đen'}
              </span>
            )}
          </div>
        </div>
      </div>

      {clockSeconds !== null ? (
        <div
          className={[
            'flex shrink-0 items-center justify-center rounded-xl px-3 py-2 font-mono text-sm font-bold tabular-nums sm:min-w-[84px] sm:text-base',
            isLowTime && isTurn
              ? 'animate-pulse bg-red-500/20 text-red-200 ring-1 ring-red-500/30'
              : isTurn
                ? 'bg-[#81b64c] text-[#12110f]'
                : 'bg-black/20 text-stone-400 ring-1 ring-white/[0.06]',
          ].join(' ')}
        >
          {formatClockTime(clockSeconds)}
        </div>
      ) : (
        <div
          className={[
            'flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium',
            isTurn
              ? 'bg-[#81b64c]/12 text-[#b4e07c] ring-1 ring-[#81b64c]/20'
              : 'text-stone-500',
          ].join(' ')}
        >
          <span
            className={[
              'h-1.5 w-1.5 rounded-full',
              isTurn ? 'bg-[#81b64c]' : 'bg-stone-600',
            ].join(' ')}
          />
          {isTurn ? (isEn ? 'Turn' : 'Đến lượt') : (isEn ? 'Waiting' : 'Đang chờ')}
        </div>
      )}
    </div>
  )
})

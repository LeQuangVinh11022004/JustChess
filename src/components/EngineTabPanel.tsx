import { memo } from 'react'
import type { LichessCloudEvalResult } from '../engine/lichessCloudEval'
import type { MaiaInferenceResult } from '../engine/maiaWorker'
import type { StockfishFlavor } from '../engine/stockfishFullCache'
import {
  formatEvaluationScore,
  type EngineEvaluation,
} from '../engine/stockfishService'
import {
  ENGINE_MODES,
  MAIA_ELO_LEVELS,
  uciLineToSan,
  type EngineMode,
  type MaiaEloLevel,
} from '../utils/chessHelpers'
import type { Language } from '../utils/i18n'

interface EngineTabPanelProps {
  lang: Language
  fen: string
  isGameOver: boolean
  engineEnabled: boolean
  engineMode: EngineMode
  engineDepth: 12 | 15 | 18 | 20
  sfFlavor: StockfishFlavor
  sfFullStatus: 'idle' | 'downloading' | 'ready' | 'error'
  sfFullProgress: number
  sfFullError: string | null
  showBestMoveArrow: boolean
  needsStockfish: boolean
  sfEvaluation: EngineEvaluation
  activeCloudResult: LichessCloudEvalResult | null
  isCloudLoading: boolean
  cloudError: string | null
  maiaElo: MaiaEloLevel
  maiaStatus: 'idle' | 'downloading' | 'loading' | 'ready' | 'error'
  maiaProgress: number
  maiaError: string | null
  activeMaiaResult: MaiaInferenceResult | null
  onToggleEngine: () => void
  onToggleArrow: () => void
  onSelectEngineMode: (mode: EngineMode) => void
  onSelectEngineDepth: (depth: 12 | 15 | 18 | 20) => void
  onSelectSfFlavor: (flavor: StockfishFlavor) => void
  onTriggerFullStockfishDownload: () => void
  onSelectMaiaElo: (elo: MaiaEloLevel) => void
  onTriggerMaiaDownload: () => void
  onPlayUciMove: (uci: string | null) => void
}

export const EngineTabPanel = memo(function EngineTabPanel({
  lang,
  fen,
  isGameOver,
  engineEnabled,
  engineMode,
  engineDepth,
  sfFlavor,
  sfFullStatus,
  sfFullProgress,
  sfFullError,
  showBestMoveArrow,
  needsStockfish,
  sfEvaluation,
  activeCloudResult,
  isCloudLoading,
  cloudError,
  maiaElo,
  maiaStatus,
  maiaProgress,
  maiaError,
  activeMaiaResult,
  onToggleEngine,
  onToggleArrow,
  onSelectEngineMode,
  onSelectEngineDepth,
  onSelectSfFlavor,
  onTriggerFullStockfishDownload,
  onSelectMaiaElo,
  onTriggerMaiaDownload,
  onPlayUciMove,
}: EngineTabPanelProps) {
  const isEn = lang === 'en'

  return (
    <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto p-4">
      <div className="flex items-center justify-between gap-2 rounded-xl bg-[#1f1d1a] px-3.5 py-2.5 ring-1 ring-white/[0.06]">
        <div className="flex items-center gap-2">
          <span
            className={[
              'h-2.5 w-2.5 rounded-full',
              !engineEnabled
                ? 'bg-stone-600'
                : sfEvaluation.error && needsStockfish
                  ? 'bg-red-500'
                  : sfEvaluation.isSearching && needsStockfish
                    ? 'animate-pulse bg-amber-400'
                    : 'bg-[#81b64c]',
            ].join(' ')}
          />
          <span className="text-xs font-bold text-stone-100">
            {isEn ? 'Engine Status' : 'Trạng thái Engine'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {engineEnabled && (
            <button
              type="button"
              onClick={onToggleArrow}
              className={[
                'rounded-md px-2.5 py-1 text-xs font-semibold transition',
                showBestMoveArrow
                  ? 'bg-[#81b64c]/20 text-[#b4e07c]'
                  : 'bg-[#302e2b] text-stone-400 hover:text-stone-200',
              ].join(' ')}
            >
              {isEn ? '↗ Arrows' : '↗ Mũi tên'}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleEngine}
            className={[
              'rounded-md px-3 py-1 text-xs font-bold transition',
              engineEnabled
                ? 'bg-[#81b64c] text-[#161512]'
                : 'bg-[#302e2b] text-stone-300 hover:bg-[#3d3a36]',
            ].join(' ')}
          >
            {engineEnabled
              ? isEn
                ? 'On'
                : 'Đang bật'
              : isEn
                ? 'Off'
                : 'Đang tắt'}
          </button>
        </div>
      </div>

      {engineEnabled && (
        <>
          {/* Engine Mode Cards */}
          <div className="grid grid-cols-2 gap-2">
            {ENGINE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectEngineMode(m.id)}
                className={[
                  'flex flex-col items-start rounded-xl px-3 py-2 text-left transition',
                  engineMode === m.id
                    ? 'bg-[#34312d] text-white shadow-sm ring-1 ring-[#81b64c]/60'
                    : 'bg-[#1f1d1a] text-stone-300 ring-1 ring-white/[0.05] hover:bg-[#2c2a26]',
                ].join(' ')}
              >
                <span className="text-xs font-bold">{m.label}</span>
                <span className="mt-0.5 text-[10px] text-stone-400">
                  {isEn ? m.descEn : m.descVi}
                </span>
              </button>
            ))}
          </div>

          {/* Engine Output Area */}
          <div className="flex flex-col gap-2 rounded-xl bg-[#1f1d1a] p-3 ring-1 ring-white/[0.06]">
            {sfEvaluation.error && needsStockfish ? (
              <span className="text-xs text-red-400">{sfEvaluation.error}</span>
            ) : isGameOver ? (
              <span className="text-xs text-stone-400">
                {isEn ? 'Game has ended.' : 'Ván đấu đã kết thúc.'}
              </span>
            ) : (
              <>
                {/* Stockfish 19 MultiPV lines */}
                {engineMode === 'stockfish' && (
                  <div className="flex flex-col gap-2">
                    {/* NNUE Flavor Switcher */}
                    <div className="rounded-lg bg-[#262421] p-2.5 ring-1 ring-white/[0.06]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-stone-300">
                          {isEn ? 'Stockfish 19 NNUE:' : 'Phiên bản NNUE:'}
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectSfFlavor('lite')}
                            className={[
                              'rounded px-2 py-0.5 text-[11px] font-bold transition',
                              sfFlavor === 'lite'
                                ? 'bg-[#81b64c] text-[#161512]'
                                : 'bg-[#1a1917] text-stone-400 hover:text-stone-200',
                            ].join(' ')}
                          >
                            Lite (1.7MB)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (sfFullStatus === 'ready') {
                                onSelectSfFlavor('full')
                              } else {
                                onTriggerFullStockfishDownload()
                              }
                            }}
                            disabled={sfFullStatus === 'downloading'}
                            className={[
                              'rounded px-2 py-0.5 text-[11px] font-bold transition disabled:opacity-60',
                              sfFlavor === 'full'
                                ? 'bg-amber-400 text-[#161512]'
                                : 'bg-[#1a1917] text-amber-300 hover:bg-[#2f2d29]',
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

                      {sfFullStatus === 'idle' && (
                        <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-stone-400">
                          <span>
                            {isEn
                              ? 'Download Full Big NNUE (~3600+ Elo, cached once).'
                              : 'Tải Full Big NNUE (~3600+ Elo, lưu cache 1 lần).'}
                          </span>
                          <button
                            type="button"
                            onClick={onTriggerFullStockfishDownload}
                            className="shrink-0 rounded bg-amber-500/20 px-2 py-1 font-bold text-amber-300 transition hover:bg-amber-500/30"
                          >
                            {isEn ? '⬇ Download' : '⬇ Tải ngay'}
                          </button>
                        </div>
                      )}

                      {sfFullStatus === 'downloading' && (
                        <div className="mt-2 flex flex-col gap-1">
                          <div className="flex justify-between text-[10px] text-stone-300">
                            <span>
                              {isEn
                                ? 'Downloading Stockfish 19 Full NNUE (94.5 MB)...'
                                : 'Đang tải Stockfish 19 Full NNUE (94.5 MB)...'}
                            </span>
                            <span className="font-mono font-bold text-amber-300">
                              {sfFullProgress}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[#1a1917]">
                            <div
                              className="h-full bg-amber-400 transition-[width] duration-150"
                              style={{ width: `${sfFullProgress}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {sfFullStatus === 'error' && (
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-red-300">
                          <span className="truncate">
                            {sfFullError ?? 'Download failed'}
                          </span>
                          <button
                            type="button"
                            onClick={onTriggerFullStockfishDownload}
                            className="shrink-0 rounded bg-red-500/20 px-2 py-0.5 font-semibold text-red-200 hover:bg-red-500/30"
                          >
                            {isEn ? 'Retry' : 'Thử lại'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mb-0.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-400">
                        {isEn
                          ? 'Search Depth (Hash 64MB):'
                          : 'Độ sâu tính toán (Hash 64MB):'}
                      </span>
                      <div className="flex gap-1">
                        {([12, 15, 18, 20] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => onSelectEngineDepth(d)}
                            className={[
                              'rounded px-2 py-0.5 font-mono text-[11px] font-bold transition',
                              engineDepth === d
                                ? 'bg-[#81b64c] text-[#161512]'
                                : 'bg-[#2a2824] text-stone-400 hover:text-stone-200',
                            ].join(' ')}
                          >
                            d{d}
                          </button>
                        ))}
                      </div>
                    </div>

                    {sfEvaluation.lines.length === 0 ? (
                      <span className="text-xs text-stone-400">
                        {sfEvaluation.isReady
                          ? isEn
                            ? 'Stockfish 19 is calculating...'
                            : 'Stockfish 19 đang tính toán...'
                          : isEn
                            ? 'Loading Stockfish WASM...'
                            : 'Đang tải Stockfish WASM...'}
                      </span>
                    ) : (
                      sfEvaluation.lines.map((line) => (
                        <button
                          key={line.multipv}
                          type="button"
                          onClick={() => onPlayUciMove(line.pv[0] ?? null)}
                          title={
                            isEn
                              ? 'Click to play the first move of this line'
                              : 'Nhấp để đi nước đầu tiên của nhánh này'
                          }
                          className="flex items-center gap-2.5 rounded-lg bg-[#2a2824] px-2.5 py-2 text-left transition hover:bg-[#36332e]"
                        >
                          <span className="w-12 shrink-0 rounded bg-[#1a1917] py-1 text-center font-mono text-xs font-bold text-[#a3d160]">
                            {formatEvaluationScore(line)}
                          </span>
                          <span className="truncate font-mono text-xs text-stone-200">
                            {uciLineToSan(fen, line.pv, 5)}
                          </span>
                          <span className="ml-auto shrink-0 font-mono text-[10px] text-stone-500">
                            d{line.depth}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Lichess Cloud Eval */}
                {engineMode === 'cloud' && (
                  <div className="flex flex-col gap-1.5">
                    {isCloudLoading ? (
                      <span className="text-xs text-stone-400">
                        {isEn
                          ? 'Querying Lichess Cloud Eval...'
                          : 'Đang tra cứu Lichess Cloud Eval...'}
                      </span>
                    ) : cloudError ? (
                      <span className="text-xs text-red-400">{cloudError}</span>
                    ) : !activeCloudResult ? (
                      <div className="text-xs leading-relaxed text-stone-400">
                        {isEn
                          ? 'Position not found in Lichess Cloud cache. Switch to '
                          : 'Thế cờ này chưa có trong bộ nhớ Cloud của Lichess. Chuyển sang '}
                        <button
                          type="button"
                          onClick={() => onSelectEngineMode('stockfish')}
                          className="font-semibold text-[#a3d160] underline"
                        >
                          Stockfish 19
                        </button>{' '}
                        {isEn
                          ? 'for local analysis.'
                          : 'để phân tích cục bộ.'}
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-[11px] text-stone-400">
                          <span>
                            Lichess Cloud • Depth{' '}
                            <strong className="text-cyan-400">
                              {activeCloudResult.depth}
                            </strong>
                          </span>
                          <span className="font-mono">
                            {Math.round(activeCloudResult.knodes / 1000)}M nodes
                          </span>
                        </div>
                        {activeCloudResult.lines.map((line, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => onPlayUciMove(line.moves[0] ?? null)}
                            className="flex items-center gap-2.5 rounded-lg bg-[#2a2824] px-2.5 py-2 text-left transition hover:bg-[#36332e]"
                          >
                            <span className="w-12 shrink-0 rounded bg-[#1a1917] py-1 text-center font-mono text-xs font-bold text-cyan-400">
                              {formatEvaluationScore(line)}
                            </span>
                            <span className="truncate font-mono text-xs text-stone-200">
                              {uciLineToSan(fen, line.moves, 5)}
                            </span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {/* Maia Chess (Maia-3 ONNX Human-like AI) */}
                {engineMode === 'maia' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-400">
                        {isEn ? 'Human Elo Level:' : 'Mức Elo người thật:'}
                      </span>
                      <div className="flex gap-1">
                        {MAIA_ELO_LEVELS.map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => onSelectMaiaElo(lvl)}
                            className={[
                              'rounded px-1.5 py-0.5 font-mono text-[11px] font-bold transition',
                              maiaElo === lvl
                                ? 'bg-fuchsia-600 text-white'
                                : 'bg-[#2a2824] text-stone-400 hover:text-stone-200',
                            ].join(' ')}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {maiaStatus === 'idle' && (
                      <div className="rounded-lg bg-[#2a2824] p-3 text-center">
                        <p className="text-xs leading-relaxed text-stone-300">
                          <strong>Maia-3 ONNX</strong> (~43 MB){' '}
                          {isEn
                            ? 'runs locally in your browser and caches automatically.'
                            : 'chạy trực tiếp trên trình duyệt và tự lưu cache để dùng lâu dài.'}
                        </p>
                        <button
                          type="button"
                          onClick={onTriggerMaiaDownload}
                          className="mt-2.5 rounded-lg bg-fuchsia-600 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-fuchsia-500"
                        >
                          {isEn
                            ? '⬇ Download Maia-3 (once)'
                            : '⬇ Tải model Maia-3 (1 lần duy nhất)'}
                        </button>
                      </div>
                    )}

                    {maiaStatus === 'downloading' && (
                      <div className="flex flex-col gap-1.5 rounded-lg bg-[#2a2824] p-3">
                        <div className="flex justify-between text-xs text-stone-200">
                          <span>
                            {isEn
                              ? 'Downloading Maia-3 ONNX...'
                              : 'Đang tải Maia-3 ONNX...'}
                          </span>
                          <span className="font-mono font-bold text-fuchsia-400">
                            {maiaProgress}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#1a1917]">
                          <div
                            className="h-full bg-fuchsia-500 transition-[width] duration-200"
                            style={{ width: `${maiaProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {maiaStatus === 'loading' && (
                      <span className="text-xs text-stone-400">
                        {isEn
                          ? 'Loading Maia-3 into ONNX Runtime Web...'
                          : 'Đang nạp Maia-3 vào ONNX Runtime Web...'}
                      </span>
                    )}

                    {maiaStatus === 'error' && (
                      <div className="rounded-lg bg-red-500/10 p-2.5 text-xs text-red-300">
                        <p>{maiaError ?? 'Could not load Maia-3.'}</p>
                        <button
                          type="button"
                          onClick={onTriggerMaiaDownload}
                          className="mt-1.5 rounded bg-red-500/20 px-2.5 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-500/30"
                        >
                          {isEn ? 'Retry' : 'Thử lại'}
                        </button>
                      </div>
                    )}

                    {maiaStatus === 'ready' &&
                      (activeMaiaResult ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between text-[11px] text-stone-400">
                            <span>
                              {isEn ? 'Predicted moves at ' : 'Dự đoán nước đi mức '}
                              <strong className="text-fuchsia-400">
                                Maia {maiaElo}
                              </strong>
                            </span>
                            <span className="font-mono">
                              {isEn ? 'White' : 'Trắng'}{' '}
                              {Math.round(activeMaiaResult.whiteWinPercent)}%
                            </span>
                          </div>
                          {activeMaiaResult.topMoves.map((m) => (
                            <button
                              key={m.uci}
                              type="button"
                              onClick={() => onPlayUciMove(m.uci)}
                              className="flex items-center gap-2.5 rounded-lg bg-[#2a2824] px-2.5 py-1.5 text-left transition hover:bg-[#36332e]"
                            >
                              <span className="w-12 shrink-0 font-mono text-xs font-bold text-white">
                                {m.san}
                              </span>
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#1a1917]">
                                <div
                                  className="h-full rounded-full bg-fuchsia-500"
                                  style={{
                                    width: `${Math.max(4, Math.round(m.probability * 100))}%`,
                                  }}
                                />
                              </div>
                              <span className="w-10 shrink-0 text-right font-mono text-[11px] font-semibold text-fuchsia-300">
                                {Math.round(m.probability * 100)}%
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-stone-400">
                          Maia {maiaElo}{' '}
                          {isEn ? 'is thinking...' : 'đang suy luận...'}
                        </span>
                      ))}
                  </div>
                )}

                {/* Compare Stockfish 19 vs Maia Chess */}
                {engineMode === 'compare' && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#2a2824] px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="h-3 w-3 rounded-full bg-green-600" />
                        <span className="text-xs font-semibold text-stone-100">
                          Stockfish 19
                        </span>
                        <span className="font-mono text-[11px] text-stone-500">
                          d{sfEvaluation.depth}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#a3d160]">
                          {formatEvaluationScore(sfEvaluation)}
                        </span>
                        {sfEvaluation.bestMove && (
                          <button
                            type="button"
                            onClick={() => onPlayUciMove(sfEvaluation.bestMove)}
                            className="rounded bg-[#34312d] px-2 py-0.5 font-mono text-xs font-semibold text-stone-100 hover:bg-[#423f3a]"
                          >
                            {uciLineToSan(fen, [sfEvaluation.bestMove], 1)}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#2a2824] px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="h-3 w-3 rounded-full bg-fuchsia-600" />
                        <span className="text-xs font-semibold text-stone-100">
                          Maia {maiaElo}
                        </span>
                      </div>
                      {maiaStatus === 'ready' ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-fuchsia-300">
                            {activeMaiaResult
                              ? `${Math.round(activeMaiaResult.whiteWinPercent)}% W`
                              : '...'}
                          </span>
                          {activeMaiaResult?.topMoves[0] && (
                            <button
                              type="button"
                              onClick={() =>
                                onPlayUciMove(activeMaiaResult.bestMove)
                              }
                              className="rounded bg-[#34312d] px-2 py-0.5 font-mono text-xs font-semibold text-stone-100 hover:bg-[#423f3a]"
                            >
                              {activeMaiaResult.topMoves[0].san} (
                              {Math.round(
                                activeMaiaResult.topMoves[0].probability * 100,
                              )}
                              %)
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={onTriggerMaiaDownload}
                          disabled={
                            maiaStatus === 'downloading' ||
                            maiaStatus === 'loading'
                          }
                          className="rounded bg-fuchsia-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                        >
                          {maiaStatus === 'downloading'
                            ? `${maiaProgress}%`
                            : maiaStatus === 'loading'
                              ? '...'
                              : isEn
                                ? 'Download Maia'
                                : 'Tải Maia-3'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
})

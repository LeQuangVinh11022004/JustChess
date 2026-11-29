import { memo } from 'react'
import {
  BOT_PRESETS,
  type BotPreset,
  type BotPresetId,
} from '../engine/botService'
import { CLOCK_PRESETS } from '../utils/chessHelpers'
import type { Language } from '../utils/i18n'

interface BotTabPanelProps {
  lang: Language
  playerSide: 'w' | 'b'
  botPresetId: BotPresetId
  activeBotPreset: BotPreset
  botActive: boolean
  clockPresetId: string
  maiaStatus: 'idle' | 'downloading' | 'loading' | 'ready' | 'error'
  maiaProgress: number
  onSelectSide: (side: 'w' | 'b') => void
  onSelectPreset: (id: BotPresetId) => void
  onSelectClockPreset: (id: string) => void
  onTriggerMaiaDownload: () => void
  onStartBotMatch: (presetId: BotPresetId, side: 'w' | 'b') => void
  onStopBotMatch: () => void
}

export const BotTabPanel = memo(function BotTabPanel({
  lang,
  playerSide,
  botPresetId,
  activeBotPreset,
  botActive,
  clockPresetId,
  maiaStatus,
  maiaProgress,
  onSelectSide,
  onSelectPreset,
  onSelectClockPreset,
  onTriggerMaiaDownload,
  onStartBotMatch,
  onStopBotMatch,
}: BotTabPanelProps) {
  const isEn = lang === 'en'

  return (
    <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto p-4">
      {/* Choose side */}
      <div className="rounded-xl bg-[#1f1d1a] p-3 ring-1 ring-white/[0.06]">
        <div className="mb-2 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
          {isEn ? 'Choose Your Side' : 'Chọn phe của bạn'}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSelectSide('w')}
            className={[
              'rounded-lg py-2 text-xs font-bold transition',
              playerSide === 'w'
                ? 'bg-stone-100 text-[#161512] shadow-sm'
                : 'bg-[#2a2824] text-stone-300 hover:bg-[#34312d]',
            ].join(' ')}
          >
            {isEn ? '♔ Play White' : '♔ Cầm Trắng (Đi trước)'}
          </button>
          <button
            type="button"
            onClick={() => onSelectSide('b')}
            className={[
              'rounded-lg py-2 text-xs font-bold transition',
              playerSide === 'b'
                ? 'bg-[#3d3a36] text-white ring-1 ring-[#81b64c]'
                : 'bg-[#2a2824] text-stone-300 hover:bg-[#34312d]',
            ].join(' ')}
          >
            {isEn ? '♚ Play Black' : '♚ Cầm Đen (Đi sau)'}
          </button>
        </div>
      </div>

      {/* Time Control / Chess Clock Selector */}
      <div className="rounded-xl bg-[#1f1d1a] p-3 ring-1 ring-white/[0.06]">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
            {isEn ? 'Chess Clock' : 'Đồng hồ đếm ngược'}
          </span>
          <span className="text-[10px] text-stone-500">
            {clockPresetId === 'none'
              ? isEn
                ? 'Unlimited'
                : 'Không giới hạn'
              : clockPresetId}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {CLOCK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectClockPreset(preset.id)}
              className={[
                'rounded-lg py-1.5 font-mono text-xs font-bold transition',
                clockPresetId === preset.id
                  ? 'bg-[#81b64c] text-[#161512] shadow-xs'
                  : 'bg-[#2a2824] text-stone-300 hover:bg-[#34312d]',
              ].join(' ')}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Maia Human-like Bots */}
      <div className="rounded-xl bg-[#1f1d1a] p-3 ring-1 ring-white/[0.06]">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-fuchsia-300 uppercase">
            {isEn
              ? 'Maia Chess (Human-like AI)'
              : 'Maia Chess (Đánh như người thật)'}
          </span>
          {maiaStatus !== 'ready' && (
            <span className="text-[10px] text-stone-400">
              {maiaStatus === 'downloading'
                ? `${isEn ? 'Downloading' : 'Đang tải'} ${maiaProgress}%`
                : maiaStatus === 'loading'
                  ? isEn
                    ? 'Loading...'
                    : 'Đang nạp...'
                  : isEn
                    ? '43MB download'
                    : 'Cần tải 43MB'}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {BOT_PRESETS.filter((b) => b.engine === 'maia').map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectPreset(b.id)}
              className={[
                'flex items-center justify-between rounded-lg px-2.5 py-2 text-left transition',
                botPresetId === b.id
                  ? 'bg-fuchsia-600/25 text-white ring-1 ring-fuchsia-500'
                  : 'bg-[#2a2824] text-stone-300 hover:bg-[#34312d]',
              ].join(' ')}
            >
              <span className="text-xs font-bold">{b.name}</span>
              <span className="font-mono text-[10px] text-fuchsia-300">
                {b.eloLabel}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Stockfish 19 Bots */}
      <div className="rounded-xl bg-[#1f1d1a] p-3 ring-1 ring-white/[0.06]">
        <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#a3d160] uppercase">
          {isEn
            ? 'Stockfish 19 (All Elo Levels)'
            : 'Stockfish 19 (Đa cấp độ Elo)'}
        </div>
        <div className="flex flex-col gap-1.5">
          {BOT_PRESETS.filter((b) => b.engine === 'stockfish').map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectPreset(b.id)}
              className={[
                'flex items-center justify-between rounded-lg px-3 py-2 text-left transition',
                botPresetId === b.id
                  ? 'bg-[#81b64c]/22 text-white ring-1 ring-[#81b64c]'
                  : 'bg-[#2a2824] text-stone-300 hover:bg-[#34312d]',
              ].join(' ')}
            >
              <div>
                <div className="text-xs font-bold">{b.name}</div>
                <div className="text-[10px] text-stone-400">{b.desc}</div>
              </div>
              <span className="rounded bg-black/25 px-2 py-0.5 font-mono text-[11px] font-bold text-[#a3d160]">
                {b.eloLabel}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Action CTA */}
      <div className="mt-auto flex flex-col gap-2">
        {activeBotPreset.engine === 'maia' && maiaStatus !== 'ready' ? (
          <button
            type="button"
            onClick={onTriggerMaiaDownload}
            disabled={maiaStatus === 'downloading' || maiaStatus === 'loading'}
            className="w-full rounded-xl bg-fuchsia-600 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-fuchsia-500 disabled:opacity-50"
          >
            {maiaStatus === 'downloading'
              ? `${isEn ? 'Downloading Maia-3' : 'Đang tải model Maia-3'} (${maiaProgress}%)...`
              : maiaStatus === 'loading'
                ? isEn
                  ? 'Loading Maia-3...'
                  : 'Đang nạp Maia-3...'
                : isEn
                  ? '⬇ Download Maia-3 to play Maia Bots'
                  : '⬇ Tải Maia-3 để đấu với Bot Maia'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onStartBotMatch(botPresetId, playerSide)}
            className="w-full rounded-xl bg-[#81b64c] py-2.5 text-xs font-bold text-[#161512] shadow-md transition hover:bg-[#95c75d]"
          >
            ▶ {isEn ? 'Play vs' : 'Bắt đầu đấu với'} {activeBotPreset.name} (
            {activeBotPreset.eloLabel})
          </button>
        )}

        {botActive && (
          <button
            type="button"
            onClick={onStopBotMatch}
            className="w-full rounded-xl bg-[#34312d] py-2 text-xs font-semibold text-stone-200 transition hover:bg-[#423f3a]"
          >
            ⏹ {isEn ? 'Stop Bot Match' : 'Dừng chế độ đấu Bot'}
          </button>
        )}
      </div>
    </div>
  )
})

"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import type { ChordSegment, Flag } from "@/lib/harmony";
import type { Adjustment } from "@/lib/harmony/clean";
import type { HarmonyPart } from "@/lib/types";
import { partColor, partLabel } from "./labels";
import { activeNoteIndex, midiToName } from "./playerMath";
import { solfege } from "./solfege";
import { buildTimeline } from "./timeline";

export type RollView = "compare" | "mine";

interface Props {
  parts: readonly HarmonyPart[];
  view: RollView;
  /** Index of the part shown large in the "mine" view. */
  mine: number;
  position: number;
  playing: boolean;
  silent: ReadonlySet<number>;
  chords: readonly ChordSegment[];
  flags: readonly Flag[];
  adjustments: readonly Adjustment[];
  tonicPc: number;
  mode: "major" | "minor";
  /** Seconds per bar and the time of the first bar line. */
  barSec: number;
  originSec: number;
  selectedNote: number | null;
  onSelectNote: (index: number | null) => void;
  title: string;
}

const PX_PER_SEC = 90;
const MIN_W = 60;
const HEAD_H = 56; // measure numbers + chord names
const PLOT_PAD = 1;
const READ_ROW_H = 92; // lyric / solfege / letter name

function PartRollBase(p: Props) {
  const { parts, view, mine, position, playing, silent, chords, flags, adjustments, tonicPc, mode, selectedNote, onSelectNote } = p;
  const scrollRef = useRef<HTMLDivElement>(null);
  const melody = parts[0];
  const tl = useMemo(() => buildTimeline(melody?.notes ?? [], PX_PER_SEC, MIN_W), [melody]);
  const shown = useMemo(() => (view === "mine" ? [0, mine].filter((v, i, a) => a.indexOf(v) === i) : parts.map((_, i) => i)), [view, mine, parts]);

  let lo = Infinity;
  let hi = -Infinity;
  for (const i of shown) for (const n of parts[i]?.notes ?? []) {
    lo = Math.min(lo, n.midi);
    hi = Math.max(hi, n.midi);
  }
  if (!Number.isFinite(lo)) {
    lo = 60;
    hi = 72;
  }
  lo -= PLOT_PAD;
  hi += PLOT_PAD;
  const span = hi - lo + 1;
  const rowH = view === "mine" ? Math.min(22, Math.max(12, 220 / span)) : Math.min(18, Math.max(8, 240 / span));
  const plotH = span * rowH;
  const plotTop = HEAD_H;
  const readTop = plotTop + plotH + 6;
  const height = readTop + READ_ROW_H;
  const y = (midi: number) => plotTop + (hi - midi) * rowH;
  const adjByIndex = useMemo(() => new Map(adjustments.map((a) => [a.index, a])), [adjustments]);

  const activeIdx = activeNoteIndex(melody?.notes ?? [], position);
  const px = tl.at(position);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !playing) return;
    if (px < el.scrollLeft + 40 || px > el.scrollLeft + el.clientWidth - 80) {
      el.scrollLeft = Math.max(0, px - el.clientWidth / 3);
    }
  }, [px, playing]);

  // Bar lines.
  const bars: Array<{ x: number; n: number }> = [];
  if (p.barSec > 0 && melody?.notes.length) {
    const end = melody.notes[melody.notes.length - 1].startSec + melody.notes[melody.notes.length - 1].durationSec;
    for (let k = 0; p.originSec + k * p.barSec < end; k++) bars.push({ x: tl.at(p.originSec + k * p.barSec), n: k + 1 });
  }

  const axisTicks: number[] = [];
  for (let m = Math.ceil(lo); m <= hi; m++) if ([0, 4, 7].includes(((m % 12) + 12) % 12)) axisTicks.push(m);

  return (
    <div className="flex rounded-lg border border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900">
      <svg width={56} height={height} aria-hidden="true" className="shrink-0 border-r border-zinc-300 dark:border-zinc-700">
        {axisTicks.map((m) => (
          <text key={m} x={52} y={y(m) + rowH / 2 + 5} textAnchor="end" fontSize={16} className="fill-zinc-700 dark:fill-zinc-300">
            {midiToName(m)}
          </text>
        ))}
      </svg>
      <div
        ref={scrollRef}
        className="min-w-0 flex-1 overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label={`${p.title} 피아노롤, 좌우로 스크롤`}
      >
        <svg width={tl.width} height={height} viewBox={`0 0 ${tl.width} ${height}`} role="img" aria-label={`피아노롤: ${shown.map((i) => partLabel(parts[i], i)).join(", ")}`} data-testid="piano-roll" data-view={view}>
          {/* pitch grid */}
          {axisTicks.map((m) => (
            <line key={m} x1={0} x2={tl.width} y1={y(m) + rowH / 2} y2={y(m) + rowH / 2} stroke="currentColor" strokeOpacity={0.12} className="text-zinc-900 dark:text-zinc-50" />
          ))}
          {/* inaccurate-harmony spans */}
          {flags.map((f, k) => {
            const x0 = tl.at(f.startSec);
            const x1 = tl.at(f.endSec);
            return (
              <g key={`f${k}`} data-testid="flag-span">
                <rect x={x0} y={HEAD_H - 4} width={Math.max(8, x1 - x0)} height={height - HEAD_H + 4} style={{ fill: "var(--flag-bg)" }} fillOpacity={0.45} />
                <text x={x0 + 4} y={plotTop + 16} fontSize={16} className="fill-zinc-900 dark:fill-zinc-100">⚠</text>
              </g>
            );
          })}
          {/* bar lines + measure numbers */}
          {bars.map((b) => (
            <g key={`b${b.n}`}>
              <line x1={b.x} x2={b.x} y1={22} y2={height} stroke="currentColor" strokeOpacity={0.25} className="text-zinc-900 dark:text-zinc-50" />
              <text x={b.x + 4} y={16} fontSize={16} className="fill-zinc-700 dark:fill-zinc-300">{b.n}</text>
            </g>
          ))}
          {/* chord names */}
          {chords.map((c, k) => (
            <text key={`c${k}`} x={tl.at(c.startSec) + 4} y={46} fontSize={18} fontWeight={700} className="fill-zinc-900 dark:fill-zinc-50">
              {c.symbol}
            </text>
          ))}
          {/* melody ghost in "mine" view */}
          {view === "mine" && mine !== 0 &&
            melody.notes.map((n, k) => (
              <rect key={`g${k}`} x={tl.noteX[k]} y={y(n.midi)} width={tl.noteW[k] - 3} height={Math.max(4, rowH - 2)} rx={3} fill="none" stroke="var(--part-0)" strokeWidth={2} strokeDasharray="4 3" opacity={0.7} />
            ))}
          {/* notes */}
          {shown.map((i) => (
            <g key={`${parts[i].role}-${i}`} opacity={silent.has(i) ? 0.3 : 1}>
              {parts[i].notes.map((n, k) => {
                const active = k === activeIdx;
                return (
                  <rect
                    key={k}
                    x={tl.noteX[k]}
                    y={y(n.midi)}
                    width={tl.noteW[k] - 3}
                    height={Math.max(4, rowH - 2)}
                    rx={3}
                    style={{ fill: partColor(i) }}
                    stroke="currentColor"
                    strokeWidth={active ? 3 : 0}
                    className="text-zinc-900 dark:text-zinc-50"
                    onClick={() => onSelectNote(selectedNote === k ? null : k)}
                  >
                    <title>{`${partLabel(parts[i], i)}: ${midiToName(n.midi)}${n.lyric ? ` "${n.lyric}"` : ""}`}</title>
                  </rect>
                );
              })}
            </g>
          ))}
          {/* reading row: lyric, solfege, letter name per note of the large part (melody in the compare view) */}
          {(view === "mine" ? parts[mine] : melody)?.notes.map((n, k) => {
            const cx = tl.noteX[k] + (tl.noteW[k] - 3) / 2;
            const active = k === activeIdx;
            const adj = adjByIndex.get(k);
            const selected = selectedNote === k;
            const big = view === "mine";
            const color = partColor(view === "mine" ? mine : 0);
            return (
              <g
                key={`r${k}`}
                role="button"
                tabIndex={0}
                aria-label={`${k + 1}번째 음 ${solfege(n.midi, tonicPc, mode)} ${midiToName(n.midi)}${n.lyric ? ` ${n.lyric}` : ""}${adj ? " (보정된 음)" : ""}`}
                aria-pressed={selected}
                onClick={() => onSelectNote(selected ? null : k)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectNote(selected ? null : k);
                  }
                }}
                className="cursor-pointer outline-none focus-visible:[&>rect]:stroke-blue-600"
                data-testid="note-column"
                data-active={active}
              >
                <rect x={tl.noteX[k]} y={readTop} width={tl.noteW[k] - 3} height={READ_ROW_H} rx={4} fill="none" stroke={selected ? "currentColor" : "none"} strokeWidth={2} className="text-zinc-900 dark:text-zinc-50" />
                {active && <rect x={tl.noteX[k]} y={readTop} width={tl.noteW[k] - 3} height={READ_ROW_H} rx={4} fill={color} fillOpacity={0.18} />}
                <text x={cx} y={readTop + 22} textAnchor="middle" fontSize={18} fontWeight={600} className="fill-zinc-900 dark:fill-zinc-50">
                  {n.lyric ?? "·"}
                </text>
                <text x={cx} y={readTop + 50} textAnchor="middle" fontSize={big ? 24 : 20} fontWeight={800} style={{ fill: color }}>
                  {solfege(n.midi, tonicPc, mode)}
                </text>
                <text x={cx} y={readTop + 76} textAnchor="middle" fontSize={big ? 18 : 16} className="fill-zinc-800 dark:fill-zinc-200">
                  {midiToName(n.midi)}
                </text>
                {adj && (
                  <text x={tl.noteX[k] + tl.noteW[k] - 16} y={readTop + 14} fontSize={16} className="fill-amber-700 dark:fill-amber-400" aria-hidden="true">
                    ✎
                  </text>
                )}
              </g>
            );
          })}
          {/* playhead */}
          <line x1={px} x2={px} y1={0} y2={height} stroke="currentColor" strokeWidth={2} className="text-zinc-900 dark:text-zinc-50" data-testid="playhead" />
        </svg>
      </div>
    </div>
  );
}

export const PartRoll = memo(PartRollBase);

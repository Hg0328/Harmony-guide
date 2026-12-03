"use client";

import { useEffect, useRef } from "react";
import type { HarmonyPart } from "@/lib/types";
import { midiToName, pitchRange } from "./playerMath";

export const PART_COLORS = ["#2563eb", "#dc2626", "#15803d", "#b45309"] as const;

const PX_PER_SEC = 90;
const LANE_H = 96;
const LANE_GAP = 8;
const LYRIC_H = 22;
const LEFT_PAD = 8;

interface Props {
  parts: readonly HarmonyPart[];
  duration: number;
  position: number;
  playing: boolean;
  /** Part index highlighted as "mine" (practice mode), or null. */
  highlight: number | null;
  silent: ReadonlySet<number>;
  title: string;
}

export function PianoRoll({ parts, duration, position, playing, highlight, silent, title }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [lo, hi] = pitchRange(parts);
  const span = Math.max(1, hi - lo + 1);
  const rowH = LANE_H / span;
  const width = Math.max(320, Math.ceil(duration * PX_PER_SEC) + LEFT_PAD * 2);
  const lyricsTop = parts.length * (LANE_H + LANE_GAP);
  const height = lyricsTop + LYRIC_H + 4;
  const x = (sec: number) => LEFT_PAD + sec * PX_PER_SEC;
  const y = (laneIdx: number, midi: number) => laneIdx * (LANE_H + LANE_GAP) + (hi - midi) * rowH;
  const melody = parts[0];

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !playing) return;
    const px = x(position);
    if (px < el.scrollLeft + 40 || px > el.scrollLeft + el.clientWidth - 80) {
      el.scrollLeft = Math.max(0, px - el.clientWidth / 3);
    }
  }, [position, playing]);

  return (
    <div
      ref={scrollRef}
      className="overflow-x-auto rounded-lg border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900"
      tabIndex={0}
      role="region"
      aria-label={`Piano roll for ${title}, scrollable`}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Piano roll: ${parts.map((p) => p.label).join(", ")}. Pitch range ${midiToName(lo)} to ${midiToName(hi)}.`}
        data-testid="piano-roll"
      >
        {parts.map((part, i) => {
          const color = PART_COLORS[i % PART_COLORS.length];
          const top = i * (LANE_H + LANE_GAP);
          return (
            <g key={`${part.role}-${i}`} opacity={silent.has(i) ? 0.3 : 1}>
              <rect
                x={0}
                y={top}
                width={width}
                height={LANE_H}
                fill={color}
                fillOpacity={highlight === i ? 0.14 : 0.06}
                stroke={highlight === i ? color : "none"}
                strokeWidth={2}
              />
              <text x={LEFT_PAD + 2} y={top + 12} fontSize={11} fill={color} fontWeight={600}>
                {part.label}
              </text>
              {part.notes.map((n, k) => (
                <rect
                  key={k}
                  x={x(n.startSec)}
                  y={y(i, n.midi)}
                  width={Math.max(2, n.durationSec * PX_PER_SEC - 1)}
                  height={Math.max(3, rowH - 1)}
                  rx={2}
                  fill={color}
                >
                  <title>{`${midiToName(n.midi)}${n.lyric ? ` "${n.lyric}"` : ""}`}</title>
                </rect>
              ))}
            </g>
          );
        })}
        {melody?.notes.map((n, k) =>
          n.lyric ? (
            <text
              key={`l${k}`}
              x={x(n.startSec)}
              y={lyricsTop + 15}
              fontSize={12}
              className="fill-zinc-800 dark:fill-zinc-200"
            >
              {n.lyric}
            </text>
          ) : null,
        )}
        <line
          x1={x(position)}
          x2={x(position)}
          y1={0}
          y2={height}
          stroke="currentColor"
          strokeWidth={2}
          className="text-zinc-900 dark:text-zinc-50"
          data-testid="playhead"
        />
      </svg>
    </div>
  );
}

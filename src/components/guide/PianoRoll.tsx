"use client";

import { useEffect, useMemo, useRef } from "react";
import type { HarmonyPart } from "@/lib/types";
import { partColor } from "./colors";
import { formatTime, layoutLanes, noteY, SEMITONE_PX } from "./layout";
import { noteAt } from "./mix";
import { midiName } from "../noteName";

const PX_PER_SEC = 90;
const AXIS_PX = 22;

interface PianoRollProps {
  parts: readonly HarmonyPart[];
  duration: number;
  position: number;
  playing: boolean;
  /** Per-part audible gain; silent lanes are drawn faded. */
  gains: readonly number[];
  practicePart: number | null;
  onSeek: (sec: number) => void;
}

/**
 * One horizontal lane per part, each scaled to that part's own pitch range,
 * with lyrics under each lane and a shared playhead. Pointer users can click
 * to seek; keyboard users use the position slider in the transport.
 */
export function PianoRoll({ parts, duration, position, playing, gains, practicePart, onSeek }: PianoRollProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lanes = useMemo(() => layoutLanes(parts), [parts]);
  const width = Math.max(1, Math.ceil(duration * PX_PER_SEC) + 40);
  const height = AXIS_PX + (lanes.at(-1) ? lanes.at(-1)!.top + lanes.at(-1)!.height : 0);
  const playheadX = position * PX_PER_SEC;

  // Keep the playhead in view while playing; leave scrolling to the user when paused.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !playing) return;
    const { scrollLeft, clientWidth } = el;
    if (playheadX < scrollLeft || playheadX > scrollLeft + clientWidth * 0.75) {
      el.scrollLeft = Math.max(0, playheadX - clientWidth * 0.2);
    }
  }, [playheadX, playing]);

  const seconds = useMemo(() => Array.from({ length: Math.floor(duration) + 1 }, (_, i) => i), [duration]);

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] overflow-hidden rounded-lg border border-border bg-surface">
      {/* Lane labels (HTML, so they stay fixed while the roll scrolls) */}
      <ul className="border-r border-border text-sm" style={{ paddingTop: AXIS_PX }} aria-hidden="true">
        {parts.map((part, i) => {
          const current = noteAt(part.notes, position);
          return (
            <li
              key={i}
              className="flex w-28 flex-col justify-center gap-0.5 border-t border-border px-2 sm:w-40"
              style={{ height: lanes[i].height, opacity: gains[i] === 0 ? 0.45 : 1 }}
            >
              <span className="flex items-center gap-1.5 font-medium leading-tight">
                <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: partColor(i) }} />
                <span className="truncate">{part.label}</span>
              </span>
              <span className="font-mono text-xs text-muted">
                {current ? midiName(current.midi) : "–"}
                {practicePart === i ? " · yours" : ""}
              </span>
            </li>
          );
        })}
      </ul>

      <div ref={scrollRef} className="overflow-x-auto overscroll-x-contain">
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Piano roll: ${parts.length} part${parts.length === 1 ? "" : "s"}, ${formatTime(duration)} long. Playhead at ${formatTime(position)}.`}
          className="block cursor-pointer select-none"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            onSeek((e.clientX - rect.left) / PX_PER_SEC);
          }}
        >
          {/* time axis */}
          {seconds.map((s) => (
            <g key={s}>
              <line x1={s * PX_PER_SEC} x2={s * PX_PER_SEC} y1={AXIS_PX - 4} y2={height} stroke="var(--grid)" />
              {s % 5 === 0 && (
                <text x={s * PX_PER_SEC + 3} y={14} fontSize={11} fill="var(--muted)">
                  {formatTime(s)}
                </text>
              )}
            </g>
          ))}

          <g transform={`translate(0 ${AXIS_PX})`}>
            {parts.map((part, i) => {
              const lane = lanes[i];
              const color = partColor(i);
              const faded = gains[i] === 0;
              return (
                <g key={i} opacity={faded ? 0.35 : 1}>
                  <line x1={0} x2={width} y1={lane.top} y2={lane.top} stroke="var(--border)" />
                  {part.notes.map((n, j) => {
                    const x = n.startSec * PX_PER_SEC;
                    const w = Math.max(2, n.durationSec * PX_PER_SEC - 2);
                    const active = n.startSec <= position && position < n.startSec + n.durationSec;
                    return (
                      <g key={j}>
                        <rect
                          x={x}
                          y={noteY(lane, n.midi)}
                          width={w}
                          height={SEMITONE_PX}
                          rx={2}
                          fill={color}
                          fillOpacity={active ? 1 : 0.7}
                          stroke={active ? "var(--foreground)" : "none"}
                          strokeWidth={1}
                        />
                        {n.lyric && lane.lyricRow > 0 && (
                          <text
                            x={x + 1}
                            y={lane.top + lane.noteHeight + 14}
                            fontSize={12}
                            fill={active ? "var(--foreground)" : "var(--muted)"}
                            fontWeight={active ? 600 : 400}
                          >
                            {n.lyric}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>

          {/* playhead */}
          <line x1={playheadX} x2={playheadX} y1={0} y2={height} stroke="var(--foreground)" strokeWidth={2} />
          <polygon points={`${playheadX - 5},0 ${playheadX + 5},0 ${playheadX},7`} fill="var(--foreground)" />
        </svg>
      </div>
    </div>
  );
}

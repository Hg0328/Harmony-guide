import type { Melody } from "@/lib/types";
import { formatTime } from "./guide/layout";

interface SongLibraryProps {
  songs: readonly Melody[];
  selectedId?: string;
  onSelect: (song: Melody) => void;
}

export function SongLibrary({ songs, selectedId, onSelect }: SongLibraryProps) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2" aria-label="Song library">
      {songs.map((song) => {
        const last = song.notes.at(-1);
        const length = last ? last.startSec + last.durationSec : 0;
        const selected = song.id === selectedId;
        return (
          <li key={song.id}>
            <button
              type="button"
              onClick={() => onSelect(song)}
              aria-current={selected ? "true" : undefined}
              className={`flex h-full w-full flex-col items-start gap-1 rounded-lg border bg-surface p-4 text-left transition-colors hover:border-accent ${
                selected ? "border-accent ring-1 ring-accent" : "border-border"
              }`}
            >
              <span className="font-serif text-lg font-semibold leading-snug">{song.title}</span>
              <span className="text-sm text-muted">
                {song.key ?? "Key unknown"}
                {song.bpm ? ` · ${song.bpm} BPM` : ""} · {formatTime(length)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

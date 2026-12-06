"use client";

import { useId, useMemo, useState } from "react";
import { accompanimentNotes, chordWindowsFromProgression } from "@/lib/accompaniment/chords";
import { barLength, beatLength, type VoiceType } from "@/lib/harmony";
import { parseKey } from "@/lib/harmony/theory";
import { downloadPdf, scoreFileName, scoreToPdf } from "@/lib/score/export";
import type { Melody, ThreeVoicePreset } from "@/lib/types";
import { KEY_CHOICES, computeGuide } from "./guideCompute";
import { partColor, partLabel } from "./labels";
import { PartRoll, type RollView } from "./PartRoll";
import { BACKING_DEFAULT_SLIDER, PLAY_MODES, accompanimentGain, activeNoteIndex, midiToName, mixForMode, partGain, type PlayMode } from "./playerMath";
import { solfege } from "./solfege";
import { usePlayer, type Timbre } from "./usePlayer";
import { applyLyricsToParts, splitLyrics } from "./voice";

interface Props {
  melody: Melody;
  singers: number;
  preset: ThreeVoicePreset;
  ranges: Array<[number, number] | null>;
  voiceTypes: Array<VoiceType | null>;
  /** Uploaded original audio, played behind the parts when present. */
  backingFile?: Blob | null;
  onBack: () => void;
}

const btn =
  "min-h-11 rounded-md border border-zinc-500 px-3 text-base font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 dark:border-zinc-500 dark:hover:bg-zinc-800 aria-pressed:border-zinc-900 aria-pressed:bg-zinc-900 aria-pressed:text-white aria-checked:border-zinc-900 aria-checked:bg-zinc-900 aria-checked:text-white aria-selected:border-zinc-900 aria-selected:bg-zinc-900 aria-selected:text-white dark:aria-pressed:border-zinc-100 dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900 dark:aria-checked:border-zinc-100 dark:aria-checked:bg-zinc-100 dark:aria-checked:text-zinc-900 dark:aria-selected:border-zinc-100 dark:aria-selected:bg-zinc-100 dark:aria-selected:text-zinc-900";
const field = "min-h-11 rounded-md border border-zinc-500 bg-transparent px-2 text-base";
const panel = "flex flex-col gap-3 rounded-md border border-zinc-300 p-3 dark:border-zinc-700";
const mutedText = "text-base text-zinc-700 dark:text-zinc-300";

const VOICE_KO: Record<string, string> = { soprano: "소프라노", alto: "알토", tenor: "테너", bass: "베이스" };
const SOURCE_KO = { user: "직접 입력", "voice-type": "성부 기본", "position-default": "위치별 기본" } as const;

export function GuideView({ melody, singers, preset, ranges, voiceTypes, backingFile = null, onBack }: Props) {
  const uid = useId();
  const [keyOverride, setKeyOverride] = useState<string | null>(null);
  const [transpose, setTranspose] = useState(0);
  const computed = useMemo(
    () => computeGuide({ melody, singers, preset, ranges, voiceTypes, transpose, keyOverride }),
    [melody, singers, preset, ranges, voiceTypes, transpose, keyOverride],
  );
  const out = computed.kind === "ok" ? computed.out : null;

  const [lyricsText, setLyricsText] = useState("");
  const syllables = useMemo(() => splitLyrics(lyricsText), [lyricsText]);
  const parts = useMemo(() => {
    const baseParts = computed.kind === "ok" ? computed.out.parts : computed.parts;
    return applyLyricsToParts(baseParts, { ...melody, notes: baseParts[0]?.notes ?? melody.notes }, syllables);
  }, [computed, melody, syllables]);

  // ---- playback state ----
  // 소리: "아~" choir (default) / solfege sung by the same synthesizer / an instrument.
  const [sound, setSound] = useState<"choir" | "solfege" | "instrument">("choir");
  const [instrument, setInstrument] = useState<Timbre>("mixed");
  const timbre: Timbre = sound === "instrument" ? instrument : sound;
  const [tempo, setTempo] = useState(1);
  const [mode, setMode] = useState<PlayMode>("all");
  const [mine, setMine] = useState(Math.min(1, singers - 1));
  const [muted, setMuted] = useState<ReadonlySet<number>>(new Set());
  const [solo, setSolo] = useState<ReadonlySet<number>>(new Set());
  const [countIn, setCountIn] = useState(true);
  const [loopOn, setLoopOn] = useState(false);
  const [loopFrom, setLoopFrom] = useState(1);
  const [loopTo, setLoopTo] = useState(2);
  const [view, setView] = useState<RollView>("compare");
  const [selectedNote, setSelectedNote] = useState<number | null>(null);

  const mix = useMemo(() => mixForMode(mode, mine, parts.length, { muted, solo }), [mode, mine, parts.length, muted, solo]);

  const meter = out?.meter ?? { numerator: 4, denominator: 4 };
  const beatSec = out?.beatSec ?? 60 / (melody.bpm ?? 100);
  const originSec = out?.originSec ?? 0;
  const beatSongSec = beatLength(meter) * beatSec;
  const barSec = barLength(meter) * beatSec;
  const countInBeats = Math.round(barLength(meter) / beatLength(meter));
  const lastEnd = parts[0]?.notes.length ? parts[0].notes[parts[0].notes.length - 1].startSec + parts[0].notes[parts[0].notes.length - 1].durationSec : 0;
  const measures = Math.max(1, Math.ceil((lastEnd - originSec) / barSec - 1e-6));
  const from = Math.min(loopFrom, measures);
  const to = Math.max(from, Math.min(loopTo, measures));
  const loop = useMemo(
    () => (loopOn ? { start: originSec + (from - 1) * barSec, end: Math.min(lastEnd, originSec + to * barSec) } : null),
    [loopOn, originSec, from, to, barSec, lastEnd],
  );

  // ---- chord accompaniment + sheet music: both follow the chord progression the parts were voiced on ----
  const [accOn, setAccOn] = useState(false);
  const [accVol, setAccVol] = useState(0.7);
  const [pdfSolfege, setPdfSolfege] = useState(false);
  const [pdfState, setPdfState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [backingOn, setBackingOn] = useState(true);
  const [backingVol, setBackingVol] = useState(BACKING_DEFAULT_SLIDER);
  const backing = useMemo(
    () => (backingFile && backingOn && tempo === 1 ? { file: backingFile, volume: backingVol } : null),
    [backingFile, backingOn, backingVol, tempo],
  );
  const keyName = out?.key ?? melody.key;
  const beatBpm = Math.round(60 / beatSec);
  const chords = useMemo(() => chordWindowsFromProgression(out?.chords ?? []), [out]);
  const accNotes = useMemo(
    () => (accOn ? accompanimentNotes(chords, beatSongSec, timbre === "guitar" ? "guitar" : "piano") : []),
    [accOn, chords, beatSongSec, timbre],
  );
  const solfegeKey = useMemo(() => {
    const k = parseKey(keyName) ?? { tonic: 0, mode: "major" as const };
    return { tonicPc: k.tonic, mode: k.mode };
  }, [keyName]);
  const playParts = useMemo(
    () => (accNotes.length > 0 ? [...parts, { role: "bass" as const, label: "Chords", notes: accNotes }] : parts),
    [parts, accNotes],
  );
  const extras = useMemo(
    () => ({
      accompanimentIndex: accNotes.length > 0 ? parts.length : undefined,
      volumes: accNotes.length > 0 ? [...parts.map(() => 1), accompanimentGain(accVol)] : undefined,
      countInBeats: countIn ? countInBeats : 0,
      beatSongSec,
      loop,
      solfegeKey: solfegeKey,
    }),
    [accNotes, parts, accVol, countIn, countInBeats, beatSongSec, loop, solfegeKey],
  );
  const player = usePlayer(playParts, mix, tempo, backing ?? (backingFile ? { file: backingFile, volume: 0 } : null), timbre, extras);

  async function downloadScore() {
    setPdfState({ busy: true, error: null });
    try {
      const bytes = await scoreToPdf(
        {
          parts,
          originSec,
          keyName,
          bpm: 60 / beatSec,
          meter,
          chords: out ? out.chords.map((c) => ({ beat: c.startBeat, name: c.symbol })) : undefined,
          solfege: pdfSolfege && solfegeKey ? solfegeKey : undefined,
        },
        melody.title,
        `${keyName ?? "Key unknown"} · ${meter.numerator}/${meter.denominator} · ${beatBpm} BPM · ${parts.map((p, i) => partLabel(p, i)).join(" / ")}`,
      );
      downloadPdf(bytes, scoreFileName(melody.title, parts.map((p, i) => partLabel(p, i))));
      setPdfState({ busy: false, error: null });
    } catch (e) {
      setPdfState({ busy: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  const silent = useMemo(() => {
    const s = new Set<number>();
    parts.forEach((_, i) => {
      if (partGain(i, mix) === 0) s.add(i);
    });
    return s;
  }, [parts, mix]);

  const toggle = (set: ReadonlySet<number>, setter: (s: ReadonlySet<number>) => void, i: number) => {
    const next = new Set(set);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setter(next);
  };

  const parsedKey = parseKey(out?.key ?? melody.key) ?? { tonic: 0, mode: "major" as const };
  const activeIdx = activeNoteIndex(parts[0]?.notes ?? [], player.position);
  const activeChord = out ? [...out.chords].reverse().find((c) => c.startSec <= player.position + 1e-6) : undefined;
  const activeNote = activeIdx >= 0 ? parts[0].notes[activeIdx] : null;
  const bpmShown = Math.round((60 / beatSec) * tempo);

  const selected = selectedNote !== null ? parts[0]?.notes[selectedNote] : null;
  const adjustment = out && selectedNote !== null ? out.cleaned.adjustments.find((a) => a.index === selectedNote) : undefined;
  const measureOf = (sec: number) => Math.floor((sec - originSec + 1e-6) / barSec) + 1;

  function playPart(i: number) {
    setMine(i);
    setMode("mine");
    setMuted(new Set());
    setSolo(new Set());
    setTimeout(() => player.play(), 0);
  }

  return (
    <section aria-labelledby={`${uid}-h`} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${uid}-h`} className="text-2xl font-semibold">
          {melody.title}
        </h2>
        <p className={mutedText}>
          {out?.key ?? melody.key ?? "키 확인 필요"} · {singers}명
        </p>
      </div>

      {computed.kind === "error" && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 p-3 text-base text-red-900 dark:bg-red-950 dark:text-red-100">
          화음을 만들지 못했어요: {computed.message}. 멜로디만 보여 줘요.
        </p>
      )}

      {out && (
        <div className={panel} data-testid="key-panel">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex flex-wrap items-center gap-2 text-base">
              <span className="font-medium">키</span>
              <select className={field} value={keyOverride ?? ""} onChange={(e) => setKeyOverride(e.target.value || null)} data-testid="key-select">
                <option value="" className="text-black">자동 ({keyOverride ? "추정값 사용" : out.key})</option>
                {KEY_CHOICES.map((k) => (
                  <option key={k} value={k} className="text-black">{k}</option>
                ))}
              </select>
            </label>
            {(transpose !== 0 || keyOverride) && (
              <button type="button" className={btn} onClick={() => { setTranspose(0); setKeyOverride(null); }}>
                원래대로
              </button>
            )}
          </div>
          <p className={mutedText}>
            {keyOverride ? "직접 고른 키로 해석했어요." : "음 분포로 추정한 키예요."} 키를 바꾸면 조성 밖 음이 가까운 음으로 보정되고 화음이 다시 만들어져요.
          </p>
          {transpose !== 0 && (
            <p className={mutedText}>
              멜로디를 {transpose > 0 ? "+" : ""}{transpose}반음 조옮김했어요.
            </p>
          )}
          {!out.lead.fits && (
            <div role="status" className="rounded-md border border-amber-700 bg-amber-50 p-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100" data-testid="lead-misfit">
              <p className="text-base">
                멜로디 {out.lead.outOfRangeCount}개 음이 가수 1의 음역({midiToName(out.ranges[0][0])}–{midiToName(out.ranges[0][1])})을 벗어나요. 옥타브는 바꾸지 않아요. 키를 옮기면 맞출 수 있어요.
              </p>
              {out.lead.suggestions.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {out.lead.suggestions.map((s) => (
                    <button key={s.semitones} type="button" className={btn} onClick={() => setTranspose(transpose + s.semitones)} data-testid="suggestion">
                      {s.key}로 {s.semitones > 0 ? `+${s.semitones}` : s.semitones}반음
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-base">±7반음, ±12반음 안에서는 맞는 키가 없어요. 위 단계에서 가수 1의 음역을 넓혀 보세요.</p>
              )}
            </div>
          )}
          {out.layout.adjusted && (
            <p role="status" className="text-base" data-testid="layout-adjusted">
              ℹ️ 음역에 맞춰 화음 배치를 바꿨어요 ({layoutKo(out.layout.requested)} → {layoutKo(out.layout.used)}).
            </p>
          )}
          {out.rangeSources.includes("position-default") && (
            <p className={mutedText} data-testid="range-default-note">
              음역이나 성부를 정하지 않은 가수는 위치별 기본 음역으로 계산했어요.
            </p>
          )}
        </div>
      )}

      {/* ---------- listening ---------- */}
      <div className={panel} role="group" aria-label="재생">
        <div className="flex flex-wrap items-center gap-3">
          {player.playing ? (
            <button type="button" className={`${btn} min-w-28`} onClick={player.stop} data-testid="stop">
              ■ 정지
            </button>
          ) : (
            <button type="button" className={`${btn} min-w-28`} onClick={player.play} data-testid="play">
              ▶ 재생
            </button>
          )}
          <p className="text-base font-medium" aria-live="off" data-testid="now-playing">
            {player.countInBeat > 0
              ? `카운트인 ${player.countInBeat}`
              : player.playing && activeNote
                ? `마디 ${measureOf(activeNote.startSec)} · ${activeChord?.symbol ?? ""} · ${solfege(activeNote.midi, parsedKey.tonic, parsedKey.mode)} ${midiToName(activeNote.midi)}${activeNote.lyric ? ` “${activeNote.lyric}”` : ""}`
                : "재생을 누르면 지금 나오는 음이 여기에 표시돼요."}
          </p>
        </div>
      </div>

      {/* ---------- roll ---------- */}
      <div className="flex flex-col gap-2">
        <div role="tablist" aria-label="보기" className="flex flex-wrap gap-2">
          {([
            ["compare", "한 화면에서 비교"],
            ["mine", "내 파트 크게"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} className={btn} onClick={() => setView(id)} data-testid={`view-${id}`}>
              {label}
            </button>
          ))}
        </div>
        <PartRoll
          parts={parts}
          view={view}
          mine={mine}
          position={player.position}
          playing={player.playing}
          silent={silent}
          chords={out?.chords ?? []}
          flags={out?.flags ?? []}
          adjustments={out?.cleaned.adjustments ?? []}
          tonicPc={parsedKey.tonic}
          mode={parsedKey.mode}
          barSec={barSec}
          originSec={originSec}
          selectedNote={selectedNote}
          onSelectNote={setSelectedNote}
          title={melody.title}
        />
        <p className={mutedText}>
          {view === "mine" ? "점선 테두리는 멜로디, 색 막대는 내 파트예요. " : ""}
          음 아래: 가사 · 계이름(도 = {solfege(parsedKey.mode === "major" ? parsedKey.tonic : (parsedKey.tonic + 3) % 12, parsedKey.tonic, parsedKey.mode)}) · 음이름. 막대 위 굵은 글자는 코드예요. 음을 누르면 자세히 보여요.
        </p>
        {selected && selectedNote !== null && (
          <div role="status" className="rounded-md border border-zinc-500 p-3 text-base" data-testid="note-info">
            <p className="font-medium">
              마디 {measureOf(selected.startSec)} · {solfege(selected.midi, parsedKey.tonic, parsedKey.mode)} {midiToName(selected.midi)}
              {selected.lyric ? ` “${selected.lyric}”` : ""}
            </p>
            {adjustment?.kind === "snapped" && adjustment.originalMidi !== undefined && (
              <p>
                ✎ 소리에서 {midiToName(adjustment.originalMidi)}로 인식됐지만, 조성 밖 음이라 가까운 {midiToName(selected.midi)}로 보정했어요.
              </p>
            )}
            {adjustment?.kind === "extended" && <p>✎ 아주 짧은 음이 이 음에 합쳐졌어요.</p>}
            <p>
              {parts.map((p, i) => `${partLabel(p, i)} ${midiToName(p.notes[selectedNote]?.midi ?? 0)}`).join(" · ")}
            </p>
          </div>
        )}
        {out && out.flags.length > 0 && (
          <div role="note" className="rounded-md border border-amber-700 bg-amber-50 p-3 text-base text-amber-950 dark:bg-amber-950 dark:text-amber-100" data-testid="flag-note">
            ⚠ 이 구간은 화음이 부정확할 수 있음:{" "}
            {out.flags.map((f) => `마디 ${measureOf(f.startSec)}${measureOf(f.endSec - 1e-3) !== measureOf(f.startSec) ? `–${measureOf(f.endSec - 1e-3)}` : ""}`).join(", ")}
            . 음역 안에서 맞는 음이 없어 파트 순서를 지키지 못했어요.
          </div>
        )}
        {out && out.cleaned.adjustments.length > 0 && (
          <p className={mutedText} data-testid="cleaned-note">
            ✎ 표시는 소리에서 읽은 음을 조성에 맞게 고친 음이에요 ({out.cleaned.snapped}개 보정, {out.cleaned.merged}개 병합).
          </p>
        )}
      </div>

      <div className={panel} role="group" aria-label="재생 설정">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-base font-medium">무엇을 들을까요?</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="재생 모드">
            {PLAY_MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={btn} onClick={() => setMode(m.id)} data-testid={`mode-${m.id}`}>
                {m.label}
              </button>
            ))}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-base">
            내 파트
            <select value={mine} onChange={(e) => setMine(Number(e.target.value))} className={field} data-testid="mine-select">
              {parts.map((p, i) => (
                <option key={i} value={i} className="text-black">
                  {partLabel(p, i)}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex flex-wrap items-center gap-2 text-base">
            템포
            <input
              type="range"
              min={0.5}
              max={1.2}
              step={0.05}
              value={tempo}
              onChange={(e) => setTempo(Number(e.target.value))}
              aria-valuetext={`${Math.round(tempo * 100)}퍼센트, ${bpmShown} bpm`}
              className="h-11 w-36"
              data-testid="tempo"
            />
            <span className="tabular-nums" aria-hidden="true">{Math.round(tempo * 100)}% ({bpmShown} bpm)</span>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-base">
            <input type="checkbox" className="h-5 w-5" checked={countIn} onChange={(e) => setCountIn(e.target.checked)} data-testid="count-in" />
            시작 전 1마디 카운트인
          </label>
          <label className="flex flex-wrap items-center gap-2 text-base">
            소리
            <select value={sound} onChange={(e) => setSound(e.target.value as typeof sound)} className={field} data-testid="timbre">
              <option value="choir" className="text-black">아~ (합창, 기본)</option>
              <option value="solfege" className="text-black">계이름 (합성)</option>
              <option value="instrument" className="text-black">악기</option>
            </select>
          </label>
          {sound === "instrument" && (
            <label className="flex flex-wrap items-center gap-2 text-base">
              악기
              <select value={instrument} onChange={(e) => setInstrument(e.target.value as Timbre)} className={field} data-testid="instrument">
                <option value="mixed" className="text-black">파트마다 다르게</option>
                <option value="piano" className="text-black">피아노</option>
                <option value="guitar" className="text-black">기타</option>
                <option value="voice" className="text-black">목소리(모음)</option>
                <option value="tone" className="text-black">단순 음</option>
              </select>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex min-h-11 items-center gap-2 text-base">
            <input type="checkbox" className="h-5 w-5" checked={loopOn} onChange={(e) => setLoopOn(e.target.checked)} data-testid="loop-on" />
            구간 반복
          </label>
          <label className="flex items-center gap-2 text-base">
            시작 마디
            <select className={field} value={from} onChange={(e) => setLoopFrom(Number(e.target.value))} disabled={!loopOn}>
              {Array.from({ length: measures }, (_, k) => (
                <option key={k} value={k + 1} className="text-black">{k + 1}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-base">
            끝 마디
            <select className={field} value={to} onChange={(e) => setLoopTo(Number(e.target.value))} disabled={!loopOn}>
              {Array.from({ length: measures }, (_, k) => (
                <option key={k} value={k + 1} className="text-black">{k + 1}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-wrap items-center gap-2 text-base">
          위치
          <input
            type="range"
            min={0}
            max={Math.max(0.01, player.duration)}
            step={0.05}
            value={player.position}
            onChange={(e) => player.seek(Number(e.target.value))}
            aria-valuetext={`${player.position.toFixed(1)}초 / ${player.duration.toFixed(1)}초`}
            className="h-11 min-w-0 flex-1"
          />
        </label>
      </div>

      {/* ---------- parts ---------- */}
      <ul className="flex flex-col gap-3" aria-label="파트">
        {parts.map((part, i) => {
          const range = out?.ranges[i];
          const src = out?.rangeSources[i];
          return (
            <li key={`${part.role}-${i}`} className="flex flex-wrap items-center gap-2">
              <span aria-hidden="true" className="inline-block h-5 w-5 rounded-sm" style={{ background: partColor(i) }} />
              <span className="min-w-44 flex-1 text-base">
                <span className="font-medium">{partLabel(part, i)}</span>
                {range && src && (
                  <span className={`block ${mutedText}`}>
                    {midiToName(range[0])}–{midiToName(range[1])} · {SOURCE_KO[src]}
                    {voiceTypes[i] && src === "voice-type" ? ` (${VOICE_KO[voiceTypes[i] as string]})` : ""}
                  </span>
                )}
              </span>
              <button type="button" className={btn} onClick={() => playPart(i)} aria-label={`${partLabel(part, i)}만 듣기`} data-testid={`play-part-${i}`}>
                ▶ 이 파트만
              </button>
              <button type="button" className={btn} aria-pressed={muted.has(i)} aria-label={`${partLabel(part, i)} 음소거`} onClick={() => toggle(muted, setMuted, i)}>
                음소거
              </button>
              <button type="button" className={btn} aria-pressed={solo.has(i)} aria-label={`${partLabel(part, i)} 솔로`} onClick={() => toggle(solo, setSolo, i)}>
                솔로
              </button>
            </li>
          );
        })}
      </ul>

      {backingFile && (
        <fieldset className={panel} data-testid="backing">
          <legend className="px-1 text-base font-medium">원곡 소리</legend>
          <label className="flex min-h-11 items-center gap-2 text-base">
            <input type="checkbox" checked={backingOn} onChange={(e) => setBackingOn(e.target.checked)} className="h-5 w-5" />
            올린 곡을 파트 뒤에서 함께 재생
          </label>
          <label className="flex items-center gap-2 text-base">
            원곡 음량
            <input type="range" min={0} max={1} step={0.05} value={backingVol} onChange={(e) => setBackingVol(Number(e.target.value))} aria-valuetext={`${Math.round(backingVol * 100)}퍼센트`} className="h-11 w-32" data-testid="backing-vol" />
            <span className="tabular-nums" aria-hidden="true">{Math.round(backingVol * 100)}%</span>
          </label>
          <p className={mutedText}>올리는 순간 원곡의 크기를 재서 목소리 파트보다 8dB 작게 맞춰요. 50%가 그 기준이고, 100%는 +6dB예요.</p>
          {tempo !== 1 && <p className={mutedText}>원곡 소리는 템포 100%에서만 나와요.</p>}
          {player.backingError && (
            <p role="alert" className="text-base text-red-800 dark:text-red-200">
              원곡을 읽지 못했어요: {player.backingError}
            </p>
          )}
        </fieldset>
      )}

      <fieldset className={panel} data-testid="voice-options">
        <legend className="px-1 text-base font-medium">가사 (선택)</legend>
        <label className="flex flex-col gap-1 text-base">
          멜로디 음마다 한 음절씩 순서대로 적어 주세요
          <textarea
            value={lyricsText}
            onChange={(e) => setLyricsText(e.target.value)}
            rows={3}
            placeholder="반짝 반짝 작은 별 / Twin-kle twin-kle lit-tle star"
            className="rounded-md border border-zinc-500 bg-transparent p-2 text-base"
            data-testid="lyrics"
          />
        </label>
        <p className={mutedText}>
          목소리 음색은 음절의 모음(아·에·이·오·우)만 노래하고 자음은 발음하지 않아요.
          {syllables.length > 0 && ` ${melody.notes.length}개 음에 ${syllables.length}음절.`}
        </p>
      </fieldset>

      <section className={panel} data-testid="accompaniment" aria-labelledby="acc-title">
        <h3 id="acc-title" className="text-lg font-semibold">코드 반주</h3>
        <p className={mutedText}>위 피아노 롤의 코드 진행 그대로 코드마다 베이스를, 박마다 코드를 쳐 줘요. 기본은 꺼져 있어요.</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex min-h-11 items-center gap-2 text-base">
            <input type="checkbox" checked={accOn} onChange={(e) => setAccOn(e.target.checked)} className="h-5 w-5" data-testid="acc-on" />
            코드 반주 켜기
          </label>
          <label className="flex flex-wrap items-center gap-2 text-base">
            반주 음량
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(accVol * 100)}
              onChange={(e) => setAccVol(Number(e.target.value) / 100)}
              aria-valuetext={`${Math.round(accVol * 100)}퍼센트`}
              className="h-11 w-36"
              data-testid="acc-vol"
            />
            <span className="tabular-nums" aria-hidden="true">{Math.round(accVol * 100)}%</span>
          </label>
        </div>
        {chords.length > 0 && (
          <p className={`mt-2 ${mutedText}`} data-testid="chord-list">
            코드 진행({meter.numerator}/{meter.denominator}박자, 피아노 롤의 코드 이름과 같아요): {chords.map((c) => c.name).join(" ")}
          </p>
        )}
      </section>

      <section className={panel} data-testid="score-export" aria-labelledby="pdf-title">
        <h3 id="pdf-title" className="text-lg font-semibold">악보 PDF</h3>
        <p className={mutedText}>모든 파트를 한 장에 쌓아 코드 이름과 함께 그려요. 파일 이름은 곡 제목, 인원수, 파트 순이에요.</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex min-h-11 items-center gap-2 text-base">
            <input type="checkbox" checked={pdfSolfege} onChange={(e) => setPdfSolfege(e.target.checked)} className="h-5 w-5" data-testid="pdf-solfege" />
            음표 아래에 계이름(도·레·미) 표시
          </label>
          <button type="button" className={btn} onClick={downloadScore} disabled={pdfState.busy} data-testid="download-score">
            {pdfState.busy ? "PDF 만드는 중…" : "악보 PDF 내려받기"}
          </button>
        </div>
        {pdfState.error && (
          <p role="alert" className="mt-2 text-base text-red-800 dark:text-red-200">
            PDF를 만들지 못했어요: {pdfState.error}
          </p>
        )}
      </section>

      <div>
        <button type="button" className={btn} onClick={onBack}>
          설정으로 돌아가기
        </button>
      </div>
    </section>
  );
}

function layoutKo(l: "below" | "around" | "above"): string {
  return l === "below" ? "아래" : l === "around" ? "위·아래" : "위";
}

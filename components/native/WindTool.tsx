'use client';
import { useEffect, useRef, useState } from 'react';
import type { UiStrings } from '../../lib/ui-strings';
import {
  FREE_SECONDS,
  inspectClip,
  processClip,
  type ClipInfo,
  type PlanId,
  type WindErrorCode,
} from '../../lib/wind-engine';

type Stage = 'idle' | 'read' | 'process' | 'mux';
const WAVE = 'M8 40 C 24 40, 32 16, 48 16 S 72 54, 92 46 S 120 8, 144 18 S 176 56, 204 36 S 240 6, 268 18 S 304 54, 336 34 S 372 8, 400 22 S 436 52, 464 30 S 500 10, 524 26 S 548 42, 552 34';
const GUST = 'M8 48 C 40 48, 60 58, 90 58 S 130 44, 170 46 S 210 58, 250 56 S 300 42, 340 48 S 390 60, 430 56 S 480 46, 520 50 S 540 52, 552 50';

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function fileFacts(file: File, duration: number): string {
  const mb = file.size / (1024 * 1024);
  const size = mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
  return `${clock(duration)} · ${size}`;
}

function codeOf(err: unknown): WindErrorCode {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: string }).code;
    if (code === 'no-file' || code === 'no-audio' || code === 'unsupported' || code === 'corrupt' || code === 'too-long' || code === 'failed') return code;
  }
  return 'failed';
}

async function listeningCopy(blob: Blob) {
  const { Input, BlobSource, ALL_FORMATS, Output, BufferTarget, WavOutputFormat, Conversion } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const target = new BufferTarget();
    const output = new Output({ format: new WavOutputFormat(), target });
    const conversion = await Conversion.init({ input, output, tracks: 'primary', video: { discard: true }, audio: { codec: 'pcm-s16' } });
    if (!conversion.isValid) throw new Error('No playable audio track');
    await conversion.execute();
    if (!target.buffer) throw new Error('Empty audio track');
    return new Blob([target.buffer], { type: 'audio/wav' });
  } finally { input.dispose(); }
}

export function WindTool({ u, plan = 'free' }: { u: UiStrings; plan?: PlanId }) {
  const picker = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const wantsPlay = useRef(false);
  const job = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<ClipInfo | null>(null);
  const [src, setSrc] = useState('');
  const [out, setOut] = useState('');
  const [audioOnly, setAudioOnly] = useState(false);
  const [listenUrl, setListenUrl] = useState('');
  const cleanedBlob = useRef<Blob | null>(null);
  const [mode, setMode] = useState<'original' | 'cleaned'>('cleaned');
  const [stage, setStage] = useState<Stage>('idle');
  const [progress, setProgress] = useState(0);
  const [eta, setEta] = useState(0);
  const [error, setError] = useState<WindErrorCode | null>(null);
  const [playError, setPlayError] = useState(false);
  const [over, setOver] = useState(false);
  const [more, setMore] = useState(false);
  const [strength, setStrength] = useState(30);
  const [appliedStrength, setAppliedStrength] = useState(30);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [clipped, setClipped] = useState(false);
  const resume = useRef<{ time: number; play: boolean } | null>(null);

  useEffect(() => () => { job.current?.abort(); }, []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => () => { if (out) URL.revokeObjectURL(out); }, [out]);

  useEffect(() => {
    if (!audioOnly || !out || !file) return;
    const blob = mode === 'cleaned' ? cleanedBlob.current : file;
    if (!blob) return;
    let live = true;
    let url = '';
    setListenUrl('');
    void listeningCopy(blob).then(copy => {
      if (live) { url = URL.createObjectURL(copy); setListenUrl(url); }
    }).catch(() => { if (live) setPlayError(true); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [audioOnly, out, file, mode]);

  const preview = !!info && info.duration > FREE_SECONDS && plan === 'free';
  const duration = info ? (preview ? FREE_SECONDS : info.duration) : 0;
  const busy = stage !== 'idle';
  const canStart = !busy && error !== 'too-long';
  const ready = canStart && !!file && !!info;
  const note = error === 'no-file' ? u.chooseFirst
    : error === 'unsupported' ? u.unsupported
    : error === 'no-audio' ? u.noAudio
    : error === 'corrupt' ? u.corrupt
    : error === 'too-long' ? u.tooLongFree
    : u.retryFailed;

  function newJob() {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    return controller;
  }

  function cancel() {
    job.current?.abort();
    setStage('idle');
    setProgress(0);
  }

  async function take(next: File) {
    const c = newJob();
    resume.current = null;
    wantsPlay.current = false;
    setFile(next);
    setInfo(null);
    setSrc('');
    setOut('');
    setAudioOnly(false);
    setListenUrl('');
    cleanedBlob.current = null;
    setError(null);
    setClipped(false);
    setStage('read');
    setProgress(0);
    setPosition(0);
    setPlaying(false);
    setPlayError(false);
    setMore(false);
    setStrength(30);
    try {
      // A truncated first ISO media box is corruption, not a missing audio track.
      const header = new DataView(await next.slice(0, 8).arrayBuffer());
      if (header.byteLength === 8 && header.getUint32(4) === 0x66747970 && header.getUint32(0) > next.size) {
        throw Object.assign(new Error(), { code: 'corrupt' });
      }
      const facts = await inspectClip(next, plan);
      if (c.signal.aborted) return;
      setInfo(facts);
      setSrc(URL.createObjectURL(next));
      setClipped(facts.clipped);
    } catch (e) {
      if (!c.signal.aborted) setError(codeOf(e));
    } finally {
      if (!c.signal.aborted) setStage('idle');
    }
  }

  async function start() {
    if (!file) { setError('no-file'); choose.current?.focus(); return; }
    if (busy || error === 'too-long') return;
    if (!info || error) {
      setError(error ?? 'corrupt');
      return;
    }
    const c = newJob();
    const started = performance.now();
    wantsPlay.current = false;
    resume.current = { time: Math.min(position, duration), play: false };
    setOut('');
    setAudioOnly(false);
    setListenUrl('');
    cleanedBlob.current = null;
    setError(null);
    setPlayError(false);
    setStage('process');
    setPlaying(false);
    setProgress(0);
    setEta(0);
    try {
      const result = await processClip(file, strength, plan, (done, total, next) => {
        if (c.signal.aborted) return;
        const ratio = total > 0 ? done / total : 0;
        setProgress(ratio);
        setStage(next);
        const elapsed = (performance.now() - started) / 1000;
        setEta(elapsed >= 2 && ratio > 0.04 && ratio < 1 ? Math.ceil((elapsed * (1 - ratio)) / ratio) : 0);
      }, c.signal);
      if (c.signal.aborted) return;
      setMode('cleaned');
      setAppliedStrength(strength);
      setClipped(result.clipped);
      cleanedBlob.current = result.blob;
      setOut(URL.createObjectURL(result.blob));
    } catch (e) {
      if (c.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
      setError(codeOf(e));
    } finally {
      if (!c.signal.aborted) setStage('idle');
    }
  }

  function hearAgain() {
    const v = player.current;
    if (!v) return;
    if (mode === 'original') {
      resume.current = { time: v.currentTime, play: true };
      setMode('cleaned');
    } else {
      play(v);
    }
  }

  function switchMode(next: 'original' | 'cleaned') {
    const v = player.current;
    if (next === mode || !v) return;
    resume.current = { time: Math.min(v.currentTime, duration), play: !v.paused };
    setPlayError(false);
    setMode(next);
  }

  function play(v: HTMLMediaElement) {
    wantsPlay.current = true;
    setPlayError(false);
    if (audioOnly && !listenUrl) return;
    if (duration > 0 && v.currentTime >= duration - 0.04) v.currentTime = 0;
    void v.play().catch((e: DOMException) => { if (e.name !== 'AbortError') setPlayError(true); });
  }

  const state = busy ? 'working' : error ? 'error' : out ? 'success' : 'idle';
  const label = busy
    ? (stage === 'read' ? u.reading : stage === 'mux' ? u.packing : u.working)
    : canStart ? (error ? u.retry : preview ? u.cleanPreview : u.removeWind) : u.chooseFirst;

  return (
    <div className="tool tool-card capability-actions" id="wind-tool" data-tool="wind-interview-cleanup" data-capability="wind-interview-cleanup" data-operation="clean" data-state={state}>
      <div
        className={'drop' + (file ? ' filled' : '') + (over ? ' over' : '')}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void take(f); }}
      >
        <button type="button" className="choose" ref={choose} onClick={() => picker.current?.click()}>{u.chooseVideo}</button>
        {file ? <button type="button" className="text-btn" onClick={() => picker.current?.click()}>{u.changeVideo}</button> : null}
        <input
          ref={picker}
          type="file"
          data-tool-input="video"
          tabIndex={-1}
          accept="video/*,.mov,.mp4,.m4v"
          aria-label={u.chooseVideo}
          onChange={(e) => { const next = e.target.files?.[0]; e.target.value = ''; if (next) void take(next); }}
        />
        {file
          ? <div><strong className="file-name">{file.name}</strong>{info ? <p className="file-meta">{fileFacts(file, info.duration)}</p> : null}</div>
          : <p className="formats">{u.formats}</p>}
      </div>
      {error ? <p className="error" role="alert" data-error-kind={error} data-tool-output>{note}</p> : null}
      {clipped ? <p className="warn">{u.clippingWarn}</p> : null}
      {preview ? <p className="small">{u.previewHint}</p> : null}
      <div className="action-row">
        <button
          type="button"
          className={canStart ? 'primary' : 'primary missing-input'}
          data-tool-primary
          data-jtbd-action="clean"
          aria-disabled={!canStart}
          onClick={() => void start()}
        >{label}</button>
        {file && !busy ? <button className="text-btn" type="button" aria-expanded={more} onClick={() => setMore(!more)}>{u.moreOptions}</button> : null}
        {busy ? <button type="button" className="text-btn" onClick={cancel}>{u.cancel}</button> : null}
      </div>
      {more && !busy ? (
        <label className="strength">
          <span>{u.strength} <output>{strength}%</output></span>
          <input
            type="range"
            data-tool-input="strength"
            min={0}
            max={100}
            value={strength}
            onChange={(e) => { setStrength(Number(e.target.value)); wantsPlay.current = false; player.current?.pause(); }}
          />
          <span className="small">{u.moreBody}</span>
        </label>
      ) : null}
      {busy ? (
        <div className="progress-block">
          <p role="status">{stage === 'read' ? u.reading : stage === 'mux' ? u.packing : u.cleaning}{eta > 0 ? ` — ${eta} ${u.secondsLeft}` : ''}</p>
          <progress aria-label={u.working} max={1} value={stage === 'read' && progress === 0 ? undefined : progress} />
          <ol className="steps">
            {([['read', u.reading], ['process', u.cleaning], ['mux', u.packing]] as const).map(([key, text], i) => (
              <li key={key} data-state={stage === key ? 'now' : i < ['read', 'process', 'mux'].indexOf(stage) ? 'done' : 'wait'}>{text}</li>
            ))}
          </ol>
        </div>
      ) : null}
      <svg className="wave" viewBox="0 0 560 64" role="img" aria-label={u.samePosition}>
        <path d={GUST} strokeWidth="10" opacity="0.45" />
        <path d={WAVE} />
        <line className="playhead" x1={8 + (duration > 0 ? position / duration : 0) * 544} y1="4" x2={8 + (duration > 0 ? position / duration : 0) * 544} y2="60" />
      </svg>
      {out ? (
        <div className="result" data-tool-output data-state="success">
          {audioOnly ? <p className="small" role="status">{listenUrl ? 'Audio preview · the download keeps the video.' : 'Preparing an audio preview for this browser…'}</p> : null}
          <video
            ref={player}
            preload="auto"
            onError={e => {
              if (!audioOnly) {
                resume.current = { time: position, play: wantsPlay.current || !e.currentTarget.paused };
                setAudioOnly(true); setPlayError(false); setPlaying(false);
              } else if (listenUrl) setPlayError(true);
            }}
            playsInline
            src={audioOnly ? listenUrl || undefined : mode === 'cleaned' ? out : src}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              const r = resume.current;
              resume.current = null;
              if (r && r.time > 0) v.currentTime = Math.min(r.time, duration || v.duration);
              if (r?.play || wantsPlay.current) play(v);
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (preview && v.currentTime > duration) { v.pause(); v.currentTime = duration; }
              setPosition(Math.min(duration || v.duration, v.currentTime));
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => { wantsPlay.current = false; setPlaying(false); }}
          />
          <div className="listen-panel">
            <p className="done" role="status">{preview ? u.previewReady : u.doneNote}</p>
            {strength !== appliedStrength ? <p className="small">{u.cleaned}: {appliedStrength}% · {u.removeWind}: {strength}%</p> : null}
            <div className="hear" role="radiogroup" aria-label={u.compare}>
              {(['original', 'cleaned'] as const).map((v) => (
                <label key={v} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4em', minHeight: 44, cursor: 'pointer' }}>
                  <input type="radio" name="wind-preview-track" value={v} checked={mode === v} onChange={() => switchMode(v)} />
                  {v === 'original' ? u.original : u.cleaned}
                </label>
              ))}
            </div>
            <div className="player-row">
              <button type="button" className="play" aria-label={playing ? u.pause : u.play} onClick={() => { const v = player.current; if (!v) return; if (v.paused) play(v); else { wantsPlay.current = false; v.pause(); } }}>{playing ? u.pause : u.play}</button>
              <label>
                <span>{u.seek} <output>{clock(position)} / {clock(duration)}</output></span>
                <input type="range" min={0} max={duration || 0} step={0.01} value={position} onChange={(e) => { const t = Number(e.target.value); if (player.current) player.current.currentTime = t; setPosition(t); }} />
              </label>
            </div>
            {playError ? <p role="alert">{u.playbackUnsupported}</p> : null}
            {!preview ? <a className="primary download" href={out} download={(file?.name.replace(/\.[^.]+$/, '') || 'video') + '-wind-cleaned.mp4'}>{u.download}</a> : null}
            {out && !busy ? <button type="button" className="text-btn" onClick={() => void hearAgain()}>{u.listenAgain}</button> : null}
            <p className="small">{u.windMayRemain}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

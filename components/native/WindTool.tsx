'use client';
import { useEffect, useRef, useState } from 'react';
import type { UiStrings } from '../../lib/ui-strings';
import {
  FREE_SECONDS,
  auditionBuffer,
  inspectClip,
  previewClean,
  processClip,
  type ClipInfo,
  type PlanId,
  type WindErrorCode,
} from '../../lib/wind-engine';

type Stage = 'idle' | 'read' | 'process' | 'mux';

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function fileFacts(file: File, duration: number): string {
  const mb = file.size / (1024 * 1024);
  const size = mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
  return `${clock(duration)} · ${size}`;
}

const AUDITION_SECONDS = 30;

function codeOf(err: unknown): WindErrorCode {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: string }).code;
    if (code === 'no-file' || code === 'no-audio' || code === 'unsupported' || code === 'corrupt' || code === 'too-long' || code === 'failed') return code;
  }
  return 'failed';
}

export function WindTool({ u, plan = 'free', initialStrength = 3 }: { u: UiStrings; plan?: PlanId; initialStrength?: number }) {
  const picker = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const job = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<ClipInfo | null>(null);
  const [src, setSrc] = useState('');
  const [out, setOut] = useState('');
  const [mode, setMode] = useState<'original' | 'cleaned'>('cleaned');
  const [stage, setStage] = useState<Stage>('idle');
  const [progress, setProgress] = useState(0);
  const [eta, setEta] = useState(0);
  const [error, setError] = useState<WindErrorCode | null>(null);
  const [strengthError, setStrengthError] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [over, setOver] = useState(false);
  // A landing variant opens with its scene preset already checked (travel: 4);
  // the homepage keeps the speech-safe default of 3.
  const [strength, setStrength] = useState(initialStrength);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [clipped, setClipped] = useState(false);
  const resume = useRef<{ time: number; play: boolean } | null>(null);
  const startedFor = useRef<File | null>(null);
  const usedFor = useRef<File | null>(null);
  // Audition playback: one AudioContext, one live source, a small cache of
  // decoded windows (mode, window start, strength). Web Audio carries the
  // sound so playback never depends on the media element's codec support
  // (browsers without H.264/AAC: Playwright's bundled Chromium, some Linux
  // builds), and the muted <video> stays the picture.
  const audition = useRef<{ ctx: AudioContext | null; source: AudioBufferSourceNode | null; token: number; video: boolean }>({ ctx: null, source: null, token: 0, video: false });
  const auditionCache = useRef(new Map<string, AudioBuffer>());
  const tickRef = useRef<number | null>(null);

  useEffect(() => () => {
    job.current?.abort();
    const a = audition.current;
    a.token += 1;
    if (a.source) { try { a.source.stop(); } catch { /* already stopped */ } }
    if (a.ctx) void a.ctx.close().catch(() => undefined);
  }, []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => () => { if (out) URL.revokeObjectURL(out); }, [out]);

  /* An accidental drop anywhere outside the drop zone must never navigate
     the page away to the dropped file. */
  useEffect(() => {
    const stop = (e: DragEvent) => { e.preventDefault(); };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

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

  const pendingReport = useRef<Record<string, string | number> | null>(null);
  function reportNext(next: string, keep = false) {
    if (!pendingReport.current) return;
    const props = { ...pendingReport.current, next };
    if (!keep) pendingReport.current = null;
    navigator.sendBeacon('/api/_site/events', new Blob([JSON.stringify({ name: 'tool_job', path: '/', props })], {type:'application/json'}));
  }
  function track(name: string) {
    try {
      navigator.sendBeacon('/api/_site/events', new Blob([JSON.stringify({ name, path: '/', props: { path: '/' } })], { type: 'application/json' }));
    } catch { /* beacon is best-effort */ }
  }
  useEffect(() => {
    const leave = () => reportNext('leave');
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  async function take(next: File) {
    reportNext('another');
    stopAudition();
    const c = newJob();
    resume.current = null;
    setFile(next);
    setInfo(null);
    setSrc('');
    setOut('');
    setError(null);
    setClipped(false);
    setStage('read');
    setProgress(0);
    setPosition(0);
    setPlaying(false);
    setPlayError(false);
    setStrengthError(false);
    try {
      const facts = await inspectClip(next, plan);
      if (c.signal.aborted) return;
      setInfo(facts);
      setSrc(URL.createObjectURL(next));
      setClipped(facts.clipped);
      if (startedFor.current !== next) {
        startedFor.current = next;
        navigator.sendBeacon('/api/_site/events', new Blob([JSON.stringify({ name: 'tool_start', path: '/', props: { path: '/' } })], {type:'application/json'}));
      }
      if (usedFor.current !== next) {
        usedFor.current = next;
        navigator.sendBeacon('/api/_site/events', new Blob([JSON.stringify({ name: 'used_tool', path: '/', props: { path: '/' } })], {type:'application/json'}));
      }
    } catch (e) {
      if (!c.signal.aborted) setError(codeOf(e));
    } finally {
      if (!c.signal.aborted) setStage('idle');
    }
  }

  async function start() {
    if (!file) { setError('no-file'); choose.current?.focus(); return; }
    if (busy || error === 'too-long') return;
    if (!Number.isFinite(strength) || strength < 1 || strength > 5) {
      setStrengthError(true);
      return;
    }
    setStrengthError(false);
    if (!info || error) {
      setError(error ?? 'no-audio');
      return;
    }
    const c = newJob();
    reportNext('retry');
    stopAudition();
    const started = performance.now();
    const finishReport = (outcome: string, reason?: string) => {
      const extension = file.name.split('.').pop()?.toLowerCase();
      pendingReport.current = {outcome, ...(reason ? {reason} : {}), lane:'device', ms:Math.round(performance.now()-started), dur_s:Math.round(duration), fmt:['mp4','mov','webm','m4v'].includes(extension || '') ? extension! : 'other'};
    };
    const stopped = () => finishReport('stopped');
    c.signal.addEventListener('abort', stopped, {once:true});
    resume.current = { time: Math.min(position, duration), play: false };
    setOut('');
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
      }, c.signal, preview ? FREE_SECONDS : undefined);
      if (c.signal.aborted) return;
      setMode('cleaned');
      setClipped(result.clipped);
      setOut(URL.createObjectURL(result.blob));
      finishReport('ok');
      navigator.sendBeacon('/api/_site/events', new Blob([JSON.stringify({ name: 'result', path: '/', props: { path: '/', outcome: 'ok' } })], {type:'application/json'}));
    } catch (e) {
      if (c.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
      setError(codeOf(e));
      finishReport('error',codeOf(e));
    } finally {
      c.signal.removeEventListener('abort', stopped);
      if (!c.signal.aborted) setStage('idle');
    }
  }

  async function hearAgain() {
    reportNext('adjust');
    if (!file) return;
    if (!Number.isFinite(strength) || strength < 1 || strength > 5) {
      setStrengthError(true);
      return;
    }
    const c = newJob();
    stopAudition();
    setStage('process');
    setError(null);
    try {
      const heard = await previewClean(file, strength, position, 8, c.signal);
      if (c.signal.aborted) return;
      setClipped(heard.clipped || clipped);
      setMode('cleaned');
      setOut(heard.url);
    } catch (e) {
      if (!c.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError')) setError(codeOf(e));
    } finally {
      if (!c.signal.aborted) setStage('idle');
    }
  }

  function switchMode(next: 'original' | 'cleaned') {
    const v = player.current;
    if (next === mode || !v) return;
    resume.current = { time: Math.min(v.currentTime, duration), play: !v.paused };
    stopAudition();
    setPlayError(false);
    setMode(next);
  }

  /* The sound always plays through Web Audio (an AudioBufferSourceNode of
     the decoded track), so the result is audible even in browsers whose
     media element cannot decode the export's H.264/AAC. The muted <video>
     stays the picture; when it cannot start, the audio clock drives the
     playhead. A play that starts neither sound nor picture shows the
     retry error; the file, edits and last result stay as they were. */
  function stopAudition() {
    const a = audition.current;
    a.token += 1;
    a.video = false;
    if (tickRef.current !== null) { clearInterval(tickRef.current); tickRef.current = null; }
    if (a.source) {
      try { a.source.stop(); } catch { /* already stopped */ }
      try { a.source.disconnect(); } catch { /* not connected */ }
      a.source = null;
    }
  }

  function tickAudition(token: number, startedAt: number, fromPos: number) {
    if (tickRef.current !== null) clearInterval(tickRef.current);
    tickRef.current = window.setInterval(() => {
      const a = audition.current;
      if (token !== a.token) { if (tickRef.current !== null) clearInterval(tickRef.current); tickRef.current = null; return; }
      const v = player.current;
      if (v && !v.paused) return; // the video element keeps its own clock
      const at = Math.min(duration, fromPos + (a.ctx ? a.ctx.currentTime - startedAt : 0));
      setPosition(at);
    }, 200);
  }

  function finishPlayback(at: number) {
    stopAudition();
    player.current?.pause();
    setPosition(Math.min(duration || at, at));
    setPlaying(false);
  }

  async function startAudition(from: number): Promise<boolean> {
    const f = file;
    if (!f || duration <= 0) return false;
    const cleaned = mode === 'cleaned';
    const win = Math.max(0, Math.min(Math.floor(from / AUDITION_SECONDS) * AUDITION_SECONDS, Math.max(0, duration - AUDITION_SECONDS)));
    const key = `${cleaned ? 'cleaned' : 'original'}:${win}:${cleaned ? strength : 0}:${f.name}:${f.size}`;
    let buffer = auditionCache.current.get(key);
    if (!buffer) {
      const c = newJob();
      try {
        const res = await auditionBuffer(f, strength, cleaned, win, AUDITION_SECONDS, c.signal);
        if (c.signal.aborted) return false;
        buffer = res.buffer;
        auditionCache.current.set(key, buffer);
        while (auditionCache.current.size > 8) {
          const oldest = auditionCache.current.keys().next().value;
          if (oldest === undefined) break;
          auditionCache.current.delete(oldest);
        }
      } catch {
        return false;
      }
    }
    const a = audition.current;
    if (!a.ctx) a.ctx = new AudioContext();
    try { await a.ctx.resume(); } catch { /* resume is best-effort */ }
    const token = ++a.token;
    if (tickRef.current !== null) { clearInterval(tickRef.current); tickRef.current = null; }
    const source = a.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(a.ctx.destination);
    const startedAt = a.ctx.currentTime;
    const offset = Math.min(Math.max(0, from - win), Math.max(0, buffer.duration - 0.02));
    source.onended = () => {
      if (token !== a.token) return;
      a.source = null;
      const elapsed = a.ctx ? a.ctx.currentTime - startedAt : 0;
      const at = win + offset + elapsed;
      if (at < duration - 0.25) {
        // The window ended before the clip did: chain the next one.
        const v = player.current;
        if (v && v.paused && !a.video) v.currentTime = Math.min(at, duration);
        void startAudition(at);
        return;
      }
      finishPlayback(at);
    };
    try { source.start(0, offset); } catch { return false; }
    a.source = source;
    tickAudition(token, startedAt, win + offset);
    return true;
  }

  async function play(v: HTMLVideoElement) {
    if (duration > 0 && v.currentTime >= duration - 0.04) v.currentTime = 0;
    const from = v.currentTime;
    stopAudition();
    v.muted = true; // the sound is the Web Audio audition below
    let videoStarted = true;
    const videoPlay = v.play().catch((e: DOMException) => {
      if (e.name === 'AbortError') return;
      videoStarted = false;
    });
    const audioOk = await startAudition(from);
    await videoPlay;
    audition.current.video = videoStarted;
    if (audioOk || videoStarted) setPlaying(true);
    else setPlayError(true);
  }

  const state = busy ? 'working' : error || strengthError ? 'error' : out ? 'success' : 'idle';
  const label = busy
    ? (stage === 'read' ? u.reading : stage === 'mux' ? u.packing : u.working)
    : canStart ? (error ? u.retry : u.removeWind) : u.chooseFirst;
  const strengthWord = u.strengthValues.split("|")[Math.min(Math.max(Math.round(strength) - 1, 0), 4)] ?? "";

  const [exampleBusy, setExampleBusy] = useState(false);
  const loadExample = async () => {
    setExampleBusy(true);
    try {
      const res = await fetch("/samples/trees-in-the-wind.webm");
      if (!res.ok) throw new Error("sample fetch failed");
      const blob = await res.blob();
      await take(new File([blob], "trees-in-the-wind.webm", { type: "video/webm" }));
    } catch {
      /* the drop zone stays as it was; the visitor picks their own file */
    } finally {
      setExampleBusy(false);
    }
  };

  return (
    <>
    <div className="bench capability-actions" id="wind-tool" data-tool="wind-clip-cleaner" data-capability="wind-clip-cleaner" data-operation="clean" data-state={state}>
      <div className="benchcol">
        <div
          className={'drop' + (file ? ' filled' : '') + (over ? ' over' : '')}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer?.files?.[0]; if (f) void take(f); }}
          onClick={(e) => { if ((e.target as HTMLElement).closest('.choose')) return; if (picker.current) picker.current.value = ''; picker.current?.click(); }}
        >
          <svg className="drop-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3v11m0-11-4 4m4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="4" y="14" width="16" height="7" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          <button type="button" className="choose" ref={choose} onClick={() => { if (picker.current) picker.current.value = ''; picker.current?.click(); }}>{file ? u.changeVideo : u.chooseVideo}</button>
          <input
            ref={picker}
            type="file"
            data-tool-input="source"
            accept="video/*,.mov,.mp4,.m4v"
            aria-label={u.chooseVideo}
            onChange={(e) => { const next = e.target.files?.[0]; if (next) void take(next); }}
          />
          {file
            ? <div className="file-facts"><strong className="file-name">{file.name}</strong>{info ? <span className="file-meta">{fileFacts(file, info.duration)}</span> : null}</div>
            : <p className="formats">{u.formats}</p>}
        </div>
        {error ? <p className="error" role="alert" data-error-kind={error} data-tool-output>{note}</p> : null}
        <div className="sample-row">
          <button type="button" className="text-btn" data-shipsite-example onClick={() => void loadExample()} aria-busy={exampleBusy}>{exampleBusy ? u.exampleLoading : u.exampleCta}</button>
          <p className="sample-credit" data-shipsite-example-credit>
            Sample clip: “Trees in the wind” by דוד שי,{' '}
            <a href="https://commons.wikimedia.org/wiki/File:Trees_in_the_wind.webm" target="_blank" rel="noopener">Wikimedia Commons</a>
            , CC BY-SA 4.0.
          </p>
        </div>
        {strengthError ? <p className="error" role="alert" data-tool-output>{u.strengthInvalid}</p> : null}
        <label className="strength">
          <span className="strength-name">{u.strength}</span>
          <span className="strength-steppers">
            <button type="button" aria-label={`Decrease ${u.strength}`} className="step" onClick={() => { setStrength((v) => Math.max(1, Math.min(5, Math.round(v) - 1))); stopAudition(); setOut(''); }}>−</button>
            <input
              type="number"
              data-tool-input="strength"
              min={1}
              max={5}
              step={1}
              value={Number.isFinite(strength) ? strength : ''}
              onChange={(e) => { const v = Number(e.target.value); setStrength(Number.isNaN(v) ? v : v); player.current?.pause(); stopAudition(); setOut(''); setStrengthError(Number.isFinite(v) && (v < 1 || v > 5)); }}
            />
            <button type="button" aria-label={`Increase ${u.strength}`} className="step" onClick={() => { setStrength((v) => Math.max(1, Math.min(5, Math.round(v) + 1))); stopAudition(); setOut(''); }}>+</button>
          </span>
          <output className="strength-word">{Number.isFinite(strength) && strength >= 1 && strength <= 5 ? `${Math.round(strength)} — ${strengthWord}` : strengthWord}</output>
        </label>
        <div className="action-row">
          <button
            type="button"
            className={ready ? 'btn-primary' : 'btn-primary notready'}
            data-tool-primary
            data-jtbd-action="clean"
            aria-disabled={!canStart}
            onClick={() => void start()}
          >{label}</button>
          {busy ? <button type="button" className="text-btn" onClick={cancel}>{u.cancel}</button> : null}
        </div>
        {busy ? (
          <div className="progress-block">
            <p role="status">{stage === 'read' ? u.reading : stage === 'mux' ? u.packing : u.cleaning}{eta > 0 ? ` — ${eta} ${u.secondsLeft}` : ''}</p>
            <div className="bar" role="progressbar" aria-label={u.working} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="bar-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <ol className="steps">
              {([['read', u.reading], ['process', u.cleaning], ['mux', u.packing]] as const).map(([key, text], i) => (
                <li key={key} data-state={stage === key ? 'now' : i < ['read', 'process', 'mux'].indexOf(stage) ? 'done' : 'wait'}>{text}</li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
      <div className="monitor" data-working={busy || undefined}>
        <div className="lane" data-lane="original">
          <span className="lane-tag">{u.monitorTagOriginal}</span>
          <svg className="lane-wave" viewBox="0 0 320 56" preserveAspectRatio="none" aria-hidden="true">
            <rect className="bar-a" x="6" y="26" width="6" height="20" rx="3" />
            <rect className="bar-b" x="24" y="16" width="6" height="32" rx="3" />
            <rect className="bar-a" x="42" y="22" width="6" height="26" rx="3" />
            <rect className="bar-b" x="60" y="10" width="6" height="38" rx="3" />
            <rect className="bar-a" x="78" y="18" width="6" height="30" rx="3" />
            <rect className="bar-b" x="96" y="24" width="6" height="24" rx="3" />
            <rect className="bar-a" x="114" y="12" width="6" height="36" rx="3" />
            <rect className="bar-b" x="132" y="20" width="6" height="28" rx="3" />
            <rect className="bar-a" x="150" y="16" width="6" height="32" rx="3" />
            <rect className="bar-b" x="168" y="26" width="6" height="22" rx="3" />
            <rect className="bar-a" x="186" y="14" width="6" height="34" rx="3" />
            <rect className="bar-b" x="204" y="22" width="6" height="26" rx="3" />
            <rect className="bar-a" x="222" y="18" width="6" height="30" rx="3" />
            <rect className="bar-b" x="240" y="12" width="6" height="36" rx="3" />
            <rect className="bar-a" x="258" y="24" width="6" height="24" rx="3" />
            <rect className="bar-b" x="276" y="18" width="6" height="30" rx="3" />
            <rect className="bar-a" x="294" y="22" width="6" height="26" rx="3" />
            <line className="playhead" x1={12 + (duration > 0 ? position / duration : 0) * 296} y1="2" x2={12 + (duration > 0 ? position / duration : 0) * 296} y2="54" />
          </svg>
        </div>
        <div className="lane" data-lane="cleaned" data-muted={mode === 'cleaned' && playing ? undefined : 'true'}>
          <span className="lane-tag">{u.monitorTagCleaned}</span>
          <svg className="lane-wave" viewBox="0 0 320 56" preserveAspectRatio="none" aria-hidden="true">
            <rect className="bar-a" x="6" y="30" width="6" height="16" rx="3" />
            <rect className="bar-b" x="24" y="22" width="6" height="26" rx="3" />
            <rect className="bar-a" x="42" y="26" width="6" height="22" rx="3" />
            <rect className="bar-b" x="60" y="16" width="6" height="32" rx="3" />
            <rect className="bar-a" x="78" y="24" width="6" height="24" rx="3" />
            <rect className="bar-b" x="96" y="28" width="6" height="20" rx="3" />
            <rect className="bar-a" x="114" y="18" width="6" height="30" rx="3" />
            <rect className="bar-b" x="132" y="24" width="6" height="24" rx="3" />
            <rect className="bar-a" x="150" y="22" width="6" height="26" rx="3" />
            <rect className="bar-b" x="168" y="30" width="6" height="18" rx="3" />
            <rect className="bar-a" x="186" y="20" width="6" height="28" rx="3" />
            <rect className="bar-b" x="204" y="26" width="6" height="22" rx="3" />
            <rect className="bar-a" x="222" y="24" width="6" height="24" rx="3" />
            <rect className="bar-b" x="240" y="18" width="6" height="30" rx="3" />
            <rect className="bar-a" x="258" y="28" width="6" height="20" rx="3" />
            <rect className="bar-b" x="276" y="24" width="6" height="24" rx="3" />
            <rect className="bar-a" x="294" y="26" width="6" height="22" rx="3" />
            <line className="playhead" x1={12 + (duration > 0 ? position / duration : 0) * 296} y1="2" x2={12 + (duration > 0 ? position / duration : 0) * 296} y2="54" />
          </svg>
        </div>
        {busy ? <p className="monitor-hint" role="status">{u.working}</p> : null}
        {out ? (
          <div className="result" data-tool-output data-state="success">
            <video
              key={mode}
              preload="auto"
              ref={player}
              playsInline
              src={mode === 'cleaned' ? out : src}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                const r = resume.current;
                resume.current = null;
                if (r) {
                  const target = Math.min(r.time, duration || v.duration);
                  if (Math.abs(v.currentTime - target) > 0.04) v.currentTime = target;
                  if (r.play) play(v);
                }
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (preview && v.currentTime > duration) { v.pause(); v.currentTime = duration; }
                setPosition(Math.min(duration || v.duration, v.currentTime));
              }}
              onPlay={() => { reportNext('play'); setPlaying(true); }}
              onPause={() => setPlaying(false)}
              onEnded={() => { stopAudition(); setPlaying(false); }}
            />
            <div className="playrow">
              <button type="button" className="play" aria-label={playing ? u.pause : u.play} aria-pressed={playing} onClick={() => { const v = player.current; if (!v) return; if (v.paused) void play(v); else { v.pause(); stopAudition(); setPlaying(false); } }}>
                {playing
                  ? <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                  : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>}
              </button>
              <div className="hear" role="radiogroup" aria-label={u.compare}>
                {(['original', 'cleaned'] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={mode === m} data-mode={m} className={'hear-btn' + (mode === m ? ' on' : '')} onClick={() => switchMode(m)}>
                    {m === 'original' ? u.monitorTagOriginal : u.monitorTagCleaned}
                  </button>
                ))}
              </div>
              <label className="seek">
                <span className="visually-hidden">{u.positionLabel}</span>
                <input
                  type="range"
                  aria-label={u.positionLabel}
                  min={0}
                  max={Math.max(duration, 0.1)}
                  step="0.1"
                  value={Math.min(position, duration || 0)}
                  onChange={(e) => { const v = player.current; stopAudition(); if (v) { v.pause(); v.currentTime = Number(e.target.value); } setPosition(Number(e.target.value)); }}
                />
                <output className="clock">{clock(position)}</output>
              </label>
            </div>
            <p className="done" role="status">{preview ? u.previewReady : u.doneNote}</p>
            <div className="result-actions">
              <a className="btn-primary export" data-tool-primary data-shipsite-export href={out} download={file ? file.name.replace(/\.[^.]+$/, '') + '-clean.mp4' : 'clean.mp4'} onClick={() => { reportNext('download', true); track('download'); track('export'); }}>{u.exportVideo}</a>
              <button type="button" className="text-btn" onClick={() => void hearAgain()}>{u.hearAgain}</button>
            </div>
            <p className="small">{u.windMayRemain}</p>
          </div>
        ) : null}
        {clipped && !busy ? <p className="warn">{u.clippingWarn}</p> : null}
        {playError ? <p className="error" role="alert">{u.retryFailed}</p> : null}
      </div>
    </div>
    <div className="tool-notes">
      {preview ? (
            <p className="small note-pro">
              {u.longClipNotice}{' '}
              <a href="/pricing/" target="_blank" rel="noopener" onClick={() => track('checkout_open')}>{u.trustPricingLink}</a>.
            </p>
          ) : null}
      <p className="privacy">{u.freeExportNote}</p>
      {preview
        ? <p className="privacy trust">
            {u.trustCheckout}
            <a href="/pricing/" target="_blank" rel="noopener" onClick={() => track('checkout_open')}>{u.trustPricingLink}</a>
            {u.trustPrivacyLead}
            <a href="/privacy/">{u.trustPrivacyLink}</a>
            {u.trustEnd}
          </p>
        : null}
    </div>
    </>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import type { UiStrings } from '../../lib/ui-strings';
import {
  FREE_SECONDS,
  inspectClip,
  previewClean,
  processClip,
  type ClipInfo,
  type PlanId,
  type WindErrorCode,
} from '../../lib/wind-engine';
import { OfferCard, type PaywallOffer } from '../Paywall';
import { trackEvent } from '../../lib/analytics';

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

export function WindTool({ u, plan = 'free' }: { u: UiStrings; plan?: PlanId }) {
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
  const [playError, setPlayError] = useState(false);
  const [over, setOver] = useState(false);
  const [more, setMore] = useState(false);
  const [strength, setStrength] = useState(30);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [clipped, setClipped] = useState(false);
  const resume = useRef<{ time: number; play: boolean } | null>(null);

  useEffect(() => () => { job.current?.abort(); }, []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => () => { if (out) URL.revokeObjectURL(out); }, [out]);

  const preview = !!info && info.duration > FREE_SECONDS && plan === 'free';
  const editorOffer: PaywallOffer = { id: 'editor', tierId: 'editor', button: u.offerButton, terms: u.priceTerms, href: '/api/pay/checkout?plan=editor' };
  const studioOffer: PaywallOffer = { id: 'studio', tierId: 'studio', button: u.offerStudioLine, terms: null, href: '/api/pay/checkout?plan=studio' };
  const duration = info ? (preview ? FREE_SECONDS : info.duration) : 0;
  const busy = stage !== 'idle';
  const [waitNotice, setWaitNotice] = useState(false);
  useEffect(() => {
    setWaitNotice(false);
    if (!busy) return;
    const timer = window.setTimeout(() => setWaitNotice(true), 15000);
    return () => window.clearTimeout(timer);
  }, [busy]);
  useEffect(() => { if (waitNotice) trackEvent('paywall_shown', { moment: 'wait', offer_id: 'editor' }); }, [waitNotice]);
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
  function reportNext(next: string) {
    if (!pendingReport.current) return;
    const props = { ...pendingReport.current, next };
    pendingReport.current = null;
    navigator.sendBeacon('/api/_site/events', new Blob([JSON.stringify({ name: 'tool_job', path: '/', props })], {type:'application/json'}));
  }
  useEffect(() => {
    const leave = () => reportNext('leave');
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);
  async function take(next: File) {
    reportNext('another');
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
    setMore(false);
    setStrength(30);
    try {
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
      setError(error ?? 'no-audio');
      return;
    }
    const c = newJob();
    reportNext('retry');
    trackEvent('tool_start', { lane: 'device', dur_s: Math.round(duration), preview });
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
      }, c.signal);
      if (c.signal.aborted) return;
      setMode('cleaned');
      setClipped(result.clipped);
      setOut(URL.createObjectURL(result.blob));
      finishReport('ok');
      trackEvent('result', { dur_s: Math.round(duration), ms: Math.round(performance.now() - started) });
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
    const c = newJob();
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
    setPlayError(false);
    setMode(next);
  }

  function play(v: HTMLVideoElement) {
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
        <button type="button" className="choose" ref={choose} onClick={() => picker.current?.click()}>{file ? u.changeVideo : u.chooseVideo}</button>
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
      {preview ? (
        <>
          <p className="small">{u.previewHint}</p>
          <OfferCard
            moment="limit"
            offer={editorOffer}
            title={u.offerTitleLimit}
            bullets={[u.offerBulletUpload, u.offerBulletAllowance]}
            workaround={u.offerWorkaroundFree}
            compare={{ offer: studioOffer }}
          />
        </>
      ) : null}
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
            onChange={(e) => { setStrength(Number(e.target.value)); player.current?.pause(); setOut(''); }}
          />
          <span className="small">{u.moreBody}</span>
        </label>
      ) : null}
      {busy ? (
        <div className="progress-block">
          <p role="status">{stage === 'read' ? u.reading : stage === 'mux' ? u.packing : u.cleaning}{eta > 0 ? ` — ${eta} ${u.secondsLeft}` : ''}</p>
          <progress aria-label={u.working} max={1} value={stage === 'read' && progress === 0 ? undefined : progress} />
          {busy && !error && waitNotice ? (
            <aside data-shipsite-wait-offer="waitlist">
              <p>{u.longClipNotice}</p>
              <a
                className="primary"
                href={editorOffer.href}
                data-shipsite-cta
                data-shipsite-moment="wait"
                data-shipsite-offer={editorOffer.id}
                data-shipsite-checkout=""
                data-product={editorOffer.tierId}
                onClick={() => trackEvent('cta_click', { moment: 'wait', offer_id: editorOffer.id })}
              >{editorOffer.button}</a>
              <button type="button" className="text-btn" onClick={() => setWaitNotice(false)}>{u.notNow}</button>
            </aside>
          ) : null}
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
            onEnded={() => setPlaying(false)}
          />
          <div className="listen-panel">
            <p className="done" role="status">{preview ? u.previewReady : u.doneNote}</p>
            <div className="hear" role="radiogroup" aria-label={u.compare}>
              {(['original', 'cleaned'] as const).map((v) => (
                <label key={v}><input type="radio" name="preview-track" checked={mode === v} onChange={() => switchMode(v)} />{v === 'original' ? u.original : u.cleaned}</label>
              ))}
            </div>
            <div className="player-row">
              <button type="button" className="play" aria-label={playing ? u.pause : u.play} onClick={() => { const v = player.current; if (v) v.paused ? play(v) : v.pause(); }}>{playing ? u.pause : u.play}</button>
              <label>
                <span>{u.seek} <output>{clock(position)} / {clock(duration)}</output></span>
                <input type="range" min={0} max={duration || 0} step={0.01} value={position} onChange={(e) => { const t = Number(e.target.value); if (player.current) player.current.currentTime = t; setPosition(t); }} />
              </label>
            </div>
            {playError ? <p role="alert">{u.playbackUnsupported}</p> : null}
            {!preview ? <a className="primary download" href={out} onClick={() => reportNext('download')} download={(file?.name.replace(/\.[^.]+$/, '') || 'video') + '-wind-cleaned.mp4'}>{u.download}</a> : null}
            {out && !busy ? <button type="button" className="text-btn" onClick={() => void hearAgain()}>{u.listenAgain}</button> : null}
            <p className="small">{u.windMayRemain}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

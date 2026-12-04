'use client';

import { useRef, useState } from 'react';
import type { UiStrings } from '../../lib/ui-strings';
import { FREE_SECONDS, clock, fileFacts, inspectClip, processClip, type ClipInfo, type WindError } from '../../lib/wind-engine';

type Stage = 'reading' | 'cleaning' | 'packing';
type ErrorKind = 'empty' | 'corrupt' | 'plan' | 'retry';

function messageFor(code: WindError['code'], u: UiStrings): string {
  if (code === 'no-audio') return u.noAudio;
  if (code === 'unsupported') return u.unsupported;
  if (code === 'corrupt' || code === 'empty') return u.corrupt;
  if (code === 'plan') return u.tooLongFree;
  return u.retryFailed;
}

function kindOf(code: WindError['code']): ErrorKind {
  if (code === 'plan') return 'plan';
  if (code === 'retry' || code === 'cancelled') return 'retry';
  if (code === 'empty') return 'empty';
  return 'corrupt';
}

export function WindTool({ u }: { u: UiStrings }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [facts, setFacts] = useState<ClipInfo | null>(null);
  const [meta, setMeta] = useState('');
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<{ kind: ErrorKind; text: string } | null>(null);
  const [warn, setWarn] = useState('');
  const [overLimit, setOverLimit] = useState(false);
  const [sourceUrl, setSourceUrl] = useState('');
  const [cleanedUrl, setCleanedUrl] = useState('');
  const [hear, setHear] = useState<'original' | 'cleaned'>('cleaned');
  const [playing, setPlaying] = useState(false);
  const [strength, setStrength] = useState(0.4);
  const [more, setMore] = useState(false);
  const [doneNote, setDoneNote] = useState('');

  function remember(url: string) {
    urls.current.push(url);
    return url;
  }

  function resetResult() {
    setCleanedUrl('');
    setDoneNote('');
    setPlaying(false);
    setHear('cleaned');
  }

  async function take(next: File | null) {
    abortRef.current?.abort();
    setFile(next);
    setFacts(null);
    setMeta('');
    setError(null);
    setWarn('');
    setOverLimit(false);
    setSourceUrl('');
    resetResult();
    setBusy(false);
    setStage(null);
    if (!next) return;
    setReading(true);
    try {
      const info = await inspectClip(next);
      setFacts(info);
      setMeta(fileFacts(next, info.duration));
      setSourceUrl(remember(URL.createObjectURL(next)));
      if (info.duration > FREE_SECONDS) setOverLimit(true);
      if (info.clipping) setWarn(u.clippingWarn);
      else if (info.windShare > 0.72) setWarn(u.heavyWind);
    } catch (err) {
      const wind = err as WindError;
      setError({ kind: kindOf(wind.code ?? 'corrupt'), text: messageFor(wind.code ?? 'corrupt', u) });
    } finally {
      setReading(false);
    }
  }

  async function start() {
    if (!file) {
      inputRef.current?.focus();
      return;
    }
    if (overLimit) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setDoneNote('');
    setProgress(0.04);
    setStage('reading');
    try {
      setStage('cleaning');
      const result = await processClip(file, strength, (ratio) => {
        setProgress(Math.max(0.08, Math.min(0.92, ratio)));
        setStage(ratio > 0.86 ? 'packing' : 'cleaning');
      }, controller.signal);
      setStage('packing');
      setProgress(1);
      setCleanedUrl(remember(URL.createObjectURL(new Blob([result.bytes.buffer as ArrayBuffer], { type: 'video/mp4' }))));
      setDoneNote(u.doneNote);
      setHear('cleaned');
    } catch (err) {
      const wind = err as WindError;
      if (wind.code !== 'cancelled') setError({ kind: kindOf(wind.code ?? 'retry'), text: messageFor(wind.code ?? 'retry', u) });
    } finally {
      setBusy(false);
      setStage(null);
    }
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  }

  const shown = hear === 'cleaned' && cleanedUrl ? cleanedUrl : sourceUrl;
  const ready = Boolean(file) && !reading && !busy && !overLimit && !error;

  return (
    <div className="tool" id="tool" data-tool="wind-interview-cleanup" data-capability="wind-interview-cleanup" data-operation="clean">
      <div className={`drop${file ? ' filled' : ''}`}>
        <svg className="wave" viewBox="0 0 420 48" aria-hidden="true">
          <path d="M0 28 C 30 8, 50 40, 80 24 S 130 6, 160 26 210 42, 250 22 310 8, 350 28 390 40, 420 20" />
        </svg>
        <button type="button" className="choose" onClick={() => inputRef.current?.click()}>{u.chooseVideo}</button>
        <input
          ref={inputRef}
          data-tool-input="video"
          type="file"
          accept="video/mp4,video/quicktime,video/*"
          aria-label={u.chooseVideo}
          onChange={(event) => void take(event.target.files?.[0] ?? null)}
        />
        <p className="formats">{u.formats}</p>
      </div>

      {file ? (
        <div className="file-row">
          <p className="file-name">{file.name}</p>
          {meta ? <p className="file-meta">{meta}</p> : null}
          <button type="button" className="text-btn" onClick={() => { setFile(null); void take(null); if (inputRef.current) inputRef.current.value = ''; }}>{u.changeClip}</button>
        </div>
      ) : null}
      {reading ? <p className="stage" role="status">{u.reading}</p> : null}
      {warn ? <p className="warn" role="status">{warn}</p> : null}
      {error ? (
        <p className="error" role="alert" data-error-kind={error.kind}>
          {error.text}{' '}
          {error.kind === 'retry' ? <button type="button" className="text-btn" onClick={() => void start()}>{u.retry}</button> : null}
        </p>
      ) : null}
      {overLimit ? (
        <div className="offer" data-shipsite-paywall data-shipsite-moment="limit">
          <p>{u.tooLongFree}</p>
          <a className="primary" href="/pricing/">{u.seePlans}</a>
        </div>
      ) : null}

      <button
        type="button"
        className="primary"
        data-tool-primary
        aria-disabled={ready ? undefined : 'true'}
        onClick={() => { if (ready) void start(); else inputRef.current?.focus(); }}
      >
        {busy ? u.working : ready ? u.removeWind : u.chooseFirst}
      </button>

      {busy && stage ? (
        <div className="progress-block">
          <p className="stage" role="status">{stage === 'reading' ? u.reading : stage === 'cleaning' ? u.cleaning : u.packing}</p>
          <div className="bar-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span className="bar" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <ol className="steps">
            <li data-state={stage === 'reading' ? 'now' : 'done'}>{u.reading}</li>
            <li data-state={stage === 'cleaning' ? 'now' : stage === 'packing' ? 'done' : 'wait'}>{u.cleaning}</li>
            <li data-state={stage === 'packing' ? 'now' : 'wait'}>{u.packing}</li>
          </ol>
          <button type="button" className="text-btn" onClick={() => abortRef.current?.abort()}>{u.cancel}</button>
        </div>
      ) : null}

      {cleanedUrl ? (
        <div className="result" data-tool-output>
          <p className="done" role="status">{doneNote}</p>
          {facts ? <p className="file-meta">{clock(facts.duration)} · {u.samePosition}</p> : null}
          <div className="hear" role="group" aria-label={u.compare}>
            <button type="button" aria-pressed={hear === 'original'} onClick={() => setHear('original')}>{u.original}</button>
            <button type="button" aria-pressed={hear === 'cleaned'} onClick={() => setHear('cleaned')}>{u.cleaned}</button>
          </div>
          <video
            ref={videoRef}
            src={shown}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
          <div className="player-row">
            <button type="button" className="play" aria-label={playing ? u.pause : u.play} onClick={togglePlay}>{playing ? u.pause : u.play}</button>
            <input
              type="range"
              min={0}
              max={1000}
              defaultValue={0}
              aria-label={u.seek}
              onChange={(event) => {
                const video = videoRef.current;
                if (video && Number.isFinite(video.duration)) video.currentTime = (Number(event.target.value) / 1000) * video.duration;
              }}
            />
          </div>
          <p className="small">{u.windMayRemain}</p>
          <label className="strength">
            <span>{u.strength} <output>{Math.round(strength * 100)}</output></span>
            <input
              data-tool-input="strength"
              type="range"
              min={0}
              max={100}
              value={Math.round(strength * 100)}
              aria-valuetext={String(Math.round(strength * 100))}
              onChange={(event) => { setStrength(Number(event.target.value) / 100); resetResult(); }}
            />
          </label>
          <a className="primary download" href={cleanedUrl} download="cleaned.mp4">{u.download}</a>
        </div>
      ) : null}

      <button type="button" className="text-btn" aria-expanded={more} onClick={() => setMore((open) => !open)}>{u.moreOptions}</button>
      {more ? <p className="small">{u.moreBody}</p> : null}
    </div>
  );
}

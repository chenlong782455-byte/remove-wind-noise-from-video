// Local wind cleanup. The approved method is a gentle high-pass on the first
// usable audio track, run on the visitor's device, then a remux that copies
// the video stream and writes the cleaned audio back in sync. No model, no
// upload. The tool calls inspectClip, previewClean and processClip.

import {
  ALL_FORMATS,
  AudioSample,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  canEncodeAudio,
  AudioSampleSink,
  type AudioSample as AudioSampleType,
} from "mediabunny";
import { registerAacEncoder as registerAacEncoderPkg } from "./aac-encoder.mjs";

let encoderReady: Promise<void> | null = null;

/** Browsers without a native AAC encoder still package the cleaned track. */
export function ensureAudioEncoder(): Promise<void> {
  if (!encoderReady) {
    const ready = canEncodeAudio("aac").then(async (ok) => {
      if (!ok) {
        registerAacEncoderPkg();
      }
    });
    encoderReady = ready;
  }
  return encoderReady;
}

export const FREE_SECONDS = 3 * 60;
export const PRO_SECONDS = 10 * 60;
export const STUDIO_SECONDS = 60 * 60;
export const MAX_SECONDS = STUDIO_SECONDS;

/** The file-size half of the pricing contract, in bytes. */
export const FREE_BYTES = 100 * 1024 * 1024;
export const PRO_BYTES = 500 * 1024 * 1024;
export const STUDIO_BYTES = 2 * 1024 * 1024 * 1024;

export function planLimitBytes(plan: PlanId): number {
  if (plan === "studio") return STUDIO_BYTES;
  if (plan === "pro") return PRO_BYTES;
  return FREE_BYTES;
}

export type PlanId = "free" | "pro" | "studio";

export function planLimitSeconds(plan: PlanId): number {
  if (plan === "studio") return STUDIO_SECONDS;
  if (plan === "pro") return PRO_SECONDS;
  return FREE_SECONDS;
}

export type WindErrorCode =
  | "no-file"
  | "no-audio"
  | "unsupported"
  | "corrupt"
  | "too-long"
  | "too-big"
  | "failed";

export class WindError extends Error {
  constructor(public code: WindErrorCode, message?: string) {
    super(message ?? code);
    this.name = "WindError";
  }
}

export type ClipInfo = {
  fileName: string;
  bytes: number;
  duration: number;
  hasVideo: boolean;
  hasAudio: boolean;
  audioCodec: string | null;
  videoCodec: string | null;
  sampleRate: number;
  channels: number;
  clipped: boolean;
};

export type ProgressFn = (done: number, total: number, stage: "read" | "process" | "mux") => void;

export type ProcessResult = {
  blob: Blob;
  fileName: string;
  duration: number;
  clipped: boolean;
  mime: string;
};

const CHUNK = 65536;

function cutoffFor(strength: number): number {
  const s = Math.min(5, Math.max(1, strength));
  return 80 + ((s - 1) / 4) * 240;
}

function highpassCoeffs(cutoff: number, sampleRate: number): { b0: number; b1: number; b2: number; a1: number; a2: number } {
  const w0 = (2 * Math.PI * cutoff) / sampleRate;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const q = 0.707;
  const alpha = sin / (2 * q);
  const b0 = (1 + cos) / 2;
  const b1 = -(1 + cos);
  const b2 = (1 + cos) / 2;
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

type Biquad = ReturnType<typeof highpassCoeffs> & { x1: number; x2: number; y1: number; y2: number };

function step(state: Biquad, x: number): number {
  const y = state.b0 * x + state.b1 * state.x1 + state.b2 * state.x2 - state.a1 * state.y1 - state.a2 * state.y2;
  state.x2 = state.x1;
  state.x1 = x;
  state.y2 = state.y1;
  state.y1 = y;
  return y;
}

function rms(data: Float32Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
  return Math.sqrt(sum / data.length);
}

/** True when peaks sit against full scale, the warning the page shows. */
export function looksClipped(data: Float32Array): boolean {
  let peaks = 0;
  const stepN = Math.max(1, Math.floor(data.length / 200000));
  for (let i = 0; i < data.length; i += stepN) if (Math.abs(data[i]) > 0.985) peaks++;
  return peaks > 8;
}

function applyHighpass(buffer: AudioBuffer, strength: number): { cleaned: AudioBuffer; clipped: boolean } {
  const rate = buffer.sampleRate;
  const coeffs = highpassCoeffs(cutoffFor(strength), rate);
  const cleaned = new AudioBuffer({ length: buffer.length, numberOfChannels: buffer.numberOfChannels, sampleRate: rate });
  let clipped = false;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = cleaned.getChannelData(c);
    const state: Biquad = { ...coeffs, x1: 0, x2: 0, y1: 0, y2: 0 };
    for (let i = 0; i < src.length; i++) dst[i] = step(state, src[i]);
    const before = rms(src);
    const after = rms(dst);
    if (after > 1e-6 && before > 1e-6) {
      const gain = Math.min(before / after, 8);
      for (let i = 0; i < dst.length; i++) dst[i] *= gain;
    }
    let peak = 0;
    for (let i = 0; i < dst.length; i++) peak = Math.max(peak, Math.abs(dst[i]));
    if (peak > 0.98) {
      const trim = 0.98 / peak;
      for (let i = 0; i < dst.length; i++) dst[i] *= trim;
    }
    if (looksClipped(src)) clipped = true;
  }
  return { cleaned, clipped };
}

async function openInput(file: File): Promise<{ input: Input; duration: number; videoCodec: string | null; audioCodec: string | null; sampleRate: number; channels: number }> {
  let input: Input;
  try {
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  } catch {
    throw new WindError("unsupported");
  }
  let duration = 0;
  try {
    duration = await input.computeDuration();
  } catch {
    throw new WindError("corrupt");
  }
  if (!Number.isFinite(duration) || duration <= 0) throw new WindError("corrupt");
  let videoCodec: string | null = null;
  let audioCodec: string | null = null;
  let sampleRate = 48000;
  let channels = 2;
  try {
    const video = await input.getPrimaryVideoTrack();
    if (video) videoCodec = video.codec ?? null;
    const audio = await input.getPrimaryAudioTrack();
    if (audio) {
      audioCodec = audio.codec ?? null;
      sampleRate = audio.sampleRate || 48000;
      channels = audio.numberOfChannels || 2;
    }
  } catch {
    throw new WindError("corrupt");
  }
  return { input, duration, videoCodec, audioCodec, sampleRate, channels };
}

export async function inspectClip(file: File | null, plan: PlanId = "free"): Promise<ClipInfo> {
  if (!file) throw new WindError("no-file");
  if (file.size === 0) throw new WindError("corrupt");
  if (file.size > planLimitBytes(plan)) throw new WindError("too-big");
  const opened = await openInput(file);
  opened.input.dispose();
  if (!opened.audioCodec) throw new WindError("no-audio");
  return {
    fileName: file.name,
    bytes: file.size,
    duration: opened.duration,
    hasVideo: Boolean(opened.videoCodec),
    hasAudio: true,
    audioCodec: opened.audioCodec,
    videoCodec: opened.videoCodec,
    sampleRate: opened.sampleRate,
    channels: opened.channels,
    clipped: false,
  };
}

/** Cleaned (or raw) audio for one stretch of the clip, decoded on device.
 *  The audition player feeds the returned buffer straight into Web Audio,
 *  so it never depends on the media element's codec support. */
export async function auditionBuffer(file: File, strength: number, cleaned: boolean, startSeconds: number, seconds: number, signal?: AbortSignal): Promise<{ buffer: AudioBuffer; clipped: boolean }> {
  const opened = await openInput(file);
  try {
    const audio = await opened.input.getPrimaryAudioTrack();
    if (!audio) throw new WindError("no-audio");
    const sink = new AudioSampleSink(audio);
    const start = Math.max(0, Math.min(startSeconds, Math.max(0, opened.duration - 0.5)));
    const end = Math.min(opened.duration, start + seconds);
    const ctx = new AudioContext();
    const parts: AudioBuffer[] = [];
    let clipped = false;
    for await (const sample of sink.samples(start, end)) {
      if (signal?.aborted) { sample.close(); throw new DOMException("aborted", "AbortError"); }
      const raw = sample.toAudioBuffer();
      const shaped = cleaned ? applyHighpass(raw, strength) : { cleaned: raw, clipped: false };
      if (shaped.clipped) clipped = true;
      parts.push(shaped.cleaned);
      sample.close();
    }
    const total = parts.reduce((n, p) => n + p.length, 0);
    if (total === 0) throw new WindError("no-audio");
    const merged = ctx.createBuffer(parts[0].numberOfChannels, total, parts[0].sampleRate);
    let offset = 0;
    for (const part of parts) {
      for (let c = 0; c < merged.numberOfChannels; c++) merged.getChannelData(c).set(part.getChannelData(Math.min(c, part.numberOfChannels - 1)), offset);
      offset += part.length;
    }
    await ctx.close();
    return { buffer: merged, clipped };
  } finally {
    opened.input.dispose();
  }
}

/** A short cleaned excerpt for the same-position comparison, never an upload. */
export async function previewClean(file: File, strength: number, startSeconds: number, seconds = 8, signal?: AbortSignal): Promise<{ url: string; clipped: boolean }> {
  const { buffer, clipped } = await auditionBuffer(file, strength, true, startSeconds, seconds, signal);
  const wav = audioBufferToWav(buffer);
  return { url: URL.createObjectURL(new Blob([wav], { type: "audio/wav" })), clipped };
}

function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const channels = buffer.numberOfChannels;
  const rate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPer = 2;
  const block = channels * bytesPer;
  const dataBytes = frames * block;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);
  const write = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * block, true);
  view.setUint16(32, block, true);
  view.setUint16(34, bytesPer * 8, true);
  write(36, "data");
  view.setUint32(40, dataBytes, true);
  const channelData = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let p = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, channelData[c][i]));
      view.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      p += 2;
    }
  }
  return out;
}

function baseName(name: string): string {
  const dot = name.lastIndexOf(".");
  return (dot > 0 ? name.slice(0, dot) : name) || "video";
}

/**
 * Clean the whole clip and export a synced MP4: the video stream is copied,
 * the audio is re-encoded after the high-pass. The file never leaves the device.
 */
export async function processClip(file: File, strength: number, plan: PlanId, onProgress: ProgressFn, signal?: AbortSignal, maxSeconds?: number): Promise<ProcessResult> {
  if (!file) throw new WindError("no-file");
  await ensureAudioEncoder();
  const info = await inspectClip(file, plan);
  // A capped run is the free plan's first-minute preview the button promises:
  // trim instead of refusing. Without a cap the whole-clip limit still applies.
  const cap = maxSeconds !== undefined ? Math.min(maxSeconds, info.duration) : null;
  if (cap === null && info.duration > planLimitSeconds(plan) + 0.05) throw new WindError("too-long");
  onProgress(0, 1, "read");

  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  let clipped = info.clipped;
  let lastStage: "read" | "process" | "mux" = "read";

  const conversion = await Conversion.init({
    input,
    output,
    trim: cap !== null ? { start: 0, end: cap } : undefined,
    audio: {
      codec: "aac",
      forceTranscode: true,
      process: (sample: AudioSampleType) => {
        if (signal?.aborted) throw new DOMException("aborted", "AbortError");
        const raw = sample.toAudioBuffer();
        const { cleaned, clipped: hit } = applyHighpass(raw, strength);
        if (hit) clipped = true;
        const next = AudioSample.fromAudioBuffer(cleaned, sample.timestamp);
        sample.close();
        return next.length === 1 ? next[0] : next;
      },
    },
  });

  if (!conversion.isValid) {
    conversion.cancel();
    input.dispose();
    throw new WindError("unsupported");
  }

  conversion.onProgress = (p: number) => {
    if (signal?.aborted) { conversion.cancel(); return; }
    const stage: "read" | "process" | "mux" = p < 0.15 ? "read" : p < 0.9 ? "process" : "mux";
    lastStage = stage;
    onProgress(Math.min(0.99, p), 1, stage);
  };

  try {
    await conversion.execute();
  } catch (err) {
    conversion.cancel();
    input.dispose();
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) throw err;
    throw new WindError("failed");
  }

  const buffer = output.target.buffer;
  input.dispose();
  if (!buffer || buffer.byteLength < 32) throw new WindError("failed");
  const finalized = await new Promise<ArrayBuffer>((resolve,reject) => {
    const worker = new Worker('/remux-worker.js');
    const close = () => { worker.terminate(); signal?.removeEventListener('abort', abort); };
    const abort = () => { close(); reject(new DOMException('aborted','AbortError')); };
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort',abort,{once:true});
    worker.onerror = () => { close(); reject(new WindError('failed')); };
    worker.onmessage = ({data}) => { close(); if(data instanceof ArrayBuffer && data.byteLength>32) resolve(data); else reject(new WindError('failed')); };
    worker.postMessage(buffer,[buffer]);
  });
  onProgress(1, 1, lastStage === "read" ? "mux" : lastStage);
  const bytes = new Uint8Array(finalized);
  return {
    blob: new Blob([bytes], { type: "video/mp4" }),
    fileName: `${baseName(file.name)}-wind-cleaned.mp4`,
    duration: info.duration,
    clipped,
    mime: "video/mp4",
  };
}

export const engineInternals = { CHUNK, cutoffFor, applyHighpass, audioBufferToWav };

// Browser-side wind reduction. The picture stays in its original stream when the
// browser can copy it; only the audio is rewritten, with a gentle high-pass.

import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioSample,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
} from "mediabunny";

export const FREE_SECONDS = 60;

export type ClipInfo = {
  duration: number;
  hasAudio: boolean;
  hasVideo: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  canCopyVideo: boolean;
  sampleRate: number;
  clipping: boolean;
  windShare: number;
};

export type WindError = Error & { code: "no-audio" | "unsupported" | "corrupt" | "empty" | "plan" | "cancelled" | "retry" };

function fail(code: WindError["code"], message: string): WindError {
  const error = new Error(message) as WindError;
  error.code = code;
  return error;
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function sizeOf(file: Blob): string {
  const mb = file.size / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}

export function fileFacts(file: Blob, seconds: number): string {
  return `${clock(seconds)} · ${sizeOf(file)}`;
}

async function openInput(file: Blob) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const duration = await input.computeDuration();
    const audio = await input.getPrimaryAudioTrack();
    const video = await input.getPrimaryVideoTrack();
    return { input, duration, audio, video };
  } catch (error) {
    input.dispose();
    throw fail("corrupt", error instanceof Error ? error.message : "unreadable");
  }
}

export async function inspectClip(file: Blob, signal?: AbortSignal): Promise<ClipInfo> {
  if (file.size < 64) throw fail("corrupt", "too small");
  const opened = await openInput(file);
  try {
    if (signal?.aborted) throw fail("cancelled", "cancelled");
    const audioCodec = opened.audio ? await opened.audio.getCodec() : null;
    const videoCodec = opened.video ? await opened.video.getCodec() : null;
    const canDecodeAudio = opened.audio ? await opened.audio.canDecode() : false;
    const canCopyVideo = opened.video ? await opened.video.canDecode() : false;
    if (!opened.audio) throw fail("no-audio", "no audio");
    if (!canDecodeAudio) throw fail("unsupported", audioCodec ?? "audio");
    const sink = new AudioBufferSink(opened.audio);
    let peak = 0;
    let low = 0;
    let all = 0;
    let sampleRate = 48000;
    const window = Math.min(opened.duration || 8, 8);
    for await (const { buffer } of sink.buffers(0, window)) {
      if (signal?.aborted) throw fail("cancelled", "cancelled");
      sampleRate = buffer.sampleRate;
      const data = buffer.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < data.length; i += 8) {
        const value = data[i] ?? 0;
        const abs = Math.abs(value);
        if (abs > peak) peak = abs;
        all += abs;
        low += Math.abs(value - prev);
        prev = value;
      }
    }
    return {
      duration: opened.duration,
      hasAudio: true,
      hasVideo: Boolean(opened.video),
      videoCodec,
      audioCodec,
      canCopyVideo,
      sampleRate,
      clipping: peak > 0.98,
      windShare: all > 0 ? Math.max(0, 1 - low / all) : 0,
    };
  } finally {
    opened.input.dispose();
  }
}

export async function processClip(
  file: Blob,
  strength: number,
  onProgress: (ratio: number) => void,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; copiedVideo: boolean }> {
  const opened = await openInput(file);
  if (!opened.audio) {
    opened.input.dispose();
    throw fail("no-audio", "no audio");
  }
  const canCopyVideo = opened.video ? await opened.video.canDecode() : false;
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const cutoff = 80 + strength * 140;
  const memory = new Map<number, number>();
  try {
    const conversion = await Conversion.init({
      input: opened.input,
      output,
      video: canCopyVideo ? { forceTranscode: false } : { discard: true },
      audio: {
        codec: "aac",
        forceTranscode: true,
        process: (sample) => {
          if (signal?.aborted) return null;
          const buffer = sample.toAudioBuffer();
          const rate = buffer.sampleRate;
          const alpha = Math.exp((-2 * Math.PI * cutoff) / rate);
          for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
            const data = buffer.getChannelData(channel);
            let previous = memory.get(channel) ?? 0;
            for (let i = 0; i < data.length; i += 1) {
              const value = data[i] ?? 0;
              previous = alpha * (previous + value - (i === 0 ? previous : data[i - 1] ?? 0));
              data[i] = value - previous * (0.35 + strength * 0.45);
            }
            memory.set(channel, previous);
            buffer.copyToChannel(data, channel);
          }
          const next = AudioSample.fromAudioBuffer(buffer, sample.timestamp)[0] ?? null;
          sample.close();
          return next;
        },
      },
    });
    conversion.onProgress = onProgress;
    if (signal) {
      const cancel = () => conversion.cancel();
      signal.addEventListener("abort", cancel, { once: true });
    }
    await conversion.execute();
    const bytes = target.buffer;
    if (!bytes) throw fail("retry", "empty output");
    return { bytes: new Uint8Array(bytes), copiedVideo: canCopyVideo };
  } catch (error) {
    if (signal?.aborted) throw fail("cancelled", "cancelled");
    if ((error as WindError).code) throw error;
    throw fail("retry", error instanceof Error ? error.message : "failed");
  } finally {
    opened.input.dispose();
  }
}

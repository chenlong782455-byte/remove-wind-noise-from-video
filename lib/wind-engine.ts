import {
  ALL_FORMATS,
  canEncodeAudio,
  AudioSample,
  AudioBufferSink,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  type InputAudioTrack,
  type InputVideoTrack,
} from "mediabunny";

export const FREE_SECONDS = 60;

export type WindErrorCode = "no-audio" | "unsupported" | "corrupt" | "empty" | "plan" | "cancelled" | "retry";

export class WindError extends Error {
  constructor(public code: WindErrorCode, message: string) {
    super(message);
    this.name = "WindError";
  }
}

export type ClipInfo = {
  duration: number;
  size: number;
  format: string;
  hasVideo: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  canCopyVideo: boolean;
  sampleRate: number;
  clipping: boolean;
  windShare: number;
};

export type OpenedClip = {
  info: ClipInfo;
  input: Input;
  audio: InputAudioTrack;
  video: InputVideoTrack | null;
  dispose: () => void;
};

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

async function openClip(file: File): Promise<OpenedClip> {
  if (file.size === 0) throw new WindError("empty", "The selected file is empty.");
  if (file.size < 64) throw new WindError("corrupt", "Incomplete file.");
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const [duration, format, videoTracks, audioTracks] = await Promise.all([
      input.computeDuration(),
      input.getFormat(),
      input.getVideoTracks(),
      input.getAudioTracks(),
    ]);
    const video = videoTracks.find((track) => track.codec !== null && !track.codec.includes("unknown")) ?? videoTracks[0] ?? null;
    const audio = audioTracks.find((track) => track.codec !== null && !track.codec.includes("unknown")) ?? audioTracks[0];
    if (!audio) {
      input.dispose();
      throw new WindError("no-audio", "This file has no audio track to clean.");
    }
    if (!await audio.canDecode()) throw new WindError("unsupported", "Unsupported audio codec.");
    const [sampleRate, canCopyVideo] = await Promise.all([
      audio.sampleRate ?? 48000,
      Boolean(video?.codec && new Mp4OutputFormat().getSupportedVideoCodecs().includes(video.codec)),
    ]);
    const info: ClipInfo = {
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      size: file.size,
      format: format?.name?.toLowerCase().includes("quicktime") ? "mov" : file.name.toLowerCase().endsWith(".mov") ? "mov" : "mp4",
      hasVideo: Boolean(video),
      videoCodec: video?.codec ?? null,
      audioCodec: audio.codec ?? null,
      canCopyVideo,
      sampleRate,
      clipping: false,
      windShare: 0,
    };
    if (!info.duration) {
      input.dispose();
      throw new WindError("corrupt", "The video's duration could not be read.");
    }
    return { info, input, audio, video: video ?? null, dispose: () => input.dispose() };
  } catch (error) {
    input.dispose();
    if (error instanceof WindError) throw error;
    throw new WindError("unsupported", "This video's container or tracks are not supported here.");
  }
}

export async function inspectClip(file: File, signal?: AbortSignal): Promise<ClipInfo> {
  const opened = await openClip(file);
  try {
    const sink = new AudioBufferSink(opened.audio);
    let clipped = 0, frames = 0;
    for await (const { buffer } of sink.buffers(0, Math.min(6, opened.info.duration))) {
      if (signal?.aborted) throw new WindError("cancelled", "Cancelled");
      const channel = buffer.getChannelData(0);
      for (const value of channel) { frames++; if (Math.abs(value) > 0.995) clipped++; }
    }
    return { ...opened.info, clipping: frames > 0 && clipped / frames > 0.001 };
  } finally { opened.dispose(); }
}

export async function processClip(
  file: File,
  strength: number,
  onProgress: (value: number) => void,
  signal?: AbortSignal,
  maxSeconds?: number,
): Promise<{ bytes: Uint8Array; copiedVideo: boolean }> {
  const opened = await openClip(file);
  const hasVideo = Boolean(opened.video);
  const target = new BufferTarget();
  // MP4 is supported by the target browsers and keeps H.264/H.265 picture data.
  // A MOV source is therefore delivered as an MP4 with its picture stream copied.
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const cutoff = 80 + strength * 140;
  const memory = new Map<number, number>();
  const alpha = 1 - Math.exp(-2 * Math.PI * cutoff / opened.info.sampleRate);
  try {
    if (!await canEncodeAudio("aac")) (await import("@mediabunny/aac-encoder")).registerAacEncoder();
    const conversion = await Conversion.init({
      input: opened.input,
      output,
      ...(maxSeconds ? { trim: { start: 0, end: maxSeconds } } : {}),
      video: hasVideo ? {} : { discard: true },
      audio: {
        codec: "aac",
        forceTranscode: true,
        process: (sample) => {
          if (signal?.aborted) return null;
          const buffer = sample.toAudioBuffer();
          const channels: Float32Array[] = [];
          let inputEnergy = 0;
          let outputEnergy = 0;
          let count = 0;
          for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
            const data = buffer.getChannelData(channel);
            let low = memory.get(channel) ?? 0;
            const reduction = 0.45 + strength * 0.5;
            for (let index = 0; index < data.length; index += 1) {
              const original = data[index];
              low += alpha * (original - low);
              // Subtract only the estimated low-frequency rumble. There is no
              // gate, so pauses and the voice itself are never synthesized.
              const filtered = original - reduction * low;
              data[index] = filtered;
              inputEnergy += original * original;
              outputEnergy += filtered * filtered;
              count += 1;
            }
            memory.set(channel, low);
            channels.push(data);
          }
          // Match the short-term RMS of the two versions so the comparison does
          // not make the cleaned version win merely by sounding quieter. The
          // same gain is applied to every channel and capped to avoid clipping.
          const inputRms = Math.sqrt(inputEnergy / Math.max(1, count));
          const outputRms = Math.sqrt(outputEnergy / Math.max(1, count));
          let gain = outputRms > 0.00001 ? Math.min(1.6, Math.max(0.75, inputRms / outputRms)) : 1;
          let peak = 0;
          for (const data of channels) for (const value of data) peak = Math.max(peak, Math.abs(value));
          if (peak * gain > 0.98) gain = 0.98 / peak;
          for (const data of channels) for (let index = 0; index < data.length; index += 1) data[index] *= gain;
          return AudioSample.fromAudioBuffer(buffer, sample.timestamp);
        },
      },
    });
    conversion.onProgress = onProgress;
    if (!conversion.isValid || conversion.discardedTracks.some(item => item.track === opened.video || item.track === opened.audio)) {
      const tracks = conversion.discardedTracks.map((item) => `${item.track.type}: ${item.reason}`).join(", ");
      throw new WindError("unsupported", tracks || "The tracks cannot be exported.");
    }
    if (signal?.aborted) throw new WindError("cancelled", "Cancelled");
    signal?.addEventListener("abort", () => void conversion.cancel(), { once: true });
    await conversion.execute();
    if (signal?.aborted) throw new WindError("cancelled", "Cleanup cancelled.");
    if (!target.buffer) throw new WindError("retry", "The export did not produce a file.");
    return { bytes: new Uint8Array(target.buffer), copiedVideo: hasVideo };
  } catch (error) {
    if (error instanceof WindError) throw error;
    if (signal?.aborted) throw new WindError("cancelled", "Cleanup cancelled.");
    throw new WindError("retry", error instanceof Error ? error.message : "Cleanup failed.");
  } finally {
    opened.dispose();
  }
}

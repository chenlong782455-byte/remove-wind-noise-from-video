import {
  Input,
  ALL_FORMATS,
  BlobSource,
  AudioSampleSink,
  AudioSample,
  Mp4OutputFormat,
  WebMOutputFormat,
  Output,
  BufferTarget,
  Conversion,
  canEncodeAudio,
} from "mediabunny";

export type Clip = Awaited<ReturnType<typeof inspect>>;

export const cutoff = (strength: number) => 45 + strength * 1.6;

function processor(strength: number) {
  const x: number[] = [];
  const y: number[] = [];
  return (data: Float32Array, rate: number, channels: number) => {
    const a = Math.exp((-2 * Math.PI * cutoff(strength)) / rate);
    for (let i = 0; i < data.length; i++) {
      const c = i % channels;
      const v = data[i];
      const out = a * ((y[c] || 0) + v - (x[c] || 0));
      x[c] = v;
      y[c] = out;
      data[i] = Math.max(-1, Math.min(1, out));
    }
  };
}

export async function inspect(
  file: File,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const vt = await input.getPrimaryVideoTrack();
    const at = await input.getPrimaryAudioTrack();
    if (!vt) throw Error("noVideo");
    const seconds = await input.computeDuration();
    if (!Number.isFinite(seconds) || seconds <= 0) throw Error("damaged");
    signal.throwIfAborted();
    const trace: number[] = [];
    const samples: Float32Array[] = [];
    let rate = 48000;
    let channels = 1;
    let clipped = false;
    let peakRuns = 0;
    if (at && (await at.canDecode())) {
      const sink = new AudioSampleSink(at);
      const length = Math.min(seconds, 3);
      for await (const s of sink.samples(0, length)) {
        try {
          signal.throwIfAborted();
          channels = s.numberOfChannels;
          rate = s.sampleRate;
          const arr = new Float32Array(s.numberOfFrames * channels);
          s.copyTo(arr, { planeIndex: 0, format: "f32" });
          samples.push(arr);
          let peak = 0;
          for (const n of arr) {
            peak = Math.max(peak, Math.abs(n));
            peakRuns = Math.abs(n) > 0.999 ? peakRuns + 1 : 0;
            if (peakRuns >= 6) clipped = true;
          }
          trace.push(peak);
          progress(Math.min(1, (s.timestamp + s.duration) / length));
        } finally {
          s.close();
        }
      }
    }
    // A silent picture is a valid cleanup input: the result is silence.
    if (!samples.length) {
      samples.push(new Float32Array(rate));
      trace.push(0);
      progress(1);
    }
    return {
      input,
      seconds,
      trace,
      samples,
      rate,
      channels,
      clipped,
      videoCodec: await vt.getCodec(),
      silent: !at,
    };
  } catch (e) {
    input.dispose();
    throw e;
  }
}

export function matchGain(clip: Clip, strength: number) {
  let ref = 0;
  let clean = 0;
  const process = processor(strength);
  for (const arr of clip.samples) {
    const out = arr.slice();
    process(out, clip.rate, clip.channels);
    for (let i = 0; i < arr.length; i++) {
      ref += arr[i] * arr[i];
      clean += out[i] * out[i];
    }
  }
  return clean > 0 ? Math.min(2, Math.sqrt(ref / clean)) : 1;
}

let registered = false;

export async function render(
  clip: Clip,
  strength: number,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const webm = clip.videoCodec === "vp8" || clip.videoCodec === "vp9";
  const codec = webm ? "opus" : "aac";
  if (codec === "aac" && !(await canEncodeAudio("aac")) && !registered) {
    (await import("@mediabunny/aac-encoder")).registerAacEncoder();
    registered = true;
  }
  signal.throwIfAborted();
  const target = new BufferTarget();
  const output = new Output({
    format: webm ? new WebMOutputFormat() : new Mp4OutputFormat(),
    target,
  });
  const process = processor(strength);
  const conversion = await Conversion.init({
    input: clip.input,
    output,
    tracks: "primary",
    audio: clip.silent
      ? { discard: true }
      : {
          codec,
          bitrate: 160000,
          process(s) {
            signal.throwIfAborted();
            const data = new Float32Array(s.numberOfFrames * s.numberOfChannels);
            s.copyTo(data, { planeIndex: 0, format: "f32" });
            process(data, s.sampleRate, s.numberOfChannels);
            return new AudioSample({
              data,
              format: "f32",
              sampleRate: s.sampleRate,
              numberOfChannels: s.numberOfChannels,
              timestamp: s.timestamp,
            });
          },
        },
  });
  if (!conversion.isValid) throw Error("codec");
  const abort = () => {
    void conversion.cancel().catch(() => {});
  };
  signal.throwIfAborted();
  signal.addEventListener("abort", abort, { once: true });
  try {
    conversion.onProgress = progress;
    await conversion.execute();
    signal.throwIfAborted();
    if (!target.buffer) throw Error("failed");
    return new Blob([target.buffer], { type: webm ? "video/webm" : "video/mp4" });
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

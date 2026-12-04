"use client";

import { useEffect, useRef, useState } from "react";

import type { Clip } from "../../lib/wind-engine";

import type { UiStrings } from "../../lib/ui-strings";

const clock = (s: number) => `${Math.floor(s / 60)}
:${String(Math.floor(s % 60)).padStart(2, "0")}
`;

export function WindTool({ u }: { u: UiStrings }) {
  const pick = useRef<HTMLInputElement>(null),
    video = useRef<HTMLVideoElement>(null),
    job = useRef<AbortController | null>(null),
    ctx = useRef<AudioContext | null>(null),
    filter = useRef<BiquadFilterNode | null>(null),
    gain = useRef<GainNode | null>(null),
    engine = useRef<typeof import("../../lib/wind-engine") | null>(null);

  const [file, F] = useState<File | null>(null),
    [clip, C] = useState<Clip | null>(null),
    [src, S] = useState(""),
    [out, O] = useState(""),
    [stage, U] = useState("empty"),
    [err, E] = useState(""),
    [pct, P] = useState(0),
    [strength, H] = useState(35),
    [original, A] = useState(false),
    [playing, Y] = useState(false),
    [at, T] = useState(0),
    [drag, D] = useState(false);

  const busy = stage === "reading" || stage === "packing",
    result = stage === "result" || stage === "packing";

  useEffect(
    () => () => {
      job.current?.abort();
      void ctx.current?.close();
    },
    [],
  );
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  useEffect(
    () => () => {
      if (out) URL.revokeObjectURL(out);
    },
    [out],
  );
  useEffect(
    () => () => {
      clip?.input.dispose();
    },
    [clip],
  );

  async function load(f?: File) {
    if (!f) return;
    job.current?.abort();
    video.current?.pause();
    if (ctx.current) await ctx.current.close().catch(() => {});
    ctx.current = null;
    filter.current = null;
    gain.current = null;

    const task = new AbortController();
    job.current = task;
    F(f);
    C(null);
    S("");
    O("");
    E("");
    U("reading");
    P(0);
    T(0);
    Y(false);
    A(false);
    try {
      const m = await import("../../lib/wind-engine");
      engine.current = m;

      const c = await m.inspect(f, task.signal, (n) => {
        if (!task.signal.aborted) P(n);
      });
      if (task.signal.aborted) {
        c.input.dispose();
        return;
      }
      C(c);
      S(URL.createObjectURL(f));
      U("ready");
    } catch (e) {
      if (!task.signal.aborted) {
        const code = e instanceof Error ? e.message : "";
        E(u[code] || u.damaged);
        U("error");
      }
    }
  }

  function tune(o: boolean, s: number) {
    if (!ctx.current || !clip || !engine.current) return;

    const t = ctx.current.currentTime;
    filter.current?.frequency.setTargetAtTime(
      o ? 0 : engine.current.cutoff(s),
      t,
      0.008,
    );
    gain.current?.gain.setTargetAtTime(
      o ? 1 : engine.current.matchGain(clip, s),
      t,
      0.008,
    );
  }

  async function play() {
    const v = video.current;
    if (!v) return;
    if (!v.paused) {
      v.pause();
      return;
    }
    try {
      if (!ctx.current) {
        const c = new AudioContext();
        ctx.current = c;

        const f = c.createBiquadFilter();
        f.type = "highpass";
        f.Q.value = -3;
        filter.current = f;
        gain.current = c.createGain();
        c.createMediaElementSource(v)
          .connect(f)
          .connect(gain.current)
          .connect(c.destination);
        tune(original, strength);
      }
      await ctx.current.resume();
      await v.play();
      E("");
    } catch {
      E(u.codec);
    }
  }

  async function pack() {
    if (!clip || !engine.current || !file) return;
    if (clip.seconds > 60) {
      E(u.longClip);
      return;
    }
    const task = new AbortController();
    job.current = task;
    U("packing");
    P(0);
    E("");
    try {
      const blob = await engine.current.render(clip, strength, task.signal, P);
      if (!task.signal.aborted) {
        O(URL.createObjectURL(blob));
        U("result");
      }
    } catch {
      if (!task.signal.aborted) {
        E(u.failed);
        U("result");
      }
    }
  }

  function start() {
    if (!clip) {
      if (file && !busy) {
        void load(file);
      } else {
        E(u.chooseHint);
        pick.current?.focus();
      }
      return;
    }
    U("result");
    E("");
  }

  return (
    <section
      id="tool"
      className="stage"
      data-capability="wind-interview-cleanup"
      data-operation="video-local-cleanup"
      data-tool-state={
        err
          ? "error"
          : result
            ? "success"
            : busy
              ? "working"
              : file
                ? "ready"
                : "idle"
      }
      data-tool-id="wind-interview-cleanup"
      data-tool="wind-interview-cleanup"
      data-state={err ? "error" : result ? "result" : stage}
      aria-label={u.toolName}
    >
      <div
        className={"drop" + (drag ? " over" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          D(true);
        }}
        onDragLeave={() => D(false)}
        onDrop={(e) => {
          e.preventDefault();
          D(false);
          void load(e.dataTransfer.files[0]);
        }}
      >
        <input
          ref={pick}
          type="file"
          name="video"
          id="video"
          className="filefield"
          data-tool-input="video"
          aria-label={u.chooseVideo}
          accept="video/*,.mov,.m4v,.mkv"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (!picked) {
              F(null);
              C(null);
              O("");
              E(u.chooseFirst);
              U("error");
              return;
            }
            void load(picked);
          }}
        />
        <label className="pick" htmlFor="video">
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6" />
          </svg>
          {file ? u.replaceVideo : u.chooseVideo}
        </label>
        <strong>{file ? file.name : u.dropVideo}</strong>
        <span className="meta">
          {file
            ? `${(file.size / 1e6).toFixed(1)}
 MB${clip ? " · " + clock(clip.seconds) : ""}
`
            : u.formatHint}
        </span>
        {err && (
          <p role="alert" data-tool-error>
            {err}
          </p>
        )}
      </div>
      <div className="action capability-actions">
        <button
          type="button"
          data-tool-primary
          data-jtbd-action
          aria-disabled={!clip || busy}
          className="primary"
          onClick={() => {
            if (!busy) start();
          }}
        >
          {busy
            ? u[stage]
            : clip
              ? u.cleanVideo
              : file
                ? u.retry
                : u.chooseFirst}
        </button>
      </div>
      {busy && (
        <div className="progress">
          <span role="status">
            {u[stage]}
            {Math.round(pct * 100)}%
          </span>
          <progress max="1" value={pct} />
          <button
            onClick={() => {
              job.current?.abort();
              U(clip ? "result" : "error");
              E(u.cancelled);
            }}
          >
            {u.cancel}
          </button>
        </div>
      )}

      {result && clip && (
        <div className="result" data-tool-result data-state="answered">
          <video
            ref={video}
            src={src}
            playsInline
            preload="auto"
            onPlay={() => Y(true)}
            onPause={() => Y(false)}
            onEnded={() => Y(false)}
            onTimeUpdate={(e) => T(e.currentTarget.currentTime)}
          />
          <div className="transport">
            <button onClick={play}>{playing ? u.pause : u.play}</button>
            <input
              aria-label={u.seek}
              type="range"
              min={0}
              max={clip.seconds}
              step="0.05"
              value={at}
              onChange={(e) => {
                if (video.current) video.current.currentTime = +e.target.value;
                T(+e.target.value);
              }}
            />
            <output>
              {clock(at)}/ {clock(clip.seconds)}
            </output>
          </div>
          <div className="compare">
            {[true, false].map((o) => (
              <button
                key={String(o)}
                aria-pressed={original === o}
                onClick={() => {
                  A(o);
                  tune(o, strength);
                }}
              >
                {o ? u.original : u.cleaned}
              </button>
            ))}
          </div>
          <details>
            <summary>{u.options}</summary>
            <label>
              {u.strength}
              <output>{strength}%</output>
              <input
                type="range"
                data-tool-input="strength"
                name="strength"
                min="0"
                max="100"
                value={strength}
                disabled={busy}
                onChange={(e) => {
                  const s = +e.target.value;
                  H(s);
                  O("");
                  tune(original, s);
                }}
              />
            </label>
          </details>
          {clip.clipped && <p>{u.clipped}</p>}
          {out ? (
            <a
              className="primary"
              download={`${file?.name.replace(/\.[^.]+$/, "")}
-cleaned.${clip.videoCodec?.startsWith("vp") ? "webm" : "mp4"}
`}
              href={out}
            >
              {u.downloadVideo}
            </a>
          ) : (
            <button className="primary" disabled={busy} onClick={pack}>
              {u.exportVideo}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

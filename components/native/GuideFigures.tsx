import { Fragment } from "react";

/** Small code-drawn figures that give long prose runs something to land on.
 *  They reuse the shared .flow-figure / .band-figure classes from
 *  app/globals.css — no page-local styling. */

function FlowFigure({ steps, caption, label }: { steps: string[]; caption: string; label: string }) {
  return (
    <figure className="flow-figure">
      <div className="flow-diagram" role="img" aria-label={label}>
        {steps.map((step, i) => (
          <Fragment key={step}>
            {i > 0 ? (
              <span className="flow-arrow" aria-hidden="true">→</span>
            ) : null}
            <span className="flow-step">{step}</span>
          </Fragment>
        ))}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** The three iPhone microphones, drawn in code: bottom edge beside the
 *  charging port, inside the rear camera module, top edge beside the earpiece. */
function MicMapFigure() {
  return (
    <figure className="band-figure">
      <svg
        viewBox="0 0 560 300"
        role="img"
        aria-label="Diagram of an iPhone body with its three microphones: one in the bottom edge beside the charging port, one inside the rear camera module, and one in the top edge beside the earpiece."
      >
        <rect x="225" y="34" width="110" height="232" rx="20" className="mic-body" />
        <rect x="233" y="46" width="28" height="28" rx="8" className="mic-part" />
        <rect x="268" y="44" width="30" height="6" rx="3" className="mic-part" />
        <rect x="266" y="252" width="26" height="9" rx="4.5" className="mic-part" />
        <circle cx="247" cy="60" r="4.5" className="mic-dot" />
        <circle cx="290" cy="34" r="4.5" className="mic-dot" />
        <circle cx="254" cy="266" r="4.5" className="mic-dot" />
        <line x1="247" y1="60" x2="168" y2="60" className="mic-lead" />
        <line x1="294" y1="34" x2="368" y2="34" className="mic-lead" />
        <line x1="258" y1="266" x2="368" y2="266" className="mic-lead" />
        <text x="162" y="64" textAnchor="end" className="mic-label">Rear camera module mic</text>
        <text x="374" y="38" className="mic-label">
          <tspan x="374">Top edge mic</tspan>
          <tspan x="374" dy="16">(mostly for calls)</tspan>
        </text>
        <text x="374" y="262" className="mic-label">
          <tspan x="374">Bottom edge —</tspan>
          <tspan x="374" dy="16">the primary video mic</tspan>
        </text>
      </svg>
      <figcaption>
        Drawn to no scale on purpose: what matters is that all three openings sit flush with the body behind a pinhole, so nothing breaks the airflow before it reaches a capsule.
      </figcaption>
    </figure>
  );
}

/** Where the cut sits: a shaded low band marked as removed, the voice band kept. */
function BandCutFigure() {
  return (
    <figure className="band-figure">
      <svg
        viewBox="0 0 640 190"
        role="img"
        aria-label="Frequency diagram: a shaded low-frequency band labelled wind rumble sits left of a dashed cut line and is removed; the voice band and high detail to its right are kept intact."
      >
        <rect x="30" y="40" width="170" height="100" className="band-rumble" />
        <rect x="210" y="40" width="230" height="100" className="band-voice" />
        <rect x="450" y="40" width="160" height="100" className="band-voice" />
        <line x1="200" y1="28" x2="200" y2="150" className="band-cutline" />
        <line x1="30" y1="150" x2="610" y2="150" className="band-axis" />
        <text x="115" y="85" textAnchor="middle" className="band-keep">wind rumble</text>
        <text x="115" y="103" textAnchor="middle" className="band-keep">removed</text>
        <text x="325" y="85" textAnchor="middle" className="band-text">voice band</text>
        <text x="325" y="103" textAnchor="middle" className="band-text">kept intact</text>
        <text x="530" y="85" textAnchor="middle" className="band-text">high detail</text>
        <text x="530" y="103" textAnchor="middle" className="band-text">kept intact</text>
        <text x="200" y="20" textAnchor="middle" className="band-keep">the cut</text>
        <text x="30" y="172" className="band-text">low frequencies</text>
        <text x="610" y="172" textAnchor="end" className="band-text">high frequencies</text>
      </svg>
      <figcaption>
        The cut is aimed at the low band where the rumble lives, so the voice loses its competition instead of losing itself.
      </figcaption>
    </figure>
  );
}

const FLOWS: Record<string, { steps: string[]; caption: string; label: string }> = {
  "result-flow": {
    steps: ["Pick a video", "Browser cleans the audio", "Loudness-matched comparison", "Export the full synced MP4"],
    caption: "The whole result, made on your machine: nothing uploads, and you compare before you export.",
    label: "Flow: pick a video, the browser cleans the audio, compare loudness-matched, export the full synced MP4.",
  },
  "wind-test-flow": {
    steps: ["Record 20s of silence in Voice Memos", "Play it back on headphones", "Turn a quarter circle", "Plant your feet at the quietest spot"],
    caption: "The two-minute wind test: find where the wind floor is quietest before the interview starts.",
    label: "Flow: record twenty seconds of silence in Voice Memos, play it back on headphones, turn a quarter circle, plant your feet at the quietest spot.",
  },
  "format-compare": {
    steps: ["High Efficiency — HEVC: half the storage, needs a modern decoder", "Most Compatible — H.264: bigger files, opens everywhere"],
    caption: "Settings > Camera > Formats decides how the file leaves the phone; the Transfer to Mac or PC setting decides what arrives over a cable.",
    label: "Comparison: High Efficiency records HEVC, half the storage but needing a modern decoder; Most Compatible records H.264, bigger files that open everywhere.",
  },
  "mic-mode-where": {
    steps: ["Voice Memos ✓", "Phone calls (iOS 16.4+) ✓", "FaceTime ✓", "Camera app ✗"],
    caption: "Mic modes appear where Control Centre is open while recording — the Camera app writes its audio straight to file with no Voice Isolation pass.",
    label: "Voice Isolation is available in Voice Memos, phone calls since iOS 16.4, and FaceTime; the Camera app has no mic mode.",
  },
  "steps-flow": {
    steps: ["AirDrop or cable to your computer", "Drop the clip into the browser tool", "Loudness-matched before-and-after", "Export a no-watermark MP4"],
    caption: "The whole rescue: move the file, clean it, confirm it by ear, export it.",
    label: "Flow: AirDrop or cable the clip to your computer, drop it into the browser tool, check the loudness-matched before-and-after, export a no-watermark MP4.",
  },
  "three-steps-flow": {
    steps: ["Decode the audio track", "Filter cuts the wind band", "Re-encode and mux with the video"],
    caption: "Everything the homepage tool does to a clip happens inside your browser — there is no server in the loop.",
    label: "Flow: the audio track is decoded, a filter cuts the wind band, and the cleaned audio is re-encoded and wrapped back with the video.",
  },
  "verify-flow": {
    steps: ["Select your outdoor interview", "Set the strength dial", "Loudness-matched listen", "Export a no-watermark MP4"],
    caption: "One pass on your own footage is the whole privacy check: you watch it happen without a single upload.",
    label: "Flow: select your outdoor interview, set the strength dial, use the loudness-matched listen, export a no-watermark MP4.",
  },
};

export function GuideFigure({ kind }: { kind: string }) {
  const flow = FLOWS[kind];
  if (flow) return <FlowFigure steps={flow.steps} caption={flow.caption} label={flow.label} />;
  if (kind === "mic-map") return <MicMapFigure />;
  if (kind === "band-cut") return <BandCutFigure />;
  return null;
}

import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { imageDerivatives } from '../../lib/images';
import { uiStringsFor } from '../../lib/ui-strings';
import { renderCopy, Updated, type PageProps } from './HomePage';

type Section = NonNullable<PageProps['content']['sections']>[number];

function StepCards({ steps }: { steps: Section['steps'] | undefined }) {
  if (!steps?.length) return null;
  return (
    <ol className="scan">
      {steps.map((step, index) => (
        <li key={step.title}>
          <span className="step-no" aria-hidden="true">{index + 1}</span>
          <div className="step-copy">
            <h3>{step.title}</h3>
            <p>{renderCopy(step.body)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function ItemCards({ items }: { items: Section['items'] | undefined }) {
  if (!items?.length) return null;
  return (
    <ul className="scan">
      {items.map((item) => (
        <li key={item.title}>
          <div className="step-copy">
            <h3>{item.title}</h3>
            <p>{renderCopy(item.body)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function PipelineFigure() {
  const boxes: Array<[string, string]> = [
    ['1', 'Choose'],
    ['2', 'Read'],
    ['3', 'Filter'],
    ['4', 'Compare'],
    ['5', 'Export'],
  ];
  const w = 110;
  const gap = 36;
  return (
    <figure className="pipeline">
      <svg
        role="img"
        aria-label="The five local steps: choose a clip, the browser reads it, a filter removes the wind rumble, you compare the audio, then you export a synced MP4. No upload happens at any step."
        viewBox="0 0 702 92"
      >
        {boxes.map(([n, label], i) => {
          const x = 4 + i * (w + gap);
          const cx = x + w / 2;
          return (
            <g key={label}>
              <rect className="box" x={x} y={24} width={w} height={44} rx={10} />
              <text className="box-no" x={cx} y={43} textAnchor="middle">{n}</text>
              <text x={cx} y={61} textAnchor="middle">{label}</text>
              {i < boxes.length - 1 ? (
                <path className="flow" d={`M${x + w + 6} 46 L${x + w + gap - 6} 46 M${x + w + gap - 12} 40 L${x + w + gap - 6} 46 L${x + w + gap - 12} 52`} />
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption>Five steps, one device: choose, read, filter, compare, export — the network never takes part.</figcaption>
    </figure>
  );
}

function WaveFigure() {
  const width = 480;
  const step = 8;
  const line = (base: number, amp: number, wobble: number) => {
    let d = `M0 ${base}`;
    for (let x = step; x <= width; x += step) {
      const y = base + amp * Math.sin(x * 0.12) * (0.6 + 0.4 * Math.sin(x * 0.031 + wobble));
      d += ` L${x} ${y.toFixed(1)}`;
    }
    return d;
  };
  return (
    <figure className="compare-figure">
      <svg
        role="img"
        aria-label="Two waveforms of the same spoken line. Original carries a large slow swell of wind under the voice. Cleaned keeps the speech with the low swell removed."
        viewBox="0 0 480 132"
      >
        <text className="wave-label" x="0" y="16">Original</text>
        <path className="wave-raw" d={line(44, 20, 0)} />
        <text className="wave-label" x="0" y="86">Cleaned</text>
        <path className="wave-clean" d={line(110, 9, 2)} />
      </svg>
      <figcaption>Original carries the slow wind swell under the voice; Cleaned keeps the words with that low energy gone.</figcaption>
    </figure>
  );
}

export default function AboutPage({ content, config, route }: PageProps) {
  const picture = '/images/line-under-wind.png';
  const derived = imageDerivatives(picture);
  const u = uiStringsFor(config.language);
  const chromeConfig = config.publicSalesAllowed === true ? config : {
    ...config,
    publicSalesAllowed: false,
    runtimeRequirements: config.runtimeRequirements && {
      ...config.runtimeRequirements,
      requiresAuth: false,
      requiresBilling: false,
    },
  };
  return (
    <>
      <SiteHeader config={chromeConfig} route={route} />
      <main id="main-content" className="wrap inner about">
        <header className="about-intro">
          <div className="inner-head">
            <h1>{content.h1}</h1>
            <p className="lede">{renderCopy(content.heroText)}</p>
            <Updated label={u.updated} />
          </div>
          <figure className="proof">
            <picture>
              {derived?.sources.map(source => <source key={source.type} {...source} sizes="(max-width: 800px) 90vw, 440px" />)}
              <img src={picture} alt="Illustration of wind noise in an outdoor recording" width={derived?.width ?? 960} height={derived?.height ?? 540} />
            </picture>
            <figcaption>Wind hitting the microphone can mask the lower notes of a voice.</figcaption>
          </figure>
        </header>
        {content.sections.map((section) => (
          <section className="story" key={section.id} id={section.id}>
            <h2>{section.title}</h2>
            <p>{renderCopy(section.body)}</p>
            {section.id === 'method' ? <PipelineFigure /> : null}
            {section.id === 'verification' ? <WaveFigure /> : null}
            <StepCards steps={section.steps} />
            <ItemCards items={section.items} />
          </section>
        ))}
        {content.faq?.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>)}
        <p className="return-row"><a className="return" href="/#tool">{u.cleanVideo}</a></p>
      </main>
      <SiteFooter config={chromeConfig} />
    </>
  );
}

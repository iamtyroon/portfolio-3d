import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { boltPoints, shardPoints, TALK_CHARS_PER_SECOND } from '../core/interview';
import { usePortfolioStore } from '../core/store';
import './interview.css';

/** Every strip leans its own way, like the pieces of a ransom note. */
const TILTS = [-5, 2.5, -3, 4, -2, 3];
/** Gentler for the list, so that no two questions touch. */
const LIST_TILTS = [-3.5, -1, -2.5, 0.5, -2, 1];
const BLOCKS = ['is-paper', 'is-accent', 'is-ink'];
/** Pixels between his head and the tip of whatever points at it, per pixel of window height. */
const HEAD_GAP = 0.17;
/** Ink around the words in his balloon. The buttons hang over its bottom edge. */
const PAD_X = 48;
const PAD_TOP = 40;
const PAD_BOTTOM = 40;

function useWindowSize() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

/** How many characters of the answer are written so far. Mount it anew for each answer. */
function useTypedCount(length: number, isInstant: boolean): [number, () => void] {
  const [count, setCount] = useState(isInstant ? length : 0);
  const isDone = count >= length;
  useEffect(() => {
    if (isDone) return;
    const start = performance.now();
    const timer = window.setInterval(() => {
      const typed = Math.floor(((performance.now() - start) / 1000) * TALK_CHARS_PER_SECOND);
      setCount((now) => Math.max(now, Math.min(length, typed)));
    }, 30);
    return () => window.clearInterval(timer);
  }, [length, isDone]);
  return [count, () => setCount(length)];
}

const LetsTalk: React.FC = () => {
  const email = usePortfolioStore((s) => s.config.site.email);
  const selectHotspot = usePortfolioStore((s) => s.selectHotspot);
  return (
    <div className="iv-talk">
      <span className="iv-talk-title">Let's talk</span>
      <a href={`mailto:${email}`}>Email me</a>
      <button type="button" onClick={() => selectHotspot('phone')}>
        Socials
      </button>
    </div>
  );
};

type Size = ReturnType<typeof useWindowSize>;

const Questions: React.FC<{ size: Size; asked: ReadonlySet<number>; from: number }> = ({ size: { w, h }, asked, from }) => {
  const dialogue = usePortfolioStore((s) => s.config.dialogue);
  const head = usePortfolioStore((s) => s.headPoint);
  const askQuestion = usePortfolioStore((s) => s.askQuestion);
  const [cursor, setCursor] = useState(from);
  const strips = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => strips.current[from]?.focus({ preventScroll: true }), [from]);

  const top = h * 0.25;
  const gap = Math.min(h * 0.11, (h * 0.58) / dialogue.length);
  // The strips follow the slanted edge of the ink behind them
  const left = (index: number) => w * 0.55 - (w * 0.13 * (top + gap * index)) / h;
  // As large as the longest question allows: a letter is about 0.43em wide, and the strip has padding
  const fontSize = Math.min(80, gap * 0.62, ...dialogue.map((entry, i) => (w * 0.97 - left(i)) / (entry.question.length * 0.43 + 1.8)));
  const shard = head && shardPoints(head, { x: left(cursor), y: top + gap * (cursor + 0.5) }, gap * 0.36, h * HEAD_GAP);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    strips.current[(cursor + step + dialogue.length) % dialogue.length]?.focus();
  };

  return (
    <>
      <svg aria-hidden="true" className="iv-svg">
        {shard && <polygon key={cursor} className="iv-shard" points={shard} />}
      </svg>
      <h2 className="iv-heading">Ask me anything</h2>
      <ul onKeyDown={onKeyDown}>
        {dialogue.map((entry, i) => (
          <li
            key={entry.id}
            className="iv-strip-slot"
            style={{ left: left(i), top: top + gap * i, height: gap, rotate: `${LIST_TILTS[i % LIST_TILTS.length]}deg`, animationDelay: `${i * 45}ms` }}
          >
            <button
              ref={(el) => {
                strips.current[i] = el;
              }}
              type="button"
              className={`iv-strip ${i === cursor ? 'is-on' : ''} ${asked.has(i) ? 'is-asked' : ''}`}
              style={{ fontSize }}
              onFocus={() => setCursor(i)}
              onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })}
              onClick={() => askQuestion(i)}
            >
              <span>{entry.question}</span>
              {asked.has(i) && <span className="sr-only"> (asked)</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="iv-corner">
        <LetsTalk />
      </div>
    </>
  );
};

const Answer: React.FC<{ size: Size; index: number }> = ({ size: { w, h }, index }) => {
  const dialogue = usePortfolioStore((s) => s.config.dialogue);
  const name = usePortfolioStore((s) => s.config.site.name);
  const head = usePortfolioStore((s) => s.headPoint);
  const isInstant = usePortfolioStore((s) => s.reducedMotion);
  const askQuestion = usePortfolioStore((s) => s.askQuestion);
  const selectHotspot = usePortfolioStore((s) => s.selectHotspot);
  const { question, reply, highlight, cta } = dialogue[index];
  const [typed, finish] = useTypedCount(reply.length, isInstant);
  const next = useRef<HTMLButtonElement | null>(null);
  const speech = useRef<HTMLParagraphElement | null>(null);
  const [text, setText] = useState({ w: 0, h: 0 });
  const isLast = index === dialogue.length - 1;

  useEffect(() => next.current?.focus({ preventScroll: true }), []);

  // The balloon is cut to the words: a wrapped paragraph is wider than its longest line, so that is measured
  useLayoutEffect(() => {
    const p = speech.current;
    if (!p?.lastElementChild) return;
    const range = document.createRange();
    range.selectNodeContents(p.lastElementChild);
    // The balloon pops in scaled, which getBoundingClientRect includes and offsetWidth does not
    const scale = p.getBoundingClientRect().width / p.offsetWidth || 1;
    setText({ w: range.getBoundingClientRect().width / scale, h: p.offsetHeight });
  }, [w, h, reply]);

  const onNext = () => (typed < reply.length ? finish() : askQuestion(index + 1));
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') askQuestion(index + 1);
    else if (e.key === 'ArrowLeft' && index > 0) askQuestion(index - 1);
  };

  // The balloon is drawn, not boxed, so its outline and the tail are one shape
  const L = w * 0.05;
  const R = L + Math.max(500, text.w + PAD_X * 2);
  const B = h * 0.89;
  const T = B - text.h - PAD_TOP - PAD_BOTTOM;
  const balloon = [
    [L, T + 30], [L + (R - L) * 0.38, T + 12], [R - 8, T - 8], [R + 6, T + (B - T) * 0.5],
    [R - 22, B - 2], [L + (R - L) * 0.55, B - 10], [L + 18, B + 6], [L + 12, T + (B - T) * 0.58],
  ].map((p) => p.join(',')).join(' ');
  const baseX = Math.min(R - 120, Math.max(L + 300, (head?.x ?? 0) + w * 0.13));
  const bolt = head && boltPoints(head, { x: baseX, y: T + 20 }, h * HEAD_GAP);
  const shapes = [balloon, ...(bolt ? [bolt] : [])];

  return (
    <article aria-label={question} onKeyDown={onKeyDown}>
      <h2 className="iv-asked">
        <span>{question}</span>
      </h2>
      <p className="iv-highlight">
        {highlight.split(' ').map((word, i) => (
          <React.Fragment key={i}>
            <span className={BLOCKS[i % BLOCKS.length]} style={{ rotate: `${TILTS[(i + index) % TILTS.length]}deg`, animationDelay: `${330 + i * 70}ms` }}>
              {word}
            </span>{' '}
          </React.Fragment>
        ))}
      </p>
      <div className="iv-balloon">
        <svg aria-hidden="true" className="iv-svg">
          {['is-shadow', 'is-outline', 'is-fill'].map((layer) => (
            <g key={layer} className={layer}>
              {shapes.map((points, i) => (
                <polygon key={i} points={points} />
              ))}
            </g>
          ))}
        </svg>
        <div className="iv-name" style={{ left: L + 26, top: T - 26 }} aria-hidden="true">
          {name}
        </div>
        <div className="iv-speech" style={{ left: L + PAD_X, top: T + PAD_TOP, width: w * 0.62 }}>
          <p ref={speech}>
            <span className="sr-only">{reply}</span>
            <span aria-hidden="true">
              {reply.slice(0, typed)}
              <span className="invisible">{reply.slice(typed)}</span>
            </span>
          </p>
        </div>
        <div className="iv-actions" style={{ right: w - R + 30, top: B - 20 }}>
          {cta && (
            <button type="button" className="iv-button" onClick={() => selectHotspot(cta.hotspot)}>
              {cta.label}
            </button>
          )}
          <button ref={next} type="button" className="iv-button is-main" onClick={onNext}>
            {isLast ? 'Back to questions' : 'Next question'}
          </button>
        </div>
      </div>
      <div className="iv-corner">
        <LetsTalk />
      </div>
    </article>
  );
};

/** Hotspot 1: the visitor asks, he answers. The scene cuts to a new angle for every question. */
export const InterviewOverlay: React.FC = () => {
  const question = usePortfolioStore((s) => s.interviewQuestion);
  const size = useWindowSize();
  const [asked, setAsked] = useState<ReadonlySet<number>>(new Set());
  const [last, setLast] = useState(0);

  useEffect(() => {
    if (question === null) return;
    setAsked((before) => new Set(before).add(question));
    setLast(question);
  }, [question]);

  return (
    <section aria-label="Interview" className={`iv ${question === null ? 'is-asking' : 'is-answering'}`}>
      <div aria-hidden="true" className="iv-wedge is-red" />
      <div aria-hidden="true" className="iv-wedge is-black" />
      {question === null ? (
        <Questions size={size} asked={asked} from={last} />
      ) : (
        <React.Fragment key={question}>
          <Answer size={size} index={question} />
          <div aria-hidden="true" className="iv-slash" />
        </React.Fragment>
      )}
    </section>
  );
};

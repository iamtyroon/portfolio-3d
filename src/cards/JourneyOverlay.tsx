import React from 'react';
import { usePortfolioStore } from '../core/store';

const LABEL = 'font-sans text-xs font-semibold uppercase tracking-wide [font-stretch:75%]';
// Dates a size up: at 12px the condensed 5 reads as a 6
const PERIOD = 'font-sans text-sm font-semibold uppercase tabular-nums whitespace-nowrap [font-stretch:75%]';

/**
 * Hotspot 4 -> what the visitor reads and steers with once the figures stand still: the card of the
 * figure in focus, which the scene keeps next to that figure, and one marker per career entry.
 */
export function JourneyOverlay() {
  const timeline = usePortfolioStore((s) => s.config.timeline);
  const focus = usePortfolioStore((s) => s.journeyFocus);
  const hover = usePortfolioStore((s) => s.journeyHover);
  const focusJourney = usePortfolioStore((s) => s.focusJourney);
  const setJourneyHover = usePortfolioStore((s) => s.setJourneyHover);

  const shown = hover ?? focus;
  const entry = shown === null ? null : timeline[shown];

  return (
    <main className="fixed inset-0 z-30 pointer-events-none">
      {/* The scene places the card and the line to its figure (see Journey.placeCard) */}
      {entry && <div id="journey-leader" key={`line-${entry.id}`} aria-hidden="true" className="journey-leader" style={{ visibility: 'hidden' }} />}
      {entry && (
        <article
          id="journey-card"
          key={entry.id}
          aria-live="polite"
          className="fixed top-0 left-0 w-[276px]"
          style={{ visibility: 'hidden' }}
        >
          <div className="journey-card-body p5-hud-drop">
            <div className="p5-jagged-inner bg-surface text-paper border-[3px] border-ink px-4 pt-3.5 pb-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className={`px-2 py-0.5 bg-accent text-paper ${PERIOD}`}>{entry.period}</span>
                <span className={`${LABEL} text-zinc-300 text-right`}>{entry.location}</span>
              </div>
              <h2 className="font-sans text-lg font-bold leading-tight text-paper">{entry.role}</h2>
              <p className={`${LABEL} text-accent-2 mt-0.5 mb-2`}>{entry.organization}</p>
              <p className="font-sans text-sm leading-snug text-zinc-200">{entry.highlight}</p>
              {entry.deliverableMetric && (
                <p className="font-sans text-sm font-semibold leading-snug text-paper mt-2 pt-2 border-t border-zinc-700">
                  {entry.deliverableMetric}
                </p>
              )}
            </div>
          </div>
        </article>
      )}

      <nav
        aria-label="Career journey, oldest to newest"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 pointer-events-auto"
      >
        <div className="journey-rail relative p5-hud-drop">
          <div aria-hidden="true" className="absolute -inset-1 bg-accent p5-jagged-outer" />
          <div className="relative isolate bg-surface border-2 border-paper p5-jagged-inner px-3 pt-1 pb-2 flex items-start">
        {timeline
          .map((item, index) => ({ item, index }))
          .reverse()
          .map(({ item, index }) => {
            const isActive = shown === index;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`${item.period}: ${item.role}, ${item.organization}`}
                aria-pressed={focus === index}
                onClick={() => focusJourney(focus === index ? null : index)}
                onMouseEnter={() => setJourneyHover(index)}
                onMouseLeave={() => setJourneyHover(null)}
                onFocus={() => setJourneyHover(index)}
                onBlur={() => setJourneyHover(null)}
                className="journey-stop group relative flex flex-col items-center gap-2 px-4 pt-2 min-h-11 cursor-pointer focus:outline-none"
              >
                <span
                  aria-hidden="true"
                  className={`relative w-3 h-3 rotate-45 border-2 transition-[transform,background-color] duration-100 group-focus-visible:outline-2 group-focus-visible:outline-offset-4 group-focus-visible:outline-accent-2 ${
                    isActive ? 'bg-accent border-paper scale-125' : index === 0 ? 'bg-paper border-paper' : 'bg-surface border-zinc-400'
                  }`}
                />
                <span className={`${PERIOD} ${isActive ? 'text-paper' : 'text-zinc-300'}`}>
                  {item.period}
                </span>
              </button>
            );
          })}
          </div>
        </div>
      </nav>
    </main>
  );
}

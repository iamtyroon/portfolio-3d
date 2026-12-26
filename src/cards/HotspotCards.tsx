import React from 'react';
import { usePortfolioStore } from '../core/store';
import {
  ExternalLink,
  GitBranch,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';

/*
 * Shared type & motion conventions for every card:
 *   LABEL  small condensed caps for tags and metadata
 *   BODY   readable sans for paragraphs
 *   TITLE  heavy condensed italic for headlines
 *   FAST   interactive elements react quicker than decoration
 * Tilt is reserved for headlines and the currently selected item.
 */
const LABEL = 'font-sans text-xs font-semibold uppercase tracking-wide [font-stretch:75%]';
const BODY = 'font-sans text-sm leading-relaxed';
const TITLE = 'font-display';
const FAST = 'transition-colors duration-100';

/**
 * Cut-out headline: letters alternate between paper, accent and ink blocks.
 */
export const P5RansomText: React.FC<{
  text: string;
  sizeClass?: string;
}> = ({ text, sizeClass = 'text-base sm:text-lg' }) => {
  return (
    <span className="inline-flex flex-wrap items-center gap-[2px] font-display uppercase tracking-tight select-none">
      {text.split('').map((ch, idx) => {
        if (ch === ' ') {
          return <span key={idx} className="w-2" />;
        }
        const styleMode = idx % 4;
        const rot = idx % 2 === 0 ? '-rotate-3' : 'rotate-2';
        const bgClass =
          styleMode === 0
            ? 'bg-paper text-ink border border-ink'
            : styleMode === 1
            ? 'bg-accent text-paper border border-paper'
            : styleMode === 2
            ? 'bg-ink text-paper border border-paper'
            : 'bg-paper text-accent border border-ink';
        return (
          <span
            key={idx}
            className={`inline-block px-1 py-0 leading-tight ${sizeClass} ${rot} ${bgClass} shadow-[2px_2px_0px_var(--color-ink)]`}
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
};

/**
 * 3. Hand -> detail screen for the card that flew out of the card orbit and flipped.
 * Sized to the landed 3D card (2:3, 60vh tall) and revealed after its flip.
 */
export const ProjectDetailCard: React.FC = () => {
  const { config, activeProjectIndex, nextProject, prevProject, closeProject } =
    usePortfolioStore();

  const projects = config.projects;
  const project = projects[activeProjectIndex] || projects[0];
  if (!project) return null;

  const rise = (step: number) => ({ animationDelay: `${120 + step * 70}ms` });

  return (
    <article
      key={project.id}
      aria-label={project.title}
      className="project-card fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-auto h-[60vh] aspect-[2/3] max-w-[92vw] text-paper shadow-[12px_14px_0px_var(--color-accent)] p-4 flex flex-col overflow-y-auto overflow-x-hidden animate-card-land"
    >
      {/* Decor: accent slash + numeral watermark echo the 3D card face; sheen sweeps on land */}
      <div aria-hidden="true" className="project-card-slash" />
      <div aria-hidden="true" className={`project-card-num ${TITLE}`}>
        {String(activeProjectIndex + 1).padStart(2, '0')}
      </div>
      <div aria-hidden="true" className="project-card-sheen" />

      <div className="card-rise relative flex items-center justify-between gap-2 mb-3" style={rise(0)}>
        <span className={`px-2 py-0.5 bg-paper text-ink ${LABEL}`}>
          {project.cardCode} · {project.year}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={prevProject}
            aria-label="Previous project"
            className={`p-1 bg-paper hover:bg-accent text-ink hover:text-paper cursor-pointer ${FAST}`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className={`px-2 py-0.5 border border-paper ${LABEL}`}>
            {activeProjectIndex + 1}/{projects.length}
          </span>
          <button
            type="button"
            onClick={nextProject}
            aria-label="Next project"
            className={`p-1 bg-paper hover:bg-accent text-ink hover:text-paper cursor-pointer ${FAST}`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={closeProject}
            aria-label="Close project and return card"
            className={`ml-1 p-1 bg-accent hover:bg-paper text-paper hover:text-ink cursor-pointer ${FAST}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="card-rise relative p-2.5 bg-paper text-ink border-[3px] border-ink mb-3 -rotate-1 shadow-[5px_5px_0px_var(--color-ink)]"
        style={rise(1)}
      >
        <P5RansomText text={project.title} sizeClass="text-sm sm:text-base" />
        <div className={`${LABEL} text-accent mt-1.5`}>{project.subtitle}</div>
      </div>

      <div
        className="card-rise relative p-2.5 bg-ink/70 backdrop-blur-sm border-2 border-paper space-y-2 mb-3 flex-1"
        style={rise(2)}
      >
        <div className={`${LABEL} text-accent-2`}>{project.role}</div>
        <p className={`${BODY} text-paper`}>{project.summary}</p>
        <div className="text-sm font-semibold text-accent border-l-4 border-accent pl-2">
          {project.impactMetric}
        </div>
        <div className="flex flex-wrap gap-1">
          {project.tech.map((t) => (
            <span
              key={t}
              className="px-1.5 py-0.5 font-sans text-xs [font-stretch:75%] text-ink bg-accent-2 -skew-x-6"
            >
              {t}
            </span>
          ))}
        </div>
      </div>

      <div className="card-rise relative flex items-center gap-2" style={rise(3)}>
        <a
          href={project.liveUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex-1 py-1.5 px-2.5 bg-accent hover:bg-paper text-paper hover:text-ink border-2 border-paper text-center inline-flex items-center justify-center gap-1.5 ${LABEL} ${FAST}`}
        >
          Live <ExternalLink className="w-3.5 h-3.5" />
        </a>
        <a
          href={project.repoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex-1 py-1.5 px-2.5 bg-paper hover:bg-accent-2 text-ink border-2 border-ink text-center inline-flex items-center justify-center gap-1.5 ${LABEL} ${FAST}`}
        >
          <GitBranch className="w-3.5 h-3.5" /> Code
        </a>
      </div>
    </article>
  );
};

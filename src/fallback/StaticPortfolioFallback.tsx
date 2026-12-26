import React, { useEffect } from 'react';
import { ExternalLink, GitBranch, Mail } from 'lucide-react';
import { LABEL, Rating } from '../cards/skills/SkillParts';
import type { SkillNode } from '../config/schema';
import { usePortfolioStore } from '../core/store';

// Same type system as the 3D overlay (see HotspotCards.tsx)
const BODY = 'font-sans text-sm leading-relaxed';
const TITLE = 'font-display';
const FAST = 'transition-colors duration-100';

const SectionTitle: React.FC<{ index: number; children: React.ReactNode }> = ({
  index,
  children,
}) => (
  <h2 className="inline-flex items-baseline gap-2 px-3 py-1 bg-accent text-paper border-[3px] border-ink -rotate-1 shadow-[4px_4px_0px_var(--color-ink)]">
    <span className={LABEL}>0{index}</span>
    <span className={`${TITLE} text-2xl uppercase`}>{children}</span>
  </h2>
);

const SkillList: React.FC<{ nodes: SkillNode[] }> = ({ nodes }) => (
  <ul className="space-y-1.5">
    {nodes.map((n) => (
      <li key={n.id} className="border-t border-zinc-700 pt-1.5 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">{n.label}</span>
          <Rating node={n} />
        </div>
        {!!n.children?.length && (
          <div className="mt-1.5 pl-4">
            <SkillList nodes={n.children} />
          </div>
        )}
      </li>
    ))}
  </ul>
);

/**
 * Static page for phones, narrow windows and browsers without WebGL.
 * Shows the same config content as the 3D stage, in the same visual language.
 */
export const StaticPortfolioFallback: React.FC<{ hint?: string }> = ({ hint }) => {
  const { config } = usePortfolioStore();
  const { site, projects, skills, socials, timeline, dialogue, theme } = config;

  // The 3D overlay normally sets these; this page renders without it.
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--color-accent', theme.accentColor);
    root.setProperty('--color-accent-2', theme.secondaryAccent);
  }, [theme.accentColor, theme.secondaryAccent]);

  return (
    <div className="min-h-screen bg-ink text-paper px-5 py-10 md:px-12 md:py-16">
      <div className="max-w-4xl mx-auto space-y-12">
        <header className="space-y-3">
          <span className={`inline-block px-2 py-0.5 bg-paper text-ink ${LABEL}`}>
            {site.conferenceBadge}
          </span>
          <h1 className={`${TITLE} text-5xl md:text-6xl text-paper leading-none`}>{site.name}</h1>
          <p className="text-lg font-semibold text-accent">{site.title}</p>
          <p className={`${LABEL} normal-case text-accent-2`}>{site.location}</p>
          <p className={`${BODY} text-base text-zinc-200 max-w-2xl`}>{site.bio}</p>
          {hint && <p className={`${LABEL} normal-case text-zinc-400`}>{hint}</p>}
        </header>

        <section aria-label="Highlights" className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {site.metrics.map((m) => (
            <div key={m.label} className="p-4 bg-surface border-2 border-paper p5-jagged-inner">
              <div className={`${LABEL} text-zinc-400 mb-1`}>{m.label}</div>
              <div className="text-base font-semibold tabular-nums">{m.value}</div>
            </div>
          ))}
        </section>

        <section aria-label="Interview" className="space-y-5">
          <SectionTitle index={1}>Interview</SectionTitle>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
            {dialogue.map((entry) => (
              <div key={entry.id}>
                <h3 className={`${TITLE} text-xl leading-tight`}>{entry.question}</h3>
                <p className="text-sm font-semibold text-accent-2 mt-1">{entry.highlight}</p>
                <p className={`${BODY} text-zinc-200`}>{entry.reply}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Projects" className="space-y-5">
          <SectionTitle index={2}>Projects</SectionTitle>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => (
              <article
                key={p.id}
                className="p-4 bg-surface border-4 border-paper shadow-[8px_8px_0px_var(--color-accent)] flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className={`${LABEL} text-zinc-400`}>
                    {p.cardCode} · {p.year} · {p.role}
                  </div>
                  <h3 className={`${TITLE} text-2xl uppercase leading-tight`}>{p.title}</h3>
                  <p className={`${LABEL} text-accent`}>{p.subtitle}</p>
                  <p className={`${BODY} text-zinc-200`}>{p.summary}</p>
                  <p className="text-sm font-semibold text-accent-2">{p.impactMetric}</p>
                  <p className={`${LABEL} normal-case text-zinc-400`}>{p.tech.join(' · ')}</p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={p.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex-1 py-1.5 px-2.5 bg-accent hover:bg-paper text-paper hover:text-ink border-2 border-paper inline-flex items-center justify-center gap-1.5 ${LABEL} ${FAST}`}
                  >
                    Live <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={p.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex-1 py-1.5 px-2.5 bg-paper hover:bg-accent-2 text-ink border-2 border-ink inline-flex items-center justify-center gap-1.5 ${LABEL} ${FAST}`}
                  >
                    <GitBranch className="w-3.5 h-3.5" /> Code
                  </a>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section aria-label="Skills" className="space-y-5">
          <SectionTitle index={3}>Skills</SectionTitle>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {skills.map((group) => (
              <div key={group.id} className="p-4 bg-surface border-2 border-paper p5-jagged-inner">
                <h3 className={`${TITLE} text-xl uppercase`}>{group.label}</h3>
                {group.description && <p className={`${BODY} text-zinc-400`}>{group.description}</p>}
                <div className="mt-3">
                  <Rating node={group} />
                  <SkillList nodes={group.children ?? []} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Journey" className="space-y-5">
          <SectionTitle index={4}>Journey</SectionTitle>
          <div className="space-y-3">
            {timeline.map((t) => (
              <div key={t.id} className="p-4 bg-surface border-[3px] border-ink p5-jagged-inner">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span className={`px-2 py-0.5 bg-accent text-paper tabular-nums ${LABEL}`}>
                    {t.period}
                  </span>
                  <span className={`${LABEL} text-accent-2`}>{t.location}</span>
                </div>
                <h3 className={`${TITLE} text-lg`}>
                  {t.role} · {t.organization}
                </h3>
                <p className={`${BODY} text-zinc-200`}>{t.highlight}</p>
                <p className="text-sm font-semibold text-accent-2 mt-1">{t.deliverableMetric}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="pt-8 border-t-2 border-paper/20 space-y-4">
          <div className="flex flex-wrap gap-2">
            {socials.map((s) => (
              <a
                key={s.id}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`p5-jagged-btn px-3.5 py-2 bg-surface hover:bg-accent text-paper border border-zinc-700 whitespace-nowrap ${LABEL} normal-case`}
              >
                {s.platform} · {s.handle}
              </a>
            ))}
          </div>
          <a
            href={`mailto:${site.email}`}
            className={`inline-flex items-center gap-2 text-accent-2 hover:text-paper ${LABEL} normal-case ${FAST}`}
          >
            <Mail className="w-4 h-4" />
            {site.email}
          </a>
        </footer>
      </div>
    </div>
  );
};

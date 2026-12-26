import React, { useEffect, useRef } from 'react';
import { ArrowDownRight, ExternalLink, X } from 'lucide-react';
import type { ProjectItem } from '../../config/schema';
import { usesSkill, type FlatSkill } from '../../core/skillData';
import { usePortfolioStore } from '../../core/store';
import { FAST, FOCUS, LABEL, Rating } from './SkillParts';

interface SkillPanelProps {
  skill: FlatSkill;
  /** Names of the groups it is in, outermost first. */
  groups: string[];
  projects: ProjectItem[];
  onClose: () => void;
}

const LINK = `inline-flex items-center gap-1.5 font-semibold underline decoration-accent decoration-2 underline-offset-4 hover:text-accent ${FAST} ${FOCUS}`;

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-3.5">
      <h3 className="font-sans text-xs font-semibold text-ink/70">{title}</h3>
      <div className="mt-0.5 font-sans text-sm leading-snug">{children}</div>
    </section>
  );
}

/** What one skill means and where it was used. Sections without content are left out. */
export function SkillPanel({ skill, groups, projects, onClose }: SkillPanelProps) {
  const { node } = skill;
  const project = usePortfolioStore((s) => s.skillProject);
  const setSkillProject = usePortfolioStore((s) => s.setSkillProject);
  const leaveForProject = usePortfolioStore((s) => s.leaveForProject);
  const usedIn = projects.filter((p) => usesSkill(skill, p.id));
  const panel = useRef<HTMLElement>(null);

  // Read it next, wherever the click came from; closing hands the focus back
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={node.label}
      className="fixed right-6 top-1/2 -translate-y-1/2 w-[300px] pointer-events-auto focus:outline-none"
    >
      <div className="skill-panel p5-hud-drop">
        <div className="p5-jagged-inner bg-paper text-ink border-[3px] border-ink px-5 pt-4 pb-5 max-h-[calc(100vh-170px)] overflow-y-auto">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-sans text-xl font-bold leading-tight break-words min-w-0">{node.label}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className={`p-2 bg-ink text-paper hover:bg-accent cursor-pointer ${FAST} ${FOCUS}`}>
              <X className="w-4 h-4" />
            </button>
          </div>
          {groups.length > 0 && <p className="mt-1 font-sans text-xs font-semibold text-accent">{groups.join(' / ')}</p>}
          {node.description && <p className="mt-3 font-sans text-sm leading-snug">{node.description}</p>}
          {node.usage && <Part title="How I use it">{node.usage}</Part>}
          {(node.proficiency !== undefined || node.proficiencyNote) && (
            <Part title="How well I know it">
              <Rating node={node} />
            </Part>
          )}
          {usedIn.length > 0 && (
            <Part title="Used in">
              <ul className="mt-1 space-y-1.5">
                {usedIn.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-pressed={project === p.id}
                      onClick={() => setSkillProject(project === p.id ? null : p.id)}
                      className={`p5-tag-slash px-3 py-1 text-paper cursor-pointer ${LABEL} ${FOCUS} ${FAST} ${project === p.id ? 'bg-accent' : 'bg-ink hover:bg-accent'}`}
                    >
                      {p.title}
                    </button>
                    <button
                      type="button"
                      aria-label={`Go to ${p.title}`}
                      onClick={() => leaveForProject(p.id)}
                      className={`inline-flex items-center gap-1 px-1.5 py-1 font-semibold cursor-pointer hover:text-accent ${FAST} ${FOCUS}`}
                    >
                      Go to it <ArrowDownRight className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </Part>
          )}
          {!!node.evidence?.length && (
            <Part title="See for yourself">
              <ul className="mt-1 space-y-1">
                {node.evidence.map((link) => (
                  <li key={link.url}>
                    <a href={link.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                      {link.label} <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </li>
                ))}
              </ul>
            </Part>
          )}
          {node.repo && (
            <Part title={`${node.label} on GitHub`}>
              <a href={`https://github.com/${node.repo}`} target="_blank" rel="noopener noreferrer" className={LINK}>
                {node.repo} <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </Part>
          )}
        </div>
      </div>
    </aside>
  );
}

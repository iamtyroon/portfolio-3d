import React, { useState } from 'react';
import type { ProjectItem } from '../../config/schema';
import { rankSkills, type FlatSkill, type SkillOrder } from '../../core/skillData';
import { usePortfolioStore } from '../../core/store';
import { FAST, FOCUS, LABEL, ratingText } from './SkillParts';

interface SkillBarsProps {
  skills: FlatSkill[];
  projects: ProjectItem[];
}

const ORDERS: { id: SkillOrder; label: string }[] = [
  { id: 'proficiency', label: 'Proficiency' },
  { id: 'projects', label: 'Projects' },
  { id: 'name', label: 'A to Z' },
];

/** Every skill on one scale, beside the throne. The project filter is the one all views share. */
export function SkillBars({ skills, projects }: SkillBarsProps) {
  const project = usePortfolioStore((s) => s.skillProject);
  const selected = usePortfolioStore((s) => s.skillSelected);
  const activateSkill = usePortfolioStore((s) => s.activateSkill);
  const hasRatings = skills.some((s) => s.node.proficiency !== undefined);
  // Without a single rating the honest ranking is by where a skill was really used
  const [order, setOrder] = useState<SkillOrder>(hasRatings ? 'proficiency' : 'projects');
  const [discipline, setDiscipline] = useState<string | null>(null);

  const rows = rankSkills(skills, projects, { order, discipline, project });
  const showsUses = order === 'projects' || (order === 'name' && !hasRatings);
  const mostUses = Math.max(1, ...rankSkills(skills, projects, { order, discipline: null, project: null }).map((r) => r.uses));

  return (
    <section
      aria-label="Skills, ranked"
      className={`skill-bars fixed top-20 bottom-6 left-[44%] ${selected ? 'right-[350px]' : 'right-[8%]'} pointer-events-auto flex flex-col text-ink`}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-3 border-b-[3px] border-ink">
        <div role="group" aria-label="Sort by" className="flex">
          {ORDERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={order === id}
              onClick={() => setOrder(id)}
              className={`p5-tag-slash px-3.5 py-1.5 cursor-pointer ${LABEL} ${FAST} ${FOCUS} ${order === id ? 'bg-ink text-paper' : 'hover:bg-paper'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 font-sans text-sm font-semibold">
          In
          <select
            value={discipline ?? ''}
            onChange={(e) => setDiscipline(e.target.value || null)}
            className={`bg-paper border-2 border-ink px-2 py-1 font-semibold cursor-pointer ${FOCUS}`}
          >
            <option value="">every discipline</option>
            {skills
              .filter((s) => s.isGroup)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {' '.repeat(s.depth - 1) + s.node.label}
                </option>
              ))}
          </select>
        </label>
      </div>
      {!hasRatings && (
        <p className="mt-2 font-sans text-sm font-semibold">
          {order === 'proficiency' ? 'No skill is rated yet.' : 'The bars show how many projects used each skill.'}
        </p>
      )}
      <ol className="mt-2 flex-1 overflow-y-auto pr-3">
        {rows.map(({ skill, uses }) => {
          const share = showsUses ? uses / mostUses : (skill.node.proficiency ?? 0) / 5;
          const value = showsUses ? `${uses} ${uses === 1 ? 'project' : 'projects'}` : (ratingText(skill.node) ?? 'Not rated');
          const isSelected = selected === skill.id;
          return (
            <li key={skill.id}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => activateSkill(skill.id)}
                className={`group w-full grid grid-cols-[128px_1fr_88px] items-center gap-3 py-[5px] text-left cursor-pointer ${FOCUS}`}
              >
                <span className={`font-sans text-sm font-bold truncate group-hover:underline ${isSelected ? 'underline' : ''}`}>{skill.node.label}</span>
                <span aria-hidden="true" className="relative h-[11px] border-b-2 border-ink/35">
                  <span
                    className={`skill-bar absolute inset-0 origin-left ${isSelected ? 'bg-accent' : 'bg-ink group-hover:bg-accent'}`}
                    style={{ transform: `scaleX(${share})` }}
                  />
                </span>
                <span className="font-sans text-xs font-semibold tabular-nums">{value}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {!rows.length && (
        <p className="flex-1 font-sans text-sm font-semibold">That project used nothing from this discipline. Pick another one, or show all projects.</p>
      )}
    </section>
  );
}

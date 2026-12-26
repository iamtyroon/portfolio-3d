import React from 'react';
import type { SkillNode } from '../../config/schema';

export const LABEL = 'font-sans text-xs font-semibold uppercase tracking-wide [font-stretch:75%]';
export const FAST = 'transition-colors duration-100';
export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-2';

/** Corners of a flat hexagon standing on its point. */
export const hexagon = (size: number): string =>
  Array.from({ length: 6 }, (_, i) => {
    const angle = ((i * 60 - 90) * Math.PI) / 180;
    return `${(Math.cos(angle) * size).toFixed(2)},${(Math.sin(angle) * size).toFixed(2)}`;
  }).join(' ');

const MARK = hexagon(6);

export const ratingText = ({ proficiency, proficiencyNote }: SkillNode): string | null =>
  [proficiency !== undefined ? `${proficiency} out of 5` : null, proficiencyNote].filter(Boolean).join(', ') || null;

/** The owner's own rating as five hexagons. Renders nothing for an unrated skill. */
export function Rating({ node }: { node: SkillNode }) {
  const { proficiency, proficiencyNote } = node;
  if (proficiency === undefined && !proficiencyNote) return null;
  return (
    <span className="inline-flex items-center gap-2">
      {proficiency !== undefined && (
        <svg role="img" aria-label={`Rated ${proficiency} out of 5`} width="72" height="14" viewBox="0 0 72 14">
          {[0, 1, 2, 3, 4].map((i) => {
            const share = Math.min(1, Math.max(0, proficiency - i));
            return (
              <g key={i} transform={`translate(${7 + i * 14.4} 7)`}>
                {share > 0 && <polygon points={MARK} className="fill-accent" fillOpacity={share} />}
                <polygon points={MARK} fill="none" className="stroke-current" strokeWidth="1.4" />
              </g>
            );
          })}
        </svg>
      )}
      {proficiencyNote && <span className="font-sans text-xs font-semibold">{proficiencyNote}</span>}
    </span>
  );
}

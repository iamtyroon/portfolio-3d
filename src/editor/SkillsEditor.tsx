import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { SkillNode } from '../config/schema';
import { flattenSkills } from '../core/skillData';
import { usePortfolioStore } from '../core/store';

const FIELD = 'w-full bg-ink border border-zinc-700 rounded px-2 py-1 text-paper font-sans [font-stretch:75%]';
const ICON_BUTTON = 'p-1 rounded text-zinc-400 hover:text-paper cursor-pointer';

const replaceAt = <T,>(list: T[], index: number, value: T): T[] => list.map((v, i) => (i === index ? value : v));

/** Runs `edit` on the list of siblings that holds `id`, wherever it is. */
const editSiblings = (nodes: SkillNode[], id: string, edit: (siblings: SkillNode[], index: number) => SkillNode[]): SkillNode[] => {
  const index = nodes.findIndex((n) => n.id === id);
  if (index >= 0) return edit(nodes, index);
  return nodes.map((n) => (n.children ? { ...n, children: editSiblings(n.children, id, edit) } : n));
};

/** The skill tree: click a row to edit it. The graph behind the panel reflows as you type. */
export function SkillsEditor() {
  const skills = usePortfolioStore((s) => s.config.skills);
  const projects = usePortfolioStore((s) => s.config.projects);
  const updateConfig = usePortfolioStore((s) => s.updateConfig);
  const [openId, setOpenId] = useState<string | null>(null);

  const setSkills = (next: SkillNode[]) => updateConfig((d) => ({ ...d, skills: next }));
  const patch = (id: string, change: Partial<SkillNode>) =>
    setSkills(editSiblings(skills, id, (list, i) => replaceAt(list, i, { ...list[i], ...change })));
  const move = (id: string, step: -1 | 1) =>
    setSkills(
      editSiblings(skills, id, (list, i) => {
        const to = i + step;
        return to < 0 || to >= list.length ? list : replaceAt(replaceAt(list, i, list[to]), to, list[i]);
      })
    );
  const remove = (id: string) => setSkills(editSiblings(skills, id, (list, i) => list.filter((_, at) => at !== i)));
  const add = (parentId: string | null) => {
    const ids = new Set(flattenSkills(skills).map((s) => s.id));
    let n = ids.size + 1;
    while (ids.has(`skill-${n}`)) n++;
    const node: SkillNode = { id: `skill-${n}`, label: 'New skill' };
    if (parentId === null) setSkills([...skills, node]);
    else setSkills(editSiblings(skills, parentId, (list, i) => replaceAt(list, i, { ...list[i], children: [...(list[i].children ?? []), node] })));
    setOpenId(node.id);
  };

  /** Clearing a field removes it, so nothing empty is shown on the site. */
  const text = (node: SkillNode, key: 'icon' | 'description' | 'usage' | 'proficiencyNote' | 'repo', label: string, hint = '') => (
    <label className="block">
      <span className="text-zinc-400">{label}</span>
      <input className={FIELD} value={node[key] ?? ''} placeholder={hint} onChange={(e) => patch(node.id, { [key]: e.target.value || undefined })} />
    </label>
  );

  return (
    <div className="space-y-2 font-sans [font-stretch:75%]">
      <p className="text-zinc-400">
        Nest skills as deep as you like. Rate only what you want to claim: an unrated skill shows no score. Evidence links are edited in the config file.
      </p>
      {flattenSkills(skills).map(({ id, node, depth }) => (
        <div key={id} style={{ marginLeft: (depth - 1) * 14 }} className="rounded bg-surface border border-zinc-800">
          <div className="flex items-center gap-0.5 px-2 py-1">
            <button
              type="button"
              aria-expanded={openId === id}
              onClick={() => setOpenId(openId === id ? null : id)}
              className="flex-1 min-w-0 text-left truncate font-semibold text-paper hover:text-accent-2 cursor-pointer"
            >
              {node.label}
            </button>
            <button type="button" aria-label={`Move ${node.label} up`} onClick={() => move(id, -1)} className={ICON_BUTTON}>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button type="button" aria-label={`Move ${node.label} down`} onClick={() => move(id, 1)} className={ICON_BUTTON}>
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button type="button" aria-label={`Add a skill inside ${node.label}`} onClick={() => add(id)} className={ICON_BUTTON}>
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button type="button" aria-label={`Delete ${node.label} and what is inside it`} onClick={() => remove(id)} className={ICON_BUTTON}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {openId === id && (
            <div className="p-2 space-y-2 border-t border-zinc-800">
              <label className="block">
                <span className="text-zinc-400">Name</span>
                <input className={FIELD} value={node.label} onChange={(e) => patch(id, { label: e.target.value })} />
              </label>
              {text(node, 'description', 'What it is')}
              {text(node, 'usage', 'How you use it')}
              <label className="block">
                <span className="text-zinc-400">Your own rating</span>
                <select
                  className={FIELD}
                  value={node.proficiency ?? ''}
                  onChange={(e) => patch(id, { proficiency: e.target.value ? Number(e.target.value) : undefined })}
                >
                  <option value="">Not rated</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} out of 5
                    </option>
                  ))}
                </select>
              </label>
              {text(node, 'proficiencyNote', 'Rating in words')}
              {text(node, 'icon', 'Icon', 'TS or /icons/typescript.svg')}
              <label className="block">
                <span className="text-zinc-400">GitHub repository</span>
                <input
                  className={FIELD}
                  value={node.repo ?? ''}
                  placeholder="owner/repo, or paste its address"
                  onChange={(e) => {
                    const repo = e.target.value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '');
                    patch(id, { repo: repo || undefined });
                  }}
                />
              </label>
              <fieldset>
                <legend className="text-zinc-400">Used in</legend>
                {projects.map((p) => {
                  const used = node.projects ?? [];
                  return (
                    <label key={p.id} className="flex items-center gap-2 text-zinc-200">
                      <input
                        type="checkbox"
                        checked={used.includes(p.id)}
                        onChange={(e) => patch(id, { projects: e.target.checked ? [...used, p.id] : used.filter((u) => u !== p.id) })}
                      />
                      {p.title}
                    </label>
                  );
                })}
              </fieldset>
            </div>
          )}
        </div>
      ))}
      <button type="button" onClick={() => add(null)} className="w-full py-1.5 rounded bg-accent-2 text-ink font-bold cursor-pointer">
        Add a discipline
      </button>
    </div>
  );
}

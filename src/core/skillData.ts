import type { PortfolioConfig, ProjectItem, SkillNode } from '../config/schema.ts';

/** A skill in reading order, with its place in the hierarchy. Every view is built from this list. */
export interface FlatSkill {
  id: string;
  node: SkillNode;
  parentId: string | null;
  /** 1 for a discipline, one more for each level below it. */
  depth: number;
  /** IDs from the discipline down to this node, itself included. */
  path: string[];
  isGroup: boolean;
}

export function flattenSkills(nodes: SkillNode[], parent: FlatSkill | null = null): FlatSkill[] {
  return nodes.flatMap((node) => {
    const flat: FlatSkill = {
      id: node.id,
      node,
      parentId: parent?.id ?? null,
      depth: (parent?.depth ?? 0) + 1,
      path: [...(parent?.path ?? []), node.id],
      isGroup: !!node.children?.length,
    };
    return [flat, ...flattenSkills(node.children ?? [], flat)];
  });
}

/** Every project that at least one skill refers to, in the order of its card. */
export function linkedProjects({ projects, skills }: Pick<PortfolioConfig, 'projects' | 'skills'>): ProjectItem[] {
  const used = new Set(flattenSkills(skills).flatMap(({ node }) => node.projects ?? []));
  return projects.filter((p) => used.has(p.id));
}

export const usesSkill = (skill: FlatSkill, projectId: string): boolean => !!skill.node.projects?.includes(projectId);

/** Skills to light up, plus the groups on the way to them. */
export const withAncestors = (skills: FlatSkill[]): Set<string> => new Set(skills.flatMap((s) => s.path));

/** More skills than fit one screen: only the disciplines start open, and see laidOutSkills. */
const LARGE = 60;
export function initiallyCollapsed(skills: FlatSkill[]): string[] {
  return skills.length <= LARGE ? [] : skills.filter((s) => s.isGroup && s.depth > 1).map((s) => s.id);
}

export const isFoldedAway = (skill: FlatSkill, collapsed: string[]): boolean => skill.path.slice(0, -1).some((id) => collapsed.includes(id));

/**
 * The skills that get a place on the map. Normally all of them, so folding a branch moves nothing. A
 * large graph would put everything far apart that way, so it only makes room for what is open.
 */
export const laidOutSkills = (skills: FlatSkill[], collapsed: string[]): FlatSkill[] =>
  skills.length <= LARGE ? skills : skills.filter((s) => !isFoldedAway(s, collapsed));

export type SkillOrder = 'proficiency' | 'projects' | 'name';

export interface RankedSkill {
  skill: FlatSkill;
  /** Known projects that used it. */
  uses: number;
}

/** The bars: skills only, not the groups they are in. Unrated skills come after every rated one. */
export function rankSkills(
  skills: FlatSkill[],
  projects: ProjectItem[],
  { order, discipline, project }: { order: SkillOrder; discipline: string | null; project: string | null }
): RankedSkill[] {
  const rows = skills
    .filter((s) => !s.isGroup || s.node.proficiency !== undefined)
    .filter((s) => (!discipline || s.path.includes(discipline)) && (!project || usesSkill(s, project)))
    .map((skill) => ({ skill, uses: projects.filter((p) => usesSkill(skill, p.id)).length }));
  const byName = (a: RankedSkill, b: RankedSkill) => a.skill.node.label.localeCompare(b.skill.node.label);
  const byRating = (a: RankedSkill, b: RankedSkill) => (b.skill.node.proficiency ?? 0) - (a.skill.node.proficiency ?? 0);
  const byUses = (a: RankedSkill, b: RankedSkill) => b.uses - a.uses;
  if (order === 'name') return rows.sort(byName);
  const [first, second] = order === 'projects' ? [byUses, byRating] : [byRating, byUses];
  return rows.sort((a, b) => first(a, b) || second(a, b) || byName(a, b));
}

/** What a small hexagon shows when no icon is set: "GitHub Actions" is GA, "React" is Re. */
export function skillInitials(label: string): string {
  const words = label.split(/[\s.\-/]+/).filter(Boolean);
  return words.length > 1 ? words.slice(0, 2).map((w) => w[0].toUpperCase()).join('') : label.slice(0, 2);
}

/** Whether a migrated tech stack is still the one the site shipped with, so nothing is lost by updating it. */
export function isUntouchedStack(migrated: SkillNode[], current: SkillNode[]): boolean {
  const known = new Set(flattenSkills(current).map(({ node }) => `${node.label}|${node.usage}|${node.repo}`));
  return flattenSkills(migrated)
    .filter((s) => !s.isGroup)
    .every(({ node }) => !node.proficiencyNote && known.has(`${node.label}|${node.usage}|${node.repo}`));
}

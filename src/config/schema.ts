import { z } from 'zod';

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const BoneRotationsSchema = z.record(z.string(), Vec3Schema);
export type BoneRotations = z.infer<typeof BoneRotationsSchema>;

export const CameraShotSchema = z.object({
  position: Vec3Schema,
  target: Vec3Schema,
  controlOffset: Vec3Schema.optional(),
  fov: z.number().min(20).max(90),
  rollDeg: z.number().default(3.5),
  dofFocusDistance: z.number().default(2.5),
  dofBokehScale: z.number().default(3.0),
});
export type CameraShot = z.infer<typeof CameraShotSchema>;

export const HotspotTimingSchema = z.object({
  poseDuration: z.number().min(0.2).max(3.0).default(0.9),
  cameraDelay: z.number().min(0.0).max(1.5).default(0.2),
  cameraDuration: z.number().min(0.4).max(4.0).default(1.8),
  dofStartTime: z.number().min(0.2).max(4.0).default(1.6),
  cardStartTime: z.number().min(0.2).max(8.0).default(1.8),
  reverseDuration: z.number().min(0.3).max(3.0).default(1.2),
  easing: z.enum(['expoInOut', 'cubicInOut', 'quartOut']).default('expoInOut'),
});
export type HotspotTiming = z.infer<typeof HotspotTimingSchema>;

export const HotspotIdSchema = z.enum(['glasses', 'phone', 'hand', 'shoes', 'rocks']);
export type HotspotId = z.infer<typeof HotspotIdSchema>;

export const HotspotConfigSchema = z.object({
  id: HotspotIdSchema,
  shortcutKey: z.string(),
  label: z.string(),
  subtitle: z.string(),
  socketBone: z.string(),
  socketOffset: Vec3Schema,
  poseId: z.string(),
  cameraShot: CameraShotSchema,
  timing: HotspotTimingSchema,
});

export const ProjectItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string(),
  year: z.string(),
  role: z.string(),
  summary: z.string(),
  impactMetric: z.string(),
  tech: z.array(z.string()),
  repoUrl: z.string(),
  liveUrl: z.string(),
  cardCode: z.string(),
  /** The latest main project: held in the hand while the rest orbit. Defaults to the first. */
  featured: z.boolean().optional(),
});
export type ProjectItem = z.infer<typeof ProjectItemSchema>;

/** Links leave the site, so only schemes that cannot run code. */
const LinkUrlSchema = z.string().regex(/^(https?:\/\/|mailto:|\/(?!\/))/i, 'Use a http(s), mailto or site link');

/** One skill or group of skills. Nest `children` as deep as you like; the graph lays itself out. */
export interface SkillNode {
  /** Unique and stable: links, collapsed branches and saved drafts refer to it. */
  id: string;
  label: string;
  /** One to three letters, or the path of an image. Defaults to the label's initials. */
  icon?: string;
  /** What it is. */
  description?: string;
  /** How you use it. */
  usage?: string;
  /** Self-assessed, 1 to 5. Leave it out rather than guess: nothing is shown then. */
  proficiency?: number;
  /** The rating in your own words. Works without a number too. */
  proficiencyNote?: string;
  /** The technology's own GitHub repository, as `owner/repo`. */
  repo?: string;
  /** IDs of the `projects` that used it. */
  projects?: string[];
  /** Links that show you using it. */
  evidence?: { label: string; url: string }[];
  children?: SkillNode[];
}

export const SkillNodeSchema: z.ZodType<SkillNode> = z.object({
  id: z.string().min(1),
  label: z.string(),
  icon: z.string().optional(),
  description: z.string().optional(),
  usage: z.string().optional(),
  proficiency: z.number().min(1).max(5).optional(),
  proficiencyNote: z.string().optional(),
  repo: z.string().optional(),
  projects: z.array(z.string()).optional(),
  evidence: z.array(z.object({ label: z.string(), url: LinkUrlSchema })).optional(),
  children: z.lazy(() => z.array(SkillNodeSchema)).optional(),
});

const hasUniqueIds = (nodes: SkillNode[], seen = new Set<string>()): boolean =>
  nodes.every((n) => !seen.has(n.id) && !!seen.add(n.id) && hasUniqueIds(n.children ?? [], seen));

/** Configs and drafts from before the skill graph kept the tech stack as `rocks` with `chunks`. */
const LegacyRocksSchema = z.array(
  z.object({
    id: z.string(),
    label: z.string(),
    subtitle: z.string().optional(),
    chunks: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        note: z.string().optional(),
        proficiency: z.string().optional(),
        githubRepo: z.string().optional(),
      })
    ),
  })
);

/** Carries every word over. A rating in words stays words: it is never turned into a number. */
function migrateLegacyRocks(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || 'skills' in raw || !('rocks' in raw)) return raw;
  const { rocks, ...rest } = raw;
  const legacy = LegacyRocksSchema.safeParse(rocks);
  if (!legacy.success) return raw;
  const skills: SkillNode[] = legacy.data.map((rock) => ({
    id: rock.id,
    label: rock.label,
    description: rock.subtitle,
    children: rock.chunks.map((chunk) => ({
      id: chunk.id,
      label: chunk.name,
      usage: chunk.note,
      // 'Proficiency' was the template's placeholder
      proficiencyNote: chunk.proficiency === 'Proficiency' ? undefined : chunk.proficiency,
      repo: chunk.githubRepo,
    })),
  }));
  return { ...rest, skills };
}

export const SocialLinkSchema = z.object({
  id: z.string(),
  platform: z.string(),
  handle: z.string(),
  url: z.string(),
  FollowersOrStat: z.string(),
  badgeColor: z.string(),
  /** YouTube: channel ID (starts with UC). X: link to a post to pin on the profile. */
  embed: z.string().optional(),
});
export type SocialLink = z.infer<typeof SocialLinkSchema>;

export const TimelineEntrySchema = z.object({
  id: z.string(),
  period: z.string(),
  role: z.string(),
  organization: z.string(),
  location: z.string(),
  highlight: z.string(),
  deliverableMetric: z.string(),
});

export const InterviewMoodSchema = z.enum(['confident', 'inviting', 'shrug', 'easy', 'wince', 'relaxed']);
export type InterviewMood = z.infer<typeof InterviewMoodSchema>;

export const DialogueEntrySchema = z.object({
  id: z.string(),
  question: z.string(),
  reply: z.string(),
  /** The answer in a few words, for a visitor who only skims. */
  highlight: z.string(),
  /** How he reacts, and the camera angle that goes with it (see core/interview.ts). */
  mood: InterviewMoodSchema.default('confident'),
  /** The section that backs the answer up. */
  cta: z.object({ label: z.string(), hotspot: HotspotIdSchema }).optional(),
});

export const ThemeConfigSchema = z.object({
  backdropColor: z.string(),
  mannequinColor: z.string(),
  mannequinShadeColor: z.string(),
  outlineColor: z.string(),
  outlineThickness: z.number().min(0).max(0.02),
  halftoneIntensity: z.number().min(0).max(1),
  accentColor: z.string(),
  secondaryAccent: z.string(),
});
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>;

const PortfolioConfigShape = z.object({
  site: z.object({
    name: z.string(),
    title: z.string(),
    location: z.string(),
    conferenceBadge: z.string(),
    bio: z.string(),
    email: z.string(),
    metrics: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
      })
    ),
  }),
  theme: ThemeConfigSchema,
  openingCinematic: z.object({
    duration: z.number().min(0.5).max(8.0),
    startPosition: Vec3Schema,
    startTarget: Vec3Schema,
    midControlPoint: Vec3Schema,
  }),
  homeCamera: CameraShotSchema,
  character: z.object({
    modelUrl: z.string(),
    // Defaulted so editor drafts saved before the throne still load
    throneModelUrl: z.string().default('/models/throne.glb'),
    propsModelUrl: z.string(),
    position: Vec3Schema,
    rotationY: z.number(),
    scale: z.number(),
    boneMap: z.record(z.string(), z.string()),
  }),
  poses: z.record(z.string(), BoneRotationsSchema),
  hotspots: z.array(HotspotConfigSchema),
  projects: z.array(ProjectItemSchema),
  skills: z.array(SkillNodeSchema).refine((nodes) => hasUniqueIds(nodes), 'Two skills share an ID'),
  socials: z.array(SocialLinkSchema),
  timeline: z.array(TimelineEntrySchema),
  dialogue: z.array(DialogueEntrySchema).min(1),
});

export const PortfolioConfigSchema = z.preprocess(migrateLegacyRocks, PortfolioConfigShape);
export type PortfolioConfig = z.infer<typeof PortfolioConfigShape>;

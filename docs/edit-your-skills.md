# Edit Your Skill Graph

Hotspot 5 draws your skills on the floor around the throne. Everything in it comes from `skills` in `src/config/portfolio.config.ts`, and it lays itself out: add, remove, nest or reorder skills and the graph, the tree and the bars all follow. There are no coordinates to set.

```ts
skills: [
  {
    id: 'game-development',
    label: 'Game Development',
    children: [
      {
        id: 'godot',
        label: 'Godot',
        description: 'An open-source engine for 2D and 3D games.',
        usage: 'I prototype every game idea in it first.',
        proficiency: 4,
        projects: ['project-three'],
        evidence: [{ label: 'Play the demo', url: 'https://example.com/demo' }],
      },
    ],
  },
],
```

| Field | Meaning |
| :--- | :--- |
| `id` | Unique and stable. Two skills cannot share one. |
| `label` | The name on the map. |
| `children` | More skills or groups, as deep as you like. A node with children is a group. |
| `icon` | One to three letters, or the path of an image in `public/`. Defaults to the initials. |
| `description` | What it is. Also shown in the tooltip. |
| `usage` | How you use it. |
| `proficiency` | Your own rating, 1 to 5. **Leave it out if you have not rated it**: the site then shows no score, and the bars say "Not rated". |
| `proficiencyNote` | The rating in words, with or without a number. |
| `projects` | IDs from `projects`. Every project named here becomes a filter that ties its skills into a star, and the skill's panel links to the project's card in Hotspot 3. |
| `evidence` | Links that show you using it. |
| `repo` | The technology's own GitHub repository, as `owner/repo`. |

You can edit all of this except `evidence` in the **Skills** tab of the Live Editor (`E` in development).

## Good to know

- The uneven, hand-cut look is seeded by each `id`, so it is the same on every visit. If you dislike where a branch landed, reorder it or change its `id`.
- He slams his fist at 78% of the way up, however long `timing.cameraDuration` is, and the ink starts there. With reduced motion the graph simply appears.
- Above 60 nodes the graph starts with only its disciplines open, and makes room for the branches a visitor opens.
- Older configs and saved drafts with `rocks` and `chunks` are converted when they load.
- The height and pace of the camera are in the `rocks` entry of `hotspots` (`cameraShot.position[1]`, `timing.cameraDuration`, `timing.reverseDuration`).

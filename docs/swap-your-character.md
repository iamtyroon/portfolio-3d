# Swap Your Character (Using the Bone Map)

By default, this template bundles the CC0 **Quaternius Universal Animation Library** mannequin (`public/models/mannequin.glb`), which uses a 53-bone universal humanoid skeleton (`DEF-hips`, `DEF-spine.001`, `DEF-head`, `DEF-upper_arm.L`, etc.) including full finger bones.

Because the pose engine (`src/core/poseEngine.ts`) uses logical bone keys mapped through `character.boneMap` in `src/config/portfolio.config.ts`, you can drop in **any humanoid GLB** (Mixamo, ReadyPlayerMe, Blender Rigify, or Unreal Engine Mannequin) without rewriting a single pose or animation script.

## Step 1: Drop Your `.glb` Into `public/models/`

Place your rigged character at `public/models/my-character.glb` and update `character.modelUrl` in `src/config/portfolio.config.ts`:

```ts
character: {
  modelUrl: '/models/my-character.glb',
  // ...
}
```

## Step 2: Update `character.boneMap`

Map the template's logical bone names to your rig's bone names. For example, if your rig uses **Mixamo** naming:

```ts
boneMap: {
  root: 'Armature',
  hips: 'mixamorigHips',
  spine1: 'mixamorigSpine',
  spine2: 'mixamorigSpine1',
  spine3: 'mixamorigSpine2',
  neck: 'mixamorigNeck',
  head: 'mixamorigHead',
  shoulderL: 'mixamorigLeftShoulder',
  upperArmL: 'mixamorigLeftArm',
  forearmL: 'mixamorigLeftForeArm',
  handL: 'mixamorigLeftHand',
  shoulderR: 'mixamorigRightShoulder',
  upperArmR: 'mixamorigRightArm',
  forearmR: 'mixamorigRightForeArm',
  handR: 'mixamorigRightHand',
  thighL: 'mixamorigLeftUpLeg',
  shinL: 'mixamorigLeftLeg',
  footL: 'mixamorigLeftFoot',
  toeL: 'mixamorigLeftToeBase',
  thighR: 'mixamorigRightUpLeg',
  shinR: 'mixamorigRightLeg',
  footR: 'mixamorigRightFoot',
  toeR: 'mixamorigRightToeBase',
}
```

## Step 3: Fine-Tune Poses in the Live Editor (`E`)

Press `E` in development mode, open the **Poses** tab, and adjust any joint rotation offsets if your new character's rest pose differs from the base seated clip.

> **Note on the Journey (Hotspot 4)**: his rise and walk are baked for the Quaternius skeleton (`public/models/journey.json`). A rig with other bone names or proportions needs them baked again with `scripts/build-journey-motion.mts`.

> **Note on Finger Bones**: If your custom rig does not have individual finger bones (`index1L..pinky3R`), simply omit them from `boneMap` — the pose engine automatically skips unmapped bones and animates `handL` and `handR` as a unit.

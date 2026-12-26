# Add or Customize a Hotspot

Every hotspot in the scene follows the **exact same data-driven click sequence**:
1. `t = 0.0s`: The section names and markers leave, and the mannequin starts blending into `poseId`.
2. `t = 0.2s`: The camera launches along a curved Catmull-Rom trajectory toward `cameraShot`.
3. `t = 1.6s`: Depth of field locks onto `dofFocusDistance`.
4. `t = 1.8s`: The SVG socket leader line draws from `socketBone + socketOffset` to the HTML card.

## Adding or Editing a Hotspot in `src/config/portfolio.config.ts`

1. **Author a Pose**: Add an entry under `poses` in `src/config/portfolio.config.ts` listing only the bones that change from `poses.base`:
   ```ts
   poses: {
     // ...
     myCustomPose: {
       head: [-0.12, 0.28, 0.04],
       upperArmR: [0.65, 0.2, -0.35],
       forearmR: [0.85, -0.2, 0.3],
     },
   }
   ```
2. **Configure the Hotspot Entry**:
   ```ts
   {
     id: 'glasses',
     shortcutKey: '1',
     label: 'Head · Interview',
     subtitle: 'Pick a question and he answers it',
     socketBone: 'head',
     socketOffset: [0.0, 0.09, 0.13],
     poseId: 'myCustomPose',
     cameraShot: {
       position: [-0.34, 1.34, 0.72],
       target: [-0.02, 1.24, -0.06],
       fov: 30,
       rollDeg: -3.2,
       dofFocusDistance: 0.84,
       dofBokehScale: 3.4,
     },
     timing: {
       poseDuration: 0.9,
       cameraDelay: 0.2,
       cameraDuration: 1.8,
       dofStartTime: 1.6,
       cardStartTime: 1.8,
       reverseDuration: 1.2,
       easing: 'expoInOut',
     },
     contentComponent: 'AboutCard',
     cardAnchor: 'right',
   }
   ```
3. **Interactive Capture**: Press `E` in `npm run dev` to adjust `socketOffset`, `cameraShot`, and `timing` sliders interactively.

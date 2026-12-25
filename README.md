# Riftfist

**[Play Riftfist in your browser](https://snehasishdey333.github.io/riftfist/)**

Play with keyboard or touch, or select **Enable camera** for motion tracking. Camera access is optional. Tracking runs on your device.

Riftfist is a first-person shadowboxing game. Pick a timed cardio drill or spar against a reactive sparring partner.

![Riftfist in first-person boxing mode, with gloves raised, a sparring partner in the cage, and training controls below](image.png)

## Run locally

Requires Node.js 20 or newer. For a fresh checkout, run the following commands from this folder.

```sh
npm ci
npm run setup-camera
npm start
```

Open [Riftfist on localhost](http://127.0.0.1:4173/) in Chrome. The first two commands install the dependencies and download the camera models once. You can skip `npm run setup-camera` for keyboard play. After setup, run `npm start` to build and serve the game.

## Web build

Run `npm run build:site` after `npm ci` to prepare the static site in `site/`. This includes the camera models and both WebAssembly builds. GitHub Pages serves the contents of this directory from the root of the `gh-pages` branch. Publish a new build to that branch after testing changes on `main`.

## React app

The React entry point and components are in `src/main.jsx`. They display a snapshot of the session from `src/main.js` and handle controls. The session owns the frame loop, input and camera lifecycle. Canvas drawing stays in `src/render.js`, combat in `src/combat.js`, and tracking in `src/gestures.js`, `src/footwork.js` and `src/look.js`.

Run `npm run build` after editing the source and refresh the open tab. The browser bundle in `dist/` is generated locally. Run `npm test` for the motion, combat and React integration tests.

## Play

Select a session, division, and athlete. The 33 names are drawn from the [UFC rankings](https://www.ufc.com/rankings). Three original routines change combinations and counter patterns. Each division has its own game pace. The selector displays a still portrait from the official UFC profile. The profile link works independently of the game. The six animated partners are fictional, with one per routine for each division group. The game runs offline after setup apart from the external photos and profile links.

- **Cardio** runs for one, two, or three minutes. Follow the highlighted action, then complete the combination. The game counts moves, landed hits, and completed combinations separately. Each depleted health bar resets so the drill continues until the bell.
- **Sparring** ends on a knockout or after 60 seconds. Sidestep a counter during the windup, guard, or jump over an incoming kick.
- **Camera practice** starts with Enable camera. Look straight at the camera and hold still until the game centers your stance. Turn your head to pan or nod to look up and down. Recenter if you move the camera. Calibrate resets the neutral pose and practice counts. The preview marks visible feet in green. The tracker needs the kicking hip, knee and ankle, heel or toe in view. Only the kicking side appears in the arena. Amber knee markers alone allow jump tracking but cannot trigger a kick. Keyboard and touch kicks work even when the webcam is off. Practice counts show recognized actions, including motions outside hitting range.
- To punch, push a fist forward and pull it back. For an elbow, keep your arm folded and sweep it across your body. Bring both hands up to guard.
- To kick, lift one knee, extend your foot, and return to stance. Jump with both feet. For a close-range clinch, reach both arms forward and hold your hands near each other. Alternatively, show open palms apart and bring them together as fists. Follow with an elbow or step back to break the clinch.
- Shift left or right and step closer or farther from the camera. The HUD shows lateral position, range, and target. In order from nearest to farthest, Close permits all strikes, Punch range permits punches and kicks, Kick range permits only kicks, and Out of reach prevents attacks. Step outside the incoming strike’s range before impact to cancel it. Auto aim uses strike height. Click the arena for precise placement or lock a zone with the aim buttons.

| Action | Keys |
| --- | --- |
| Move | WASD or arrows |
| Punch | J / K |
| Elbow | Q / E |
| Kick | Z / X |
| Grab / jump | G / V |
| Guard / pause | Space / P |
| Head / body / legs / auto | 1 / 2 / 3 / 4 |

The browser processes webcam frames on the device. Only sensitivity and motion dead zone are saved locally. The game measures a fresh stance when the camera starts. [Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web) · [Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web)

## Artwork

Built-in ImageGen created the MMA gym, fallback dummy, gloves, elbow, kicking leg and original partners. UFC still photos are loaded remotely in the selector and never used for the animated partners. See [the source URL list](src/portraits.js).

<details>
<summary>New asset prompt summaries</summary>

- `boxer.png`, `kicker.png`, `wrestler.png`, `southpaw.png`, `striker.png`, `grappler.png` — Create an original adult MMA athlete in realistic sports photography, isolated on transparent background. Show the same person in three equal full-body columns, facing the viewer in guard, a foreshortened straight punch toward the lens and a front kick toward the lens. Keep figures separate, feet and heads intact. Vary hairstyle, skin tone, build, gloves and fight kit between partners.
- `open.png` — First-person right hand in an open black leather fingerless MMA glove, fingers spread and back of hand facing the viewer. White wrist tape with a turquoise stripe and bare forearm extending out the bottom. Transparent cutout.
- `elbow.png` — Photoreal first-person bent right arm in a horizontal elbow strike. Elbow leading on the left, taped wrist and gloved fist folded back at upper right, bare upper arm leaving the right edge. Transparent background.

</details>

<details>
<summary>Asset prompts</summary>

### `assets/gym.jpg`

> Ultra wide 16:9, photoreal first person inside a beautiful industrial mixed martial arts training cage, standing at eye height near one side, looking straight ahead across pale dove grey canvas toward the opposite black chain link fence and padded black posts with a single subtle red band, unobstructed view. Empty cage. Horizon at 49% from top. Broad continuous uninterrupted matte grey canvas floor across the bottom 44% of the image, mild scuff marks and a charcoal boundary stripe near base of cage. Black fence covers middle third. Beyond the fence a dark moody boutique warehouse boxing gym in deep cool charcoal with hints of muted teal and warm red strip lights, cinematic overhead strip lighting glowing rows on dark high ceiling, dramatic beams of pale light from upper left windows. Grounded sports photography, fine film grain, realistic atmosphere, bright light pooled on center of floor. No text, logos, people, hands, graphics, typography, watermarks, mat symbols, foreground barriers or branding. Full bleed.

### `assets/trainer.png`

> Wide landscape 3:2 transparent PNG sprite sheet of THREE identical, photoreal full body MMA gym training mannequins, adult anatomically realistic athletic build, faceless smooth matte charcoal rubber with sculpted muscles, abstract blank oval head with no face, thin white target circles on forehead and sternum, dark crimson boxing gloves, dark fitted black fight shorts with red seam, white ankle wraps. True 3D rendering with cinematic stadium lighting from top left, luminous cool edge highlights. Three completely separate poses of the same realistic figure all facing the viewer, same height. Arrange as one horizontal row of THREE equal width columns centered at exactly 1/6, 1/2 and 5/6 of image width, each figure with its own margins and NO overlap. Left figure poised in a compact boxing guard with both gloves by cheeks and knees bent and legs apart. Middle figure in a forward striking lunge, punching directly into lens, one red glove foreshortened toward viewer. Right figure performing a high front kick directly toward camera, one leg lifted toward viewer, the other grounded. Keep entire figures including feet and heads visible, absolutely no ground shadows, no scenery, no typography, no grid lines, no logos. Isolated on transparent background.

### `assets/mitt.png`

> Photorealistic first-person right hand closed fist wearing a professional black leather MMA short finger glove with white wrist tape and a thin turquoise band. Seen from the wearer’s own eyes in a boxer guard, ONE diagonal forearm enters cropped from the lower right corner, angles up toward the left, large clenched fist fills the upper left quadrant, thumb on left, back of hand toward viewer. Bare medium tan muscular forearm extends out of the bottom right corner. Subtle studio sports photography lighting, cool key light from upper left, detailed leather stitching and grain, high contrast. No logos or words. Transparent cutout sprite, no surroundings no person no face, only the one fist and arm. Square aspect.

### `assets/kick.png`

> Photoreal cutout for a first-person MMA training game, only one adult athlete's right lower leg seen from their own eyes extended in a front kick diagonally toward upper LEFT. Looking down from the athlete's head along the TOP of the bare shin to a black padded sparring foot protector, foreshortened, bare tan knee cropped off by BOTTOM RIGHT edge, the end of the foot is farthest from the viewer and at the upper left. Professional dark leather shin guard with small turquoise piping and white ankle tape, detailed stitching, bright highlights, no text, no logos. Perfectly isolated on transparent background. Tall portrait image, no other legs, no scene.

</details>

Built-in ImageGen created the original arena, rival, and gauntlet sprites.

<details>
<summary>Asset prompts</summary>

### `assets/caldera.jpg`

> Create an original 2D game background only, LANDSCAPE 16:9, a first-person fighting arena at dusk, an abandoned cyber-martial-arts training outpost in a jagged volcanic canyon. Dark angular obsidian cliffs are tallest at the far left and far right, receding in layers into muted electric purple lavender dust at the center. A flat broad octagonal arena platform with subtle cyan luminous inlaid tracks, receding in accurate one point perspective to center, occupies the lower 40% of frame, front edge extends beyond image. Small thin cyan strip lights built into cliff bases. Huge soft pale pink moon high in distant haze, partially veiled, behind where opponent will be composited. Ground easy to read, center open and intentionally uncluttered. Landscape game environment, moody cinematic atmospheric matte painting, dark navy and violet with judicious pink sky and teal lights. Traditional hand-drawn 2D Japanese anime, high-budget action sakuga, flat cel colouring, crisp ink outlines, dynamic foreshortening, impact frames, expressive smear animation and cinematic slow motion. Translate this shōnen action anime art direction to a single quiet background plate with clean cut planes and detailed cliff textures. Absolutely NO characters, hands, logos, letters, text, HUD, overlays or framing. Full-bleed panoramic environment art, not a UI mockup.

### `assets/kairo.png`

> One isolated full body original shōnen action anime fighting game character sprite with genuine transparent alpha background. Front facing toward the viewer with legs apart, knees bent in a compact martial arts guard stance, both bare-knuckle black armoured gloves held just below the chin and offset to the sides so the face is readable, elbows bent. Lean tall young adult masculine rival with short choppy silver-white hair tilted to one side, defiant eyes, tan skin, torn maroon cloth half-mask over lower face, dark charcoal futuristic combat gi, sleeveless asymmetric burgundy chest armour, muted brushed metal knee pads and big dark boots, vivid red accents on wrists and diagonal scarlet waist scarf with one free tail. Readable clean outer shape, magenta rim light on the right and cyan rim light on the left, bright readable silver hair focal point. Original character design. Traditional hand-drawn 2D Japanese anime, high-budget action sakuga, flat cel colouring, crisp ink outlines, dynamic foreshortening, impact frames, expressive smear animation and cinematic slow motion. Artwork is one clean crisp standing guard keyframe, not a scene or animation. Center one character with all of head, arms, and boots visible with small even margins. No text, no graphics, no shadows outside feet, transparent background, no backdrop. Portrait aspect ratio.

### `assets/gauntlet.png`

> A single first-person view game sprite of the PLAYER'S own right closed fist wearing a carbon-black and matte gunmetal futuristic gauntlet with glowing turquoise narrow accents. Its forearm enters from the bottom-right corner and angles diagonally up and to the left toward the image center, its big clenched fist at the upper-left end. Back of padded fingers and thumb visible to camera, foreshortened as if the viewer is looking from behind their own hand in a boxing guard. Thick angular armored knuckle plates, subtle hard-edged desaturated blue reflections, layered black wraps around the wrist, teal strips just on the wrist and knuckles. Traditional hand-drawn 2D Japanese anime, high-budget action sakuga, flat cel colouring, crisp ink outlines, dynamic foreshortening, impact frames, expressive smear animation and cinematic slow motion. Shōnen action anime game sprite in one static clean keyframe. Fist fills the top half, forearm fills the lower half and runs out at the BOTTOM RIGHT edge, keep tip of fist intact. Isolated with genuine transparent alpha background, no person, no other hands, no text, no backdrop or effects.

</details>

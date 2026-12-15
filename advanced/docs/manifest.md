# Manifest reference (v1)

The source of truth is `packages/engine/src/manifest/schema.ts` (zod). It fills in every field
below that you leave out, so a minimal manifest is just:

```json
{ "tracking": { "targetsFile": "assets/targets.mind" },
  "targets": [{ "id": "poster", "aspect": 1.333,
    "content": [{ "id": "box", "type": "primitive" }] }] }
```

Paths are relative to the manifest URL.

## Top level

| field | default | |
|---|---|---|
| `tracking.provider` | `mindar` | `mindar` · `8thwall` · `webxr` · `mock` |
| `tracking.targetsFile` | — | compiled `.mind` (MindAR). Target order = `targets` order |
| `tracking.maxTrack` | 1 | simultaneous targets |
| `tracking.warmupTolerance` / `missTolerance` | 5 / 5 | frames before found / lost |
| `tracking.filterMinCF` / `filterBeta` | 0.001 / 1000 | MindAR One-Euro filter |
| `tracking.facingMode` | `environment` | |
| `tracking.engineSrc`, `imageTargetData`, `poseRotationFix` | | 8th Wall |
| `tracking.surfaceScale` | 0.5 | WebXR: metres per anchor unit |
| `scene` | | `ambient`, `directional`, `lightDirection`, `environment` (`studio`/`none`), `toneMapping` (`agx`/`aces`/`neutral`/`none`), `exposure` |
| `ui` | | `title`, `startLabel`, `scanHint`, `accent`, `showStart`, `credits` |
| `meta` | `{}` | free-form (the studio stores compile bookkeeping here) |

## Target

| field | default | |
|---|---|---|
| `id` | required | unique across targets and content |
| `image` | — | source image (studio, mock tracker, debug overlay) |
| `aspect` | 1 | height / width |
| `physicalWidthCm` | — | informational |
| `providerName` | `id` | 8th Wall image target name |
| `onLost` | `hide` | `hide` · `fade` · `freeze` |
| `freezeFor` | 0 | seconds (0 = until found again) |
| `smoothing` | 0 | 0–0.95 extra smoothing |
| `gestures` | all off | `rotate`, `scale`, `move`, `minScale`, `maxScale` |
| `content` | `[]` | content items |

## Content (common)

`id`, `type`, `name`, `parent` (id of another item on the same target), `visible`, `order`,
`transform` (`position` [x,y,z], `rotation` [deg x,y,z], `scale` number or [x,y,z]) and `behaviors`.

| type | key fields |
|---|---|
| `model` | `src`, `animation` {`clip` (`*` = all), `loop`, `autoplay`, `speed`}, `envIntensity` |
| `image` | `src`, `width`, `opacity`, `blending`, `doubleSided` |
| `video` | `src`, `width`, `alpha` (`none`/`chroma`/`stacked`), `chromaKey`, `chromaThreshold`, `chromaSmoothness`, `loop`, `muted`, `playOnFound` |
| `audio` | `src`, `loop`, `volume`, `positional`, `refDistance`, `playOnFound` |
| `text` | `text`, `font`, `size`, `color`, `background`, `align`, `maxWidth`, `glow` |
| `primitive` | `shape`, `color`, `emissive`, `metalness`, `roughness`, `wireframe`, `opacity` |
| `particles` | `particles` {see below} |
| `group` | — |
| `custom` | `kind`, `props` |

**particles**: `maxParticles`, `rate`, `lifetime` [min,max], `shape`, `shapeSize`, `direction`,
`speed` [min,max], `spread` 0–1, `gravity`, `drag`, `turbulence`, `turbulenceScale`, `size`
[start,end], `colorStart`, `colorEnd`, `opacity` [start,end], `blending`, `space`
(`local`/`world`), `texture`, `emitWhenTracked`.

## Behaviors

| type | fields |
|---|---|
| `appear` | `effect` (`scale`/`fade`/`rise`/`none`), `duration`, `delay` |
| `spin` | `axis`, `speed` (°/s) |
| `bob` | `axis`, `amplitude`, `speed` (Hz) |
| `pulse` | `amount`, `speed` |
| `billboard` | `lockY` |
| `tap` | `action` (`burst`/`playAnimation`/`toggleVideo`/`toggleVisible`/`link`/`emit`), `value`, `count` |
| `custom` | `kind`, `params` |

Every behavior also has `enabled`.

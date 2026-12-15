# openstAR | Experimental research and development

**Constellation Labs at Espronceda Institute of Art & Culture, Barcelona**  
Technical demonstrator and open-source research output · 15 December 2026

## Summary for grant reporting

Constellation Labs developed openstAR to investigate how artists can attach digital works to physical prints and retain control over how those works are exhibited, hosted and revised. The team brought together two experimental approaches to authoring browser-based augmented reality. A direct visual editor supports rapid composition around a single image. A modular studio extends that composition with spatial layers, moving images, sound, particles and interaction. A shared project package connects the two environments.

The resulting research output includes reusable software, an editable demonstration work, a self-hosted publishing service, technical documentation and repeatable browser experiments. In a controlled test, a composition moved from the first editor into the second, was published on a local server and appeared over its reference image in a simulated camera feed. The experiment establishes technical feasibility for this workflow. Its value for artists, educators and audiences remains a question for participatory field research.

## Research question and method

Could an artist begin with a print and a three-dimensional object, continue composing in a more capable environment, then distribute the work without depending on the original authoring service?

The investigation used practice-based prototyping. Earlier site-specific work brought attention to the relationship between printed images, digital scale, camera pose and the maintenance of a work after handover. We used those problems to define experiments with a new, reproducible artwork called *Solar Knot*. The public demonstration uses a generated print and sculpture. No commissioning partner’s calibration or production assets are needed.

### Experiment 1 · The print as a spatial reference

We treated the printed image as a coordinate system. Quick Studio generates a portrait crop, a luminance image for tracking and a corresponding downloadable print. Artists can drag, rotate, resize and offset a sculpture in depth. We separated the QR code used to enter an experience from the image used to locate the work. This allows the artist to place the entry link elsewhere in the exhibition.

### Experiment 2 · Transferring an editable composition

The prototypes used different spatial units. Quick Studio measured placement in print heights. The earlier Tether runtime measured in widths. For a 3∶4 print, we divided the authored position and size by 0.75. A parent transform holds placement and rotation while a child transform preserves the model’s fitted origin. The ZIP carries the original editable project, a scene manifest and the artwork. This enables one-way transfer into Advanced Studio. A reverse conversion of complex scenes has not been implemented.

[Export implementation](../editor.js) · [Import implementation](../advanced/apps/studio/src/importQuick.ts) · [Scene specification](../advanced/docs/manifest.md)

### Experiment 3 · Distinguishing detection from visible registration

In an early test, the tracker reported success while the screen showed only the print. Inspection revealed invalid values in the camera projection matrix. We supplied the camera viewport dimensions and clipping planes to the tracker and checked that a finite projection and visible anchor were present. We then inspected the rendered frame. The distinction matters for exhibition testing because a detection event alone cannot establish that a visitor sees the work.

![Solar Knot rendered over the simulated camera print](tracking.jpg)

[Tracking adapter](../advanced/packages/engine/src/tracking/eighthwall.ts) · [Camera test](../advanced/tests/e2e/quick.mjs) · [Editor view](advanced.jpg)

### Experiment 4 · Publishing and stewardship

We tested two paths for maintaining a work. A self-hosted service supports drafts, temporary previews, published snapshots and QR links. An exported static site can run on a separate server. In one controlled export, the independent viewer reconstructed all four authored items, including a model, text, a primitive and particles. The archive offers a practical basis for keeping a copy of an exhibition alongside its source. Long-term preservation across future browsers has not been tested.

## Deliverables and evidence

| Output | Observed result on 15 December 2026 | Evidence |
| --- | --- | --- |
| Open-source authoring tools | Two connected editing environments and a generated demonstration work | [Source and setup](../README.md), [MIT license](../LICENSE) |
| Modular runtime and publishing API | 34 of 34 advanced unit tests passed | [Unit tests](../advanced/tests/unit/) |
| Browser experiments | 21 of 21 checks passed across desktop simulation, MindAR camera input, editing and publication | [Browser suite](../advanced/tests/e2e/run.mjs), [studio flow](../advanced/tests/e2e/studio.mjs) |
| 8th Wall exchange | ZIP import, local publication, target detection and visible rendering verified using simulated input | [Recorded frame](tracking.jpg), [fixture](../advanced/tests/e2e/solar.jpg) |
| Standalone publisher | One lifecycle test passed covering authorization, replacement, trusted player delivery and withdrawal | [Publisher test](../test/publish.test.mjs) |

These counts describe software checks within a development environment. They do not measure participant numbers, accessibility outcomes, adoption, tracking accuracy or audience engagement.

## Reproduction

Follow the [setup instructions](../README.md). Run `npm test` at the repository root. In `advanced/`, run `npm run typecheck`, `npm test`, `npm run test:e2e -- --skip-build` and `npm run test:exchange` after building. Browser experiments require Chromium or Chrome and FFmpeg on the path. This run used Windows, Node 24 and loopback HTTP. The camera fixtures are synthetic. Generated screenshots go to `advanced/tests/e2e/.out/`.

The project builds on existing 8th Wall image tracking, MindAR, Three.js and other open-source components. The experimental contribution is the authoring workflow, spatial conversion, integration, publishing design and validation method. The separately licensed world-tracking binary is excluded.

## Next research phase

A proposed artist workshop would ask participants to create, publish and reopen a work without developer assistance. Record completion, time to first working scene and points where assistance is requested. In a separate installation trial, compare device families, print sizes, glare, lighting, viewing angles and recovery after occlusion. Record time to first visible overlay and displacement against a measured reference. Include non-camera access options and collect participant feedback with consent.

These activities are proposed. This record makes no claim of completed public workshops, physical-device validation, grant expenditure, funded hours or formal acceptance by a funding body.

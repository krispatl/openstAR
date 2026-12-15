**English** · [Català](README.ca.md)

[![Laboratori Constel·lació (Constellation Labs) · Espronceda Institute of Art & Culture · Generalitat de Catalunya, Departament de Cultura](docs/media/institutions.png)](https://www.espronceda.net/constellation-lab/)

# openstAR

**An open-source WebAR studio for artists and creators, by Constellation Labs at [Espronceda](https://www.espronceda.net/).**

Place a sculpture on a poster, animate a print, or make an exhibition invitation come alive. Quick Studio processes artwork locally. Advanced Studio uploads project assets to your own server.

![Solar Knot print beside front and side views of the rotating sculpture](docs/media/solar-knot.gif)

**Solar Knot** · The side view shows how far the sculpture floats above the print. [See the simulated camera test](docs/tracking.jpg).

**[Experimental R&D report and evidence](docs/research.md)** · **[Scene format](advanced/docs/manifest.md)** · **[MIT license](LICENSE)**

## Run both studios

Use Node 24. From a fresh checkout run these commands in order.

```sh
npm ci
cd advanced
npm ci
npm run build
npm start
```

Open http://127.0.0.1:8787/studio/ and use the key in `advanced/data/admin-token`. Choose Quick Studio on the login screen for a no-login workspace. Export a ZIP there and choose **Import ZIP or manifest** in Advanced Studio to continue with layers, text, video, audio, particles, gestures and animation. This transfer is one-way. Keep the original ZIP.

![Advanced Studio with an imported sculpture](docs/advanced.jpg)

For 8th Wall, use a portrait 3∶4 print and leave engine and target data blank to use the bundled tracker. For MindAR, select the provider and compile your targets. Test the scene, publish a snapshot and download the QR by clicking it. The QR opens the viewer. Keep the target print in view to track the art.

Advanced Studio uses one operator key. Serve behind HTTPS, configure PUBLIC_URL and ADMIN_TOKEN, and persist DATA_DIR outside the web root. Uploaded assets can be retrieved by URL even before publication. Use new filenames for updates to published assets. Keep the operator key private. The server defaults to loopback. The internal @tether packages retain their original names.

## Quick Studio

![openstAR showing the Solar Knot sample](studio.jpg)

## Make your first piece

1. Start with Solar Knot or choose **Replace print**. Use a detailed JPG or PNG with distinct shapes and contrast, at least 480 × 640. The editor crops the center to a portrait 3∶4 frame.
2. Click the artwork tile to load a self-contained, uncompressed GLB with embedded textures. Drag to move, pinch or scroll to scale. Switch to Side view to adjust depth. One unit equals the height of the print. Play animation runs the first clip.
3. Choose **Save print**. Print that exact crop or display it on a second screen.
4. Choose **Export site**. Keep the ZIP as your editable project. Use **Open ZIP** to restore it. Reloading the editor discards unsaved work.
5. Extract the ZIP and upload the folder to an HTTPS static host such as Cloudflare Pages. Keep index.html at the site root and preserve the engine folder. No build command, account key or database is needed by the exported site.
6. Open the published URL on a phone, tap **Start AR**, grant camera access and frame the whole print. Keep the print in view. Test at installation distance before printing a full edition.

## Run or host the editor

Use Node.js 22 or 24 and npm.

```sh
npm ci
npm start
```

Open http://127.0.0.1:4173. Restart after editing static HTML or CSS. Run `npm run build` and serve the contents of `dist/` over HTTPS to host your own editor. Opening HTML directly from disk will not work.

## Scope and testing

Quick Studio supports one planar target and one artwork per scene. It uses the MIT 8th Wall engine for image tracking, Three.js for rendering and fflate for ZIP files. It does not include the separately licensed world-tracking binary. Tracking loss hides the artwork. Highly reflective, repetitive or low-detail prints can be hard to track. Use small models for mobile devices. Draco, KTX2 and external asset requests are unsupported.

For a smoke test change the title and size, export, reopen the archive and check that both values survive. Serve the exported site independently, scan the saved print, then move it out of frame and back. Check the first animation and camera permission recovery on your target devices.

The editor and example are MIT licensed. Third-party notices ship in licenses.txt. Your own artwork retains its own rights. This independent project is not affiliated with Niantic Spatial.

## Optional standalone Quick Studio publisher

Run `npm run publish-site` and open http://127.0.0.1:4180. The local publisher writes a new session key to data/session-key on startup unless you set ADMIN_TOKEN. Enter the key and a URL slug in Publish & share. Publishing again at the same slug replaces the live version. Unpublish removes the link but retains revision files on disk. Save an editable ZIP separately.

For public use, run behind an HTTPS reverse proxy with persistent DATA_DIR and a strong ADMIN_TOKEN. Bind HOST and PORT explicitly for your environment. This is a single-operator publisher. Anyone with the key can replace any project. Published assets are public. The server serves its own player and ignores uploaded scripts. The static editor also makes downloadable QR codes from a URL you provide.

ZIPs include manifest.json, print.json and art.glb for exchange with the advanced studio. The original project.json remains editable here. A parent transform converts height units to width units and a child transform preserves the fitted model origin. Open older ZIPs and export once to upgrade them.


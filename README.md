# openstAR

**An open-source WebAR studio for artists and creators, by Constellation Labs at Espronceda.**

Place a sculpture on a poster, animate a print, or make an exhibition invitation come alive. The editor runs in your browser. Imported artwork stays on your device until you share it.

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

This first release supports one planar target and one artwork per scene. It uses the MIT 8th Wall engine for image tracking, Three.js for rendering and fflate for ZIP files. It does not include the separately licensed world-tracking binary. Tracking loss hides the artwork. Highly reflective, repetitive or low-detail prints can be hard to track. Use small models for mobile devices. Draco, KTX2 and external asset requests are unsupported.

For a smoke test change the title and size, export, reopen the archive and check that both values survive. Serve the exported site independently, scan the saved print, then move it out of frame and back. Check the first animation and camera permission recovery on your target devices.

The editor and example are MIT licensed. Third-party notices ship in licenses.txt. Your own artwork retains its own rights. This independent project is not affiliated with Niantic Spatial.

## Publish from your own server

Run `npm run publish-site` and open http://127.0.0.1:4180. The local publisher writes a new session key to data/session-key on startup unless you set ADMIN_TOKEN. Enter the key and a URL slug in Publish & share. Publishing again at the same slug replaces the live version. Unpublish removes the link but retains revision files on disk. Save an editable ZIP separately.

For public use, run behind an HTTPS reverse proxy with persistent DATA_DIR and a strong ADMIN_TOKEN. Bind HOST and PORT explicitly for your environment. This is a single-operator publisher. Anyone with the key can replace any project. Published assets are public. The server serves its own player and ignores uploaded scripts. The static editor also makes downloadable QR codes from a URL you provide.

ZIPs include manifest.json, print.json and art.glb for exchange with the advanced studio. The original project.json remains editable here. A parent transform converts height units to width units and a child transform preserves the fitted model origin. Open older ZIPs and export once to upgrade them.

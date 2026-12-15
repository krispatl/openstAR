import { Engine, mountOverlay, MockTracker } from '@tether/engine';
import '@tether/engine/fonts.css';
import '@tether/engine/style.css';

/**
 * Manifest resolution:
 *   Project manifests load from this viewer origin.
 *   /v/<slug>           → /p/<slug>/manifest.json (served by the Tether server)
 *   anything else       → ./manifest.json (static export)
 * Flags: ?mock=1 desktop tracker · ?debug=1 target outlines · ?provider=<kind> · ?preview=<token>
 */
const q = new URLSearchParams(location.search);
const slug = /^\/v\/([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1];

let manifestUrl = (slug ? `/p/${slug}/manifest.json` : './manifest.json');
const preview = q.get('preview');
if (preview) manifestUrl += (manifestUrl.includes('?') ? '&' : '?') + 'preview=' + encodeURIComponent(preview);

const mock = q.has('mock');
const debug = q.has('debug') || mock;
const tracker = mock ? new MockTracker({ autoFind: 0 }) : (q.get('provider') ?? undefined);

const container = document.getElementById('app')!;
const engine = new Engine(container, { manifest: manifestUrl, tracker, showTargets: debug });
const ui = mountOverlay(engine, { showStart: mock ? false : undefined });

engine.on('ready', ({ manifest }) => {
  document.title = manifest.ui.title || manifest.title || 'openstAR';
});
engine.on('content:error', ({ id, error }) => console.warn(`content ${id}:`, error.message));

// handy in devtools + used by the e2e tests
Object.assign(window, { tether: engine, tetherUI: ui });

engine.load().catch((e) => console.error('[tether]', e));



import type { Engine } from '../core/Engine';

export interface OverlayOptions {
  /** show the tap-to-start screen (needed on iOS for camera + sound). Default: manifest.ui.showStart */
  showStart?: boolean;
  /** auto start after load when showStart is false */
  autoStart?: boolean;
}

/** Julian date, for the telemetry line */
export function julianDate(d = new Date()) {
  return d.getTime() / 86400000 + 2440587.5;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * Default viewer chrome: start screen, load progress, scanning reticle, errors.
 * Pure DOM; style lives in overlay.css (CSS variables, override freely).
 */
export function mountOverlay(engine: Engine, opts: OverlayOptions = {}) {
  const root = engine.overlay;
  const ui = () => engine.manifest?.ui;
  root.style.setProperty('--tether-accent', '#00f0ff');

  const loading = el('div', 'tether-panel tether-loading');
  const bar = el('div', 'tether-bar');
  const fill = el('div', 'tether-bar-fill');
  bar.append(fill);
  const loadLabel = el('div', 'tether-mono tether-dim', 'loading');
  loading.append(el('div', 'tether-mono', 'TETHER // INITIALISING'), bar, loadLabel);

  const start = el('div', 'tether-panel tether-start tether-hidden');
  const title = el('h1', 'tether-title');
  const startBtn = el('button', 'tether-btn tether-ui-interactive', 'Start');
  const credits = el('div', 'tether-mono tether-dim tether-credits');
  start.append(title, startBtn, credits);

  const scan = el('div', 'tether-scan tether-hidden');
  const frame = el('div', 'tether-reticle');
  for (const c of ['tl', 'tr', 'bl', 'br']) frame.append(el('span', `tether-corner ${c}`));
  frame.append(el('div', 'tether-sweep'));
  const hint = el('div', 'tether-hint');
  scan.append(frame, hint);

  const error = el('div', 'tether-panel tether-error tether-hidden');
  const errMsg = el('div', 'tether-err-msg');
  const retry = el('button', 'tether-btn tether-ui-interactive', 'Retry');
  error.append(el('div', 'tether-mono tether-magenta', 'SIGNAL LOST'), errMsg, retry);

  const telemetry = el('div', 'tether-telemetry tether-mono');
  root.append(loading, start, scan, error, telemetry);

  const show = (node: HTMLElement, v: boolean) => node.classList.toggle('tether-hidden', !v);
  let tele = 0;
  const tick = () => {
    const st = engine.status;
    telemetry.textContent = `JD ${julianDate().toFixed(5)} · ${engine.tracker?.kind ?? engine.manifest?.tracking.provider ?? '—'} · ${st}`;
    tele = window.setTimeout(tick, 1000);
  };
  tick();

  const offs = [
    engine.on('progress', ({ fraction, label }) => {
      fill.style.width = `${Math.round(fraction * 100)}%`;
      if (label) loadLabel.textContent = label;
    }),
    engine.on('ready', ({ manifest }) => {
      root.style.setProperty('--tether-accent', manifest.ui.accent);
      title.textContent = manifest.ui.title || manifest.title;
      startBtn.textContent = manifest.ui.startLabel;
      credits.textContent = manifest.ui.credits;
      hint.textContent = manifest.ui.scanHint;
      show(loading, false);
      const wantStart = opts.showStart ?? manifest.ui.showStart;
      if (wantStart) show(start, true);
      else if (opts.autoStart !== false) go();
    }),
    engine.on('status', ({ status, detail }) => {
      show(scan, status === 'scanning');
      if (status === 'error') {
        errMsg.textContent = detail || 'Something went wrong.';
        show(error, true);
        show(start, false);
        show(loading, false);
      }
    }),
  ];

  const go = async () => {
    show(start, false);
    show(error, false);
    show(loading, true);
    loadLabel.textContent = 'camera';
    try {
      await engine.start();
    } catch {
      /* error panel shows */
    } finally {
      show(loading, false);
    }
  };
  startBtn.addEventListener('click', go);
  retry.addEventListener('click', () => location.reload());

  return {
    start: go,
    dispose() {
      offs.forEach((f) => f());
      clearTimeout(tele);
      root.replaceChildren();
    },
    get title() {
      return ui()?.title;
    },
  };
}

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { Api, ProjectSummary } from '../api';

function QR({ url }: { url: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#050508', light: '#e8f7ff' } }).then(setSvg);
  }, [url]);
  return <a className="qr" download="openstAR.svg" title="Download QR as SVG" href={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function Link({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="link-row">
      <span className="mono dim">{label}</span>
      <a href={url} target="_blank" rel="noreferrer" className="ellipsis">
        {url}
      </a>
      <button
        className="ghost small"
        onClick={() => {
          navigator.clipboard?.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
      >
        {copied ? 'copied' : 'copy'}
      </button>
    </div>
  );
}

export function PublishDialog({
  api,
  project,
  onClose,
  beforePublish,
  onPublished,
}: {
  api: Api;
  project: ProjectSummary;
  onClose: () => void;
  /** flush pending saves first */
  beforePublish: () => Promise<void>;
  onPublished: (p: ProjectSummary) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<(ProjectSummary & { warnings: string[] }) | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p = result ?? project;

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      await beforePublish();
      const r = await api.publish(project.id);
      setPreview(null);
      setResult(r);
      onPublished(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const draftLink = async () => {
    try {
      await beforePublish();
      const r = await api.previewToken(project.id);
      setPreview(r.url);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <span className="mono">PUBLISH // {p.slug}</span>
          <button className="ghost small" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="modal-body">
          <p className="dim">
            Publishing snapshots the current draft. Phones load the published version; keep editing the draft freely.
            {p.publishedAt && (
              <>
                {' '}
                Live: v{p.version}, {new Date(p.publishedAt).toLocaleString()}.
              </>
            )}
          </p>
          <div className="row-actions">
            <button className="primary" disabled={busy} onClick={publish}>
              {busy ? 'publishing…' : p.publishedAt ? 'publish update' : 'publish'}
            </button>
            <button className="ghost" onClick={draftLink} title="6-hour link that shows the unpublished draft">
              phone preview of draft
            </button>
          </div>
          {error && <div className="error">{error}</div>}
          {result?.warnings?.map((w) => (
            <div key={w} className="warn">
              {w}
            </div>
          ))}
          {(p.publishedAt || preview) && (
            <div className="share">
              <QR url={preview ?? p.links.viewer} />
              <div className="links">
                {p.publishedAt && <Link label="viewer" url={p.links.viewer} />}
                {p.publishedAt && <Link label="desktop" url={p.links.mock} />}
                {preview && <Link label="draft" url={preview} />}
                <p className="mono dim small">
                  QR: {preview ? 'draft preview' : 'published viewer'} · phones need HTTPS for the camera
                </p>
              </div>
            </div>
          )}
          <div className="row-actions">
            <button className="ghost small" onClick={() => api.download(project.id, false)} disabled={!p.publishedAt}>
              export published (.zip)
            </button>
            <button className="ghost small" onClick={() => api.download(project.id, true)}>
              export draft (.zip)
            </button>
            {p.publishedAt && (
              <button
                className="danger small"
                onClick={async () => {
                  if (!confirm('Unpublish? The viewer link stops working.')) return;
                  await api.unpublish(project.id);
                  const np = { ...p, publishedAt: null };
                  setResult(null);
                  onPublished(np);
                }}
              >
                unpublish
              </button>
            )}
          </div>
          <p className="mono dim small">
            The zip is a static site (viewer + manifest.json + assets): unzip onto any HTTPS host — Vercel, Netlify, a
            bucket.
          </p>
        </div>
      </div>
    </div>
  );
}

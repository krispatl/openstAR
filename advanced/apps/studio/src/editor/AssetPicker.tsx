import { useRef, useState } from 'react';
import type { Asset } from '../api';

export const ACCEPT = {
  model: '.glb,.gltf',
  image: 'image/png,image/jpeg,image/webp,image/gif',
  video: 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v',
  audio: 'audio/*,.mp3,.m4a,.wav,.ogg,.aac',
  any: '*/*',
} as const;

export type AssetKind = keyof typeof ACCEPT;

export function kindOf(a: { mime: string; name: string }): AssetKind {
  const n = a.name.toLowerCase();
  if (n.endsWith('.glb') || n.endsWith('.gltf')) return 'model';
  if (a.mime.startsWith('image/')) return 'image';
  if (a.mime.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(n)) return 'video';
  if (a.mime.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac)$/.test(n)) return 'audio';
  return 'any';
}

export function fmtSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** choose an uploaded asset of a kind, or upload a new one */
export function AssetPicker({
  assets,
  kind,
  value,
  onChange,
  upload,
}: {
  assets: Asset[];
  kind: AssetKind;
  value: string;
  onChange: (path: string) => void;
  upload: (f: File) => Promise<Asset>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const list = assets.filter((a) => kind === 'any' || kindOf(a) === kind);
  const missing = value && !assets.some((a) => a.path === value);
  return (
    <span className="asset-picker">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {!value && <option value="">— choose —</option>}
        {missing && <option value={value}>{value} (missing)</option>}
        {list.map((a) => (
          <option key={a.path} value={a.path}>
            {a.name} · {fmtSize(a.size)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ghost small"
        disabled={busy}
        onClick={() => input.current?.click()}
        title="Upload a new file"
      >
        {busy ? '…' : '↑'}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT[kind]}
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            const a = await upload(f);
            onChange(a.path);
          } finally {
            setBusy(false);
          }
        }}
      />
    </span>
  );
}

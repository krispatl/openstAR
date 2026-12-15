import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ManifestError,
  emptyManifest,
  makeContent,
  parseManifest,
  safeParseManifest,
} from '../../packages/engine/src/manifest/schema';

describe('manifest schema', () => {
  it('fills defaults from an empty object', () => {
    const m = parseManifest({});
    expect(m.version).toBe(1);
    expect(m.tracking.provider).toBe('mindar');
    expect(m.tracking.maxTrack).toBe(1);
    expect(m.scene.toneMapping).toBe('agx');
    expect(m.ui.startLabel).toBe('Start');
    expect(m.targets).toEqual([]);
  });

  it('fills nested defaults for content and behaviors', () => {
    const m = parseManifest({
      targets: [{ id: 't', content: [{ id: 'c', type: 'primitive', behaviors: [{ type: 'spin' }] }] }],
    });
    const c = m.targets[0].content[0];
    expect(c.transform).toEqual({ position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 });
    expect(c.type === 'primitive' && c.shape).toBe('box');
    expect(c.behaviors[0]).toMatchObject({ type: 'spin', axis: [0, 1, 0], speed: 30, enabled: true });
    expect(m.targets[0].gestures).toMatchObject({ rotate: false, scale: false, minScale: 0.25 });
  });

  it('parses the demo manifest', () => {
    const raw = JSON.parse(readFileSync(new URL('../../examples/demo/manifest.json', import.meta.url), 'utf8'));
    const m = parseManifest(raw);
    expect(m.targets[0].content.map((c) => c.type)).toEqual(['particles', 'primitive', 'model', 'particles', 'text', 'video']);
  });

  it('reports readable paths for invalid input', () => {
    const r = safeParseManifest({ targets: [{ id: 't', content: [{ id: 'x', type: 'video' }] }] });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBeInstanceOf(ManifestError);
      expect(r.error.issues[0].path).toBe('targets.0.content.0.src');
    }
  });

  it('rejects duplicate content ids across targets', () => {
    expect(() =>
      parseManifest({
        targets: [
          { id: 'a', content: [{ id: 'same', type: 'group' }] },
          { id: 'b', content: [{ id: 'same', type: 'group' }] },
        ],
      }),
    ).toThrow(/duplicate content id/);
  });

  it('rejects bad colours', () => {
    expect(() => makeContent({ id: 'p', type: 'primitive', color: 'red' })).toThrow();
    expect(makeContent({ id: 'p', type: 'primitive', color: '#f0a' })).toMatchObject({ color: '#f0a' });
  });

  it('accepts custom content and behaviors', () => {
    const m = parseManifest({
      targets: [
        {
          id: 't',
          content: [{ id: 'k', type: 'custom', kind: 'witness', props: { a: 1 }, behaviors: [{ type: 'custom', kind: 'glitch' }] }],
        },
      ],
    });
    expect(m.targets[0].content[0]).toMatchObject({ kind: 'witness', props: { a: 1 } });
  });

  it('emptyManifest sets id and title', () => {
    expect(emptyManifest('x', 'Y')).toMatchObject({ id: 'x', title: 'Y' });
  });
});

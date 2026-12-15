import { useCallback, useMemo, useReducer, useRef } from 'react';
import { safeParseManifest, type Content, type Manifest, type Target } from '@tether/engine';

export type Selection = { kind: 'project' } | { kind: 'target'; id: string } | { kind: 'content'; id: string };

interface State {
  manifest: Manifest;
  past: Manifest[];
  future: Manifest[];
  selection: Selection;
  /** target being shown in the viewport */
  activeTarget: string | null;
  /** increments on every edit (autosave watches it) */
  rev: number;
  error: string | null;
}

type Action =
  | { type: 'edit'; next: Manifest; history: boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select'; sel: Selection }
  | { type: 'reset'; manifest: Manifest };

const LIMIT = 120;

function normalise(m: Manifest): { m: Manifest; error: string | null } {
  const r = safeParseManifest(m);
  return r.ok ? { m: r.manifest, error: null } : { m, error: r.error.message };
}

function targetOf(m: Manifest, sel: Selection): string | null {
  if (sel.kind === 'target') return sel.id;
  if (sel.kind === 'content') return m.targets.find((t) => t.content.some((c) => c.id === sel.id))?.id ?? null;
  return null;
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'reset':
      return {
        manifest: a.manifest,
        past: [],
        future: [],
        selection: { kind: 'project' },
        activeTarget: a.manifest.targets[0]?.id ?? null,
        rev: 0,
        error: null,
      };
    case 'edit': {
      const { m, error } = normalise(a.next);
      const past = a.history ? [...s.past, s.manifest].slice(-LIMIT) : s.past;
      const active = s.activeTarget && m.targets.some((t) => t.id === s.activeTarget) ? s.activeTarget : (m.targets[0]?.id ?? null);
      return { ...s, manifest: m, past, future: a.history ? [] : s.future, rev: s.rev + 1, error, activeTarget: active };
    }
    case 'undo': {
      const prev = s.past[s.past.length - 1];
      if (!prev) return s;
      return { ...s, manifest: prev, past: s.past.slice(0, -1), future: [s.manifest, ...s.future], rev: s.rev + 1 };
    }
    case 'redo': {
      const next = s.future[0];
      if (!next) return s;
      return { ...s, manifest: next, past: [...s.past, s.manifest], future: s.future.slice(1), rev: s.rev + 1 };
    }
    case 'select': {
      const t = targetOf(s.manifest, a.sel);
      return { ...s, selection: a.sel, activeTarget: t ?? s.activeTarget };
    }
  }
}

export function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 7)}`;
}

export function useEditor(initial: Manifest) {
  const [state, dispatch] = useReducer(reducer, initial, (m) => reducer({} as State, { type: 'reset', manifest: m }));
  // latest state for stable callbacks
  const stateRef = useRef(state);
  stateRef.current = state;

  /** clone-mutate-commit */
  const edit = useCallback(
    (fn: (m: Manifest) => void, history = true) => {
      dispatch({
        type: 'edit',
        history,
        next: (() => {
          const next = structuredClone(stateRef.current.manifest);
          fn(next);
          return next;
        })(),
      });
    },
    [],
  );
  const api = useMemo(
    () => ({
      edit,
      select: (sel: Selection) => dispatch({ type: 'select', sel }),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
      reset: (m: Manifest) => dispatch({ type: 'reset', manifest: m }),
      get: () => stateRef.current,
      findContent(id: string, m: Manifest = stateRef.current.manifest): { target: Target; item: Content; index: number } | null {
        for (const t of m.targets) {
          const i = t.content.findIndex((c) => c.id === id);
          if (i >= 0) return { target: t, item: t.content[i], index: i };
        }
        return null;
      },
      updateContent(id: string, fn: (c: Content) => void, history = true) {
        edit((m) => {
          for (const t of m.targets) {
            const c = t.content.find((x) => x.id === id);
            if (c) fn(c);
          }
        }, history);
      },
      updateTarget(id: string, fn: (t: Target) => void, history = true) {
        edit((m) => {
          const t = m.targets.find((x) => x.id === id);
          if (t) fn(t);
        }, history);
      },
      removeContent(id: string) {
        edit((m) => {
          for (const t of m.targets) {
            t.content = t.content.filter((c) => c.id !== id);
            for (const c of t.content) if (c.parent === id) c.parent = undefined;
          }
        });
        dispatch({ type: 'select', sel: { kind: 'project' } });
      },
      allIds(): Set<string> {
        const s = new Set<string>();
        for (const t of stateRef.current.manifest.targets) {
          s.add(t.id);
          for (const c of t.content) s.add(c.id);
        }
        return s;
      },
    }),
    [edit, stateRef],
  );

  // stable identity: callers can depend on `editor` in hooks; `state` is refreshed every render
  const out = useRef({ ...api, state });
  out.current.state = state;
  return out.current;
}

export type Editor = ReturnType<typeof useEditor>;

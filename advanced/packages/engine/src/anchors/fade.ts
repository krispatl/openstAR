import type { Material, Object3D } from 'three';

/**
 * Hierarchical fade. Any Object3D can carry `userData.fade` (0..1); a material's effective
 * opacity is its base opacity times the product of fades up the tree. Materials can opt into
 * custom handling with `material.userData.applyFade(f)` (shader materials).
 */
export function setFade(obj: Object3D, f: number) {
  obj.userData.fade = f;
}

export function applyFade(root: Object3D, inherited = 1) {
  const f = inherited * (typeof root.userData.fade === 'number' ? root.userData.fade : 1);
  const mat = (root as Object3D & { material?: Material | Material[] }).material;
  if (mat) {
    const list = Array.isArray(mat) ? mat : [mat];
    for (const m of list) fadeMaterial(m, f);
  }
  for (const c of root.children) applyFade(c, f);
}

function fadeMaterial(m: Material, f: number) {
  const ud = m.userData as {
    baseOpacity?: number;
    baseTransparent?: boolean;
    applyFade?: (f: number) => void;
    lastFade?: number;
  };
  if (ud.lastFade === f) return;
  ud.lastFade = f;
  if (ud.applyFade) {
    ud.applyFade(f);
    return;
  }
  if (ud.baseOpacity === undefined) {
    ud.baseOpacity = m.opacity;
    ud.baseTransparent = m.transparent;
  }
  m.opacity = ud.baseOpacity * f;
  const needT = ud.baseTransparent || f < 0.999;
  if (m.transparent !== needT) {
    m.transparent = needT;
    m.needsUpdate = true;
  }
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
export const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.min(1, Math.max(0, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

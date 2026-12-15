import { Color, DoubleSide, ShaderMaterial, type Texture } from 'three';

const vert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */ `
uniform sampler2D map;
uniform int mode;          // 0 none, 1 chroma key, 2 stacked alpha (top colour / bottom mask)
uniform vec3 keyColor;
uniform float threshold;
uniform float smoothness;
uniform float opacity;
varying vec2 vUv;

vec2 rgb2uv(vec3 c) {
  return vec2(
    c.r * -0.169 + c.g * -0.331 + c.b * 0.5 + 0.5,
    c.r * 0.5 + c.g * -0.419 + c.b * -0.081 + 0.5
  );
}

void main() {
  vec4 col;
  float a = 1.0;
  if (mode == 2) {
    col = texture2D(map, vec2(vUv.x, 0.5 + vUv.y * 0.5));
    a = texture2D(map, vec2(vUv.x, vUv.y * 0.5)).r;
  } else {
    col = texture2D(map, vUv);
    if (mode == 1) {
      float d = distance(rgb2uv(col.rgb), rgb2uv(keyColor));
      a = smoothstep(threshold, threshold + smoothness, d);
      // despill: pull key colour out of the edges
      col.rgb = mix(col.rgb, vec3(dot(col.rgb, vec3(0.299, 0.587, 0.114))), (1.0 - a) * 0.8);
    }
  }
  float o = a * opacity;
  if (o < 0.004) discard;
  gl_FragColor = vec4(col.rgb, o);
  #include <colorspace_fragment>
}`;

export function createVideoMaterial(
  map: Texture,
  opts: { mode: 'none' | 'chroma' | 'stacked'; key: string; threshold: number; smoothness: number; opacity: number },
) {
  const m = new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: opts.mode !== 'none' || opts.opacity < 1,
    side: DoubleSide,
    uniforms: {
      map: { value: map },
      mode: { value: opts.mode === 'chroma' ? 1 : opts.mode === 'stacked' ? 2 : 0 },
      keyColor: { value: new Color(opts.key) },
      threshold: { value: opts.threshold },
      smoothness: { value: opts.smoothness },
      opacity: { value: opts.opacity },
    },
  });
  m.userData.baseOpacity = opts.opacity;
  m.userData.applyFade = (f: number) => {
    m.uniforms.opacity.value = m.userData.baseOpacity * f;
    m.transparent = true;
  };
  return m;
}

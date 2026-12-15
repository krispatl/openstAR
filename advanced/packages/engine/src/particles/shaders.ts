export const particleVertex = /* glsl */ `
uniform float uTime;
uniform vec3 uGravity;
uniform float uDrag;
uniform float uTurb;
uniform float uTurbScale;
uniform vec2 uSize;
uniform float uSizeScale;
uniform float uViewportHeight;
attribute float aBirth;
attribute float aLife;
attribute vec3 aVel;
attribute float aSeed;
varying float vAge;
varying float vSeed;

vec3 integrate(vec3 p0, vec3 v0, vec3 g, float k, float t) {
  if (k < 1e-4) return p0 + v0 * t + 0.5 * g * t * t;
  float e = 1.0 - exp(-k * t);
  return p0 + (v0 - g / k) * e / k + g * t / k;
}

void main() {
  float t = uTime - aBirth;
  float age = t / aLife;
  vAge = age;
  vSeed = aSeed;
  if (age < 0.0 || age > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // off-screen
    gl_PointSize = 0.0;
    return;
  }
  vec3 p = integrate(position, aVel, uGravity, uDrag, t);
  float s = uTurbScale;
  float ph = aSeed * 6.2831;
  p += uTurb * age * vec3(
    sin(p.y * s + uTime * 1.31 + ph),
    sin(p.z * s + uTime * 1.07 + ph * 2.0),
    sin(p.x * s + uTime * 0.93 + ph * 0.5)
  );
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float worldScale = length(modelViewMatrix[0].xyz) * uSizeScale;
  float size = mix(uSize.x, uSize.y, age) * worldScale;
  gl_PointSize = max(0.0, size * projectionMatrix[1][1] * uViewportHeight * 0.5 / max(0.0001, -mv.z));
}
`;

export const particleFragment = /* glsl */ `
uniform vec3 uColorStart;
uniform vec3 uColorEnd;
uniform vec2 uOpacity;
uniform float uFade;
uniform sampler2D uMap;
uniform float uHasMap;
varying float vAge;
varying float vSeed;

void main() {
  vec2 uv = gl_PointCoord;
  float a;
  vec4 tex = vec4(1.0);
  if (uHasMap > 0.5) {
    tex = texture2D(uMap, uv);
    a = tex.a;
  } else {
    float d = length(uv - 0.5) * 2.0;
    a = smoothstep(1.0, 0.0, d);
    a *= a;
  }
  vec3 col = mix(uColorStart, uColorEnd, vAge) * tex.rgb;
  float o = mix(uOpacity.x, uOpacity.y, vAge) * a * uFade;
  if (o < 0.003) discard;
  gl_FragColor = vec4(col, o);
  #include <colorspace_fragment>
}
`;

/* Hello 3DNeko Studio v0.3 — Native Zero-CDN WebGL2 Mesh, Seam & Dynamic Heatmap Renderer */

import type { ViewportShader } from '../../stores/uiStore';

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aMeta; // x: partId (0=bodice,1=gusset,2=sleeve,3=cuff,4=arm), y: seamFactor, z: bendWeight, w: baseStress
layout(location = 3) in vec3 aExplode;
layout(location = 4) in vec2 aQuadUV;
layout(location = 5) in vec2 aTexUV;

uniform mat4 uProj;
uniform mat4 uView;
uniform float uExplode;
uniform float uPoseAngle; // radians, 0..1.65
uniform float uTime;

out vec3 vNorm;
out vec3 vWorldPos;
out vec4 vMeta;
out vec2 vQuadUV;
out vec2 vTexUV;
out float vDynamicStretch;

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  vec3 pos = aPos;
  vec3 norm = aNorm;

  // Pivot arm/sleeve/cuff around right shoulder joint (0.26, 0.32, 0.0)
  vec3 pivot = vec3(0.26, 0.32, 0.0);
  float w = aMeta.z;
  if (w > 0.001 && abs(uPoseAngle) > 0.0001) {
    vec3 rel = pos - pivot;
    float ang = uPoseAngle * w;
    rel.xy = rot2(ang) * rel.xy;
    // Slight elbow flexion for lower sleeve when arm raises
    if (aMeta.x >= 1.5 && aPos.x > 0.56) {
      float elbowW = clamp((aPos.x - 0.56) * 2.2, 0.0, 1.0);
      rel.xz = rot2(uPoseAngle * 0.32 * elbowW) * rel.xz;
    }
    pos = pivot + rel;
    norm.xy = rot2(ang) * norm.xy;
  }

  // Exploded assembly offset along each minimal unit's separation vector
  pos += aExplode * uExplode;

  // Dynamic stretch field intensifies along front armhole seam & elbow outer fold with pose angle
  float poseFactor = clamp(abs(uPoseAngle) / 1.45, 0.0, 1.0);
  float pulse = 0.03 * sin(uTime * 3.0 + aPos.y * 8.0);
  vDynamicStretch = clamp(aMeta.w * (0.35 + 0.85 * poseFactor) + aMeta.y * 0.32 * poseFactor + pulse, 0.0, 1.45);

  vNorm = normalize(norm);
  vWorldPos = pos;
  vMeta = aMeta;
  vQuadUV = aQuadUV;
  vTexUV = aTexUV;
  gl_Position = uProj * uView * vec4(pos, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vNorm;
in vec3 vWorldPos;
in vec4 vMeta;
in vec2 vQuadUV;
in vec2 vTexUV;
in float vDynamicStretch;

uniform int uShaderMode; // 0=clay, 1=wire, 2=seam, 3=heat, 4=toon, 5=pbr (full render)
uniform vec3 uCamPos;
uniform float uFocusPart; // -1 = all, else 0..4
uniform sampler2D uBaseColorTex;
uniform int uHasBaseTex;
uniform vec4 uBaseColorFactor;
uniform float uMetallic;
uniform float uRoughness;

out vec4 fragColor;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 heatRamp(float v) {
  float t = clamp(v / 1.35, 0.0, 1.0);
  vec3 c0 = vec3(0.11, 0.24, 0.44); // calm navy
  vec3 c1 = vec3(0.06, 0.62, 0.68); // teal
  vec3 c2 = vec3(0.95, 0.80, 0.22); // chrome yellow
  vec3 c3 = vec3(0.92, 0.45, 0.14); // oxide orange
  vec3 c4 = vec3(0.86, 0.20, 0.18); // vermilion critical
  if (t < 0.28) return mix(c0, c1, t / 0.28);
  if (t < 0.56) return mix(c1, c2, (t - 0.28) / 0.28);
  if (t < 0.78) return mix(c2, c3, (t - 0.56) / 0.22);
  return mix(c3, c4, (t - 0.78) / 0.22);
}

void main() {
  vec3 N = normalize(vNorm);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L1 = normalize(vec3(0.55, 0.78, 0.62));
  vec3 L2 = normalize(vec3(-0.7, 0.25, -0.5));

  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float lit = 0.28 + 0.62 * diff1 + 0.22 * diff2;

  // Quad edge line detection from per-quad UV
  vec2 fw = fwidth(vQuadUV);
  vec2 edge = smoothstep(vec2(0.0), fw * 1.45, min(vQuadUV, 1.0 - vQuadUV));
  float wireLine = 1.0 - min(edge.x, edge.y);

  float partId = vMeta.x;
  float seam = vMeta.y;
  vec3 col;

  if (uShaderMode == 0) {
    // Clay white model inspection
    vec3 base = partId > 3.5 ? vec3(0.58, 0.72, 0.84) : vec3(0.88, 0.87, 0.84);
    col = base * lit + vec3(0.14, 0.16, 0.20) * rim;
  } else if (uShaderMode == 1) {
    // Quad topology wireframe over dark matte clay
    vec3 base = vec3(0.14, 0.16, 0.20) * (0.65 + 0.45 * diff1);
    vec3 lineCol = seam > 0.55 ? vec3(0.90, 0.72, 0.18) : vec3(0.32, 0.74, 0.92);
    col = mix(base, lineCol, wireLine * 0.88);
  } else if (uShaderMode == 2) {
    // Seam & unit boundary inspection (cyan bodice, ivory sleeve, gusset teal, indigo seam band)
    vec3 unitCol = vec3(0.88, 0.88, 0.86);
    if (partId < 0.5) unitCol = vec3(0.68, 0.86, 0.88);
    else if (partId < 1.5) unitCol = vec3(0.26, 0.68, 0.62);
    else if (partId < 2.5) unitCol = vec3(0.93, 0.92, 0.89);
    else if (partId < 3.5) unitCol = vec3(0.85, 0.72, 0.44);
    else unitCol = vec3(0.56, 0.70, 0.82);
    vec3 seamBand = vec3(0.10, 0.24, 0.46);
    vec3 albedo = mix(unitCol, seamBand, smoothstep(0.45, 0.82, seam));
    col = albedo * lit + vec3(0.12, 0.16, 0.22) * rim;
    col = mix(col, vec3(0.12, 0.14, 0.18), wireLine * 0.12);
  } else if (uShaderMode == 3) {
    // Dynamic deformation stress heatmap
    vec3 hm = heatRamp(vDynamicStretch);
    col = hm * (0.58 + 0.48 * diff1) + vec3(0.18) * rim * smoothstep(0.7, 1.2, vDynamicStretch);
    col = mix(col, vec3(0.08, 0.10, 0.14), wireLine * 0.14);
  } else if (uShaderMode == 5) {
    // Full Textured PBR Studio Render (Zero-CDN native GLB baseColor + metallic/roughness)
    vec3 texLinear = uHasBaseTex == 1 ? texture(uBaseColorTex, vTexUV).rgb : vec3(1.0);
    vec3 albedo = texLinear * uBaseColorFactor.rgb;
    float rough = clamp(uRoughness, 0.06, 0.96);
    float metal = clamp(uMetallic, 0.0, 1.0);

    vec3 Lkey = normalize(vec3(0.45, 0.72, 0.78));
    vec3 Lfill = normalize(vec3(-0.78, 0.30, 0.42));
    vec3 Lrim = normalize(vec3(-0.20, 0.55, -0.82));

    float ndlKey = max(dot(N, Lkey), 0.0);
    float ndlFill = max(dot(N, Lfill), 0.0);
    float ndlRim = max(dot(N, Lrim), 0.0);

    float hemi = N.y * 0.5 + 0.5;
    vec3 envAmb = mix(vec3(0.14, 0.15, 0.20), vec3(0.36, 0.39, 0.46), hemi);

    vec3 Hkey = normalize(Lkey + V);
    vec3 Hfill = normalize(Lfill + V);
    float shininess = mix(128.0, 8.0, rough * rough);
    float specNorm = (shininess + 8.0) / 28.0;
    float specKey = pow(max(dot(N, Hkey), 0.0), shininess) * specNorm * ndlKey;
    float specFill = pow(max(dot(N, Hfill), 0.0), shininess * 0.6) * (specNorm * 0.45) * ndlFill;

    vec3 F0 = mix(vec3(0.045), albedo, metal);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 specCol = mix(F0, vec3(1.0), fresnel * (1.0 - rough * 0.65));

    vec3 diffCol = albedo * (1.0 - metal);
    vec3 directDiff = diffCol * (vec3(1.02, 0.99, 0.95) * ndlKey * 0.92 + vec3(0.84, 0.90, 1.0) * ndlFill * 0.42 + vec3(0.95, 0.96, 1.0) * ndlRim * 0.28);
    vec3 directSpec = specCol * (specKey * 0.42 + specFill * 0.18 + rim * (0.14 + 0.36 * metal));
    vec3 envSpec = mix(vec3(0.08, 0.09, 0.14), vec3(0.65, 0.70, 0.80), hemi) * F0 * (1.0 - rough * 0.55) * (0.35 + 0.9 * metal);

    vec3 hdr = diffCol * envAmb + directDiff + directSpec + envSpec;
    if (uFocusPart >= 0.0 && abs(partId - uFocusPart) > 0.45) {
      hdr *= 0.45;
    }
    vec3 mapped = acesToneMap(hdr * 1.05);
    fragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), 1.0);
    return;
  } else {
    // Cel / Toon 3-band shading
    float band = diff1 > 0.62 ? 1.0 : (diff1 > 0.22 ? 0.72 : 0.45);
    vec3 texLin = uHasBaseTex == 1 ? pow(texture(uBaseColorTex, vTexUV).rgb, vec3(1.0 / 2.2)) : vec3(1.0);
    vec3 base = uHasBaseTex == 1 ? texLin * uBaseColorFactor.rgb
              : (partId < 0.5 ? vec3(0.78, 0.72, 0.92)
              : partId < 2.5 ? vec3(0.92, 0.89, 0.96)
              : partId < 3.5 ? vec3(0.90, 0.78, 0.46)
              : vec3(0.96, 0.88, 0.85));
    col = base * band + vec3(0.24, 0.22, 0.34) * step(0.52, rim);
  }

  // Highlight selected minimal unit while gently dimming siblings
  if (uFocusPart >= 0.0 && abs(partId - uFocusPart) > 0.45) {
    col *= 0.48;
  }

  // Gamma polish
  col = pow(clamp(col, 0.0, 1.0), vec3(0.94));
  fragColor = vec4(col, 1.0);
}`;

const GRID_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() {
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const GRID_FRAG = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 fragColor;
void main() { fragColor = uColor; }`;

export interface ViewportMaterial {
  baseColorFactor: [number, number, number, number];
  metallicFactor: number;
  roughnessFactor: number;
  imageIndex: number;
}

export interface ViewportDrawCall {
  firstVertex: number;
  vertexCount: number;
  materialIndex: number;
}

export interface ViewportGeometry {
  positions: Float32Array;
  normals: Float32Array;
  metas: Float32Array;
  explodes: Float32Array;
  quadUVs: Float32Array;
  texUVs?: Float32Array;
  drawCalls?: ViewportDrawCall[];
  materials?: ViewportMaterial[];
  imageBlobs?: Array<Blob | null>;
  vertexCount: number;
  label: string;
}

export interface ViewportRenderParams {
  yaw: number;
  pitch: number;
  zoom: number;
  shader: ViewportShader;
  explode: number;
  poseDeg: number;
  focusPart: number;
  time: number;
}

type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('WebGL2 createShader failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`WebGL2 shader compile failed: ${log}`);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram();
  if (!p) throw new Error('WebGL2 createProgram failed');
  const vShader = compileShader(gl, gl.VERTEX_SHADER, vs);
  const fShader = compileShader(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, vShader);
  gl.attachShader(p, fShader);
  gl.linkProgram(p);
  gl.deleteShader(vShader);
  gl.deleteShader(fShader);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`WebGL2 program link failed: ${log}`);
  }
  return p;
}

function mat4Perspective(fovy: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3): Float32Array {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const norm = (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = norm(sub(eye, target));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

/**
 * Procedural vintage minivan ("老式小面包") quad + gaussian-splat inspection mesh.
 * Explodable into lower body (Part 0), greenhouse/roof (Part 1), wheels (Part 2),
 * and bumpers/lamps/rack (Part 3).
 */
export function buildVintageVanGeometry(): ViewportGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const meta: number[] = [];
  const exp: number[] = [];
  const quv: number[] = [];

  const pushQuad = (
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    p3: Vec3,
    partId: number,
    seam: number,
    stress: number,
    ex: Vec3,
  ) => {
    const ux = p1[0] - p0[0];
    const uy = p1[1] - p0[1];
    const uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0];
    const vy = p3[1] - p0[1];
    const vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const m: Vec4 = [partId, seam, 0.0, stress];
    const verts: Array<[Vec3, [number, number]]> = [
      [p0, [0, 0]], [p1, [1, 0]], [p2, [1, 1]],
      [p0, [0, 0]], [p2, [1, 1]], [p3, [0, 1]],
    ];
    for (const [p, uv] of verts) {
      pos.push(p[0], p[1], p[2]);
      norm.push(nx, ny, nz);
      meta.push(m[0], m[1], m[2], m[3]);
      exp.push(ex[0], ex[1], ex[2]);
      quv.push(uv[0], uv[1]);
    }
  };

  const pushBox = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    partId: number,
    seam: number,
    stress: number,
    ex: Vec3,
    bevelTop = 0,
  ) => {
    const x0 = cx - sx * 0.5;
    const x1 = cx + sx * 0.5;
    const y0 = cy - sy * 0.5;
    const y1 = cy + sy * 0.5;
    const z0 = cz - sz * 0.5;
    const z1 = cz + sz * 0.5;
    const bt = bevelTop;
    const a: Vec3 = [x0, y0, z1];
    const b: Vec3 = [x1, y0, z1];
    const c: Vec3 = [x1 - bt, y1, z1 - bt * 0.6];
    const d: Vec3 = [x0 + bt, y1, z1 - bt * 0.6];
    const e: Vec3 = [x0, y0, z0];
    const f: Vec3 = [x1, y0, z0];
    const g: Vec3 = [x1 - bt, y1, z0 + bt * 0.6];
    const h: Vec3 = [x0 + bt, y1, z0 + bt * 0.6];
    pushQuad(a, b, c, d, partId, seam, stress, ex);
    pushQuad(f, e, h, g, partId, seam, stress, ex);
    pushQuad(b, f, g, c, partId, seam, stress, ex);
    pushQuad(e, a, d, h, partId, seam, stress, ex);
    pushQuad(d, c, g, h, partId, seam, stress, ex);
    pushQuad(e, f, b, a, partId, seam, stress, ex);
  };

  const pushWheel = (cx: number, cy: number, cz: number, radius: number, width: number, ex: Vec3) => {
    const segs = 16;
    const xL = cx - width * 0.5;
    const xR = cx + width * 0.5;
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const y0 = cy + Math.cos(a0) * radius;
      const z0 = cz + Math.sin(a0) * radius;
      const y1 = cy + Math.cos(a1) * radius;
      const z1 = cz + Math.sin(a1) * radius;
      pushQuad([xL, y0, z0], [xR, y0, z0], [xR, y1, z1], [xL, y1, z1], 2, 0.2, 0.25, ex);
      pushQuad([xR, cy, cz], [xR, y1, z1], [xR, y0, z0], [xR, cy, cz], 3, 0.4, 0.15, ex);
      pushQuad([xL, cy, cz], [xL, y0, z0], [xL, y1, z1], [xL, cy, cz], 3, 0.4, 0.15, ex);
    }
  };

  // Part 0: Lower classic loaf-van hull
  pushBox(0.0, -0.08, 0.0, 0.68, 0.34, 1.38, 0, 0.12, 0.18, [0, 0, 0], 0.02);
  pushBox(0.0, -0.04, 0.0, 0.71, 0.05, 1.34, 0, 0.85, 0.32, [0, 0, 0], 0);

  // Part 1: Greenhouse cabin + rounded vintage roof + roof luggage rack
  pushBox(0.0, 0.24, -0.02, 0.63, 0.31, 1.24, 1, 0.22, 0.42, [0, 0.28, 0], 0.06);
  pushBox(0.0, 0.42, -0.02, 0.50, 0.05, 1.10, 1, 0.45, 0.25, [0, 0.36, 0], 0.03);
  pushBox(-0.22, 0.47, -0.10, 0.025, 0.05, 0.78, 3, 0.7, 0.3, [0, 0.48, 0], 0);
  pushBox(0.22, 0.47, -0.10, 0.025, 0.05, 0.78, 3, 0.7, 0.3, [0, 0.48, 0], 0);
  pushBox(0.0, 0.48, -0.46, 0.46, 0.025, 0.03, 3, 0.7, 0.3, [0, 0.48, 0], 0);
  pushBox(0.0, 0.48, 0.26, 0.46, 0.025, 0.03, 3, 0.7, 0.3, [0, 0.48, 0], 0);

  // Part 3: Front grille, twin headlights, front & rear chrome bumpers
  pushBox(0.0, -0.22, 0.71, 0.72, 0.08, 0.08, 3, 0.9, 0.55, [0, -0.05, 0.25], 0);
  pushBox(0.0, -0.22, -0.71, 0.72, 0.08, 0.08, 3, 0.9, 0.55, [0, -0.05, -0.25], 0);
  pushBox(-0.22, -0.06, 0.70, 0.12, 0.10, 0.04, 3, 1.0, 0.85, [0, 0, 0.22], 0.01);
  pushBox(0.22, -0.06, 0.70, 0.12, 0.10, 0.04, 3, 1.0, 0.85, [0, 0, 0.22], 0.01);
  pushBox(0.0, -0.09, 0.695, 0.24, 0.09, 0.03, 3, 0.75, 0.45, [0, 0, 0.18], 0);

  // Part 2: Four wheels tucked in vintage wheel arches
  pushWheel(-0.34, -0.26, 0.40, 0.145, 0.11, [-0.22, -0.10, 0.06]);
  pushWheel(0.34, -0.26, 0.40, 0.145, 0.11, [0.22, -0.10, 0.06]);
  pushWheel(-0.34, -0.26, -0.40, 0.145, 0.11, [-0.22, -0.10, -0.06]);
  pushWheel(0.34, -0.26, -0.40, 0.145, 0.11, [0.22, -0.10, -0.06]);

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    metas: new Float32Array(meta),
    explodes: new Float32Array(exp),
    quadUVs: new Float32Array(quv),
    vertexCount: pos.length / 3,
    label: '老式小面包 · 3DGS Preview',
  };
}

/**
 * Procedural native-quad modular garment assembly (R0 sleeve, armhole gusset, bodice, cuff, inner arm).
 */
export function buildModularSleeveGeometry(): ViewportGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const meta: number[] = [];
  const exp: number[] = [];
  const quv: number[] = [];

  const pushQuad = (
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    p3: Vec3,
    m0: Vec4,
    m1: Vec4,
    m2: Vec4,
    m3: Vec4,
    ex: Vec3,
  ) => {
    const ux = p1[0] - p0[0];
    const uy = p1[1] - p0[1];
    const uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0];
    const vy = p3[1] - p0[1];
    const vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const verts: Array<[Vec3, Vec4, [number, number]]> = [
      [p0, m0, [0, 0]],
      [p1, m1, [1, 0]],
      [p2, m2, [1, 1]],
      [p0, m0, [0, 0]],
      [p2, m2, [1, 1]],
      [p3, m3, [0, 1]],
    ];
    for (const [p, m, uv] of verts) {
      pos.push(p[0], p[1], p[2]);
      norm.push(nx, ny, nz);
      meta.push(m[0], m[1], m[2], m[3]);
      exp.push(ex[0], ex[1], ex[2]);
      quv.push(uv[0], uv[1]);
    }
  };

  interface GridVert {
    p: Vec3;
    m: Vec4;
  }

  // Part 0: Cross-collar right bodice torso shell
  {
    const rows = 14;
    const cols = 20;
    const grid: GridVert[][] = [];
    for (let r = 0; r <= rows; r += 1) {
      const v = r / rows;
      const y = -0.30 + v * 0.86;
      const rx = 0.25 + 0.06 * Math.sin(v * Math.PI) - 0.05 * Math.pow(v, 3);
      const rz = 0.20 + 0.05 * Math.sin(v * Math.PI * 0.9);
      const row: GridVert[] = [];
      for (let c = 0; c <= cols; c += 1) {
        const u = c / cols;
        const a = (u - 0.5) * Math.PI * 1.42;
        const x = -0.05 + Math.cos(a) * rx;
        const z = Math.sin(a) * rz;
        const armDist = Math.hypot((x - 0.21) * 2.2, (y - 0.28) * 2.4, (z - 0.06) * 2.4);
        const seam = Math.max(0, 1 - armDist * 1.35);
        const stress = Math.max(0.08, seam * 0.95);
        const bendW = seam * 0.28;
        row.push({ p: [x, y, z], m: [0, seam, bendW, stress] });
      }
      grid.push(row);
    }
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        pushQuad(
          grid[r][c].p, grid[r][c + 1].p, grid[r + 1][c + 1].p, grid[r + 1][c].p,
          grid[r][c].m, grid[r][c + 1].m, grid[r + 1][c + 1].m, grid[r + 1][c].m,
          [-0.26, 0.0, 0.0],
        );
      }
    }
  }

  // Part 1: Armhole seam collar & underarm diamond gusset ring
  {
    const segs = 28;
    const rings = 5;
    const grid: GridVert[][] = [];
    for (let r = 0; r <= rings; r += 1) {
      const t = r / rings;
      const row: GridVert[] = [];
      for (let s = 0; s <= segs; s += 1) {
        const a = (s / segs) * Math.PI * 2;
        const ry = 0.175 + 0.02 * Math.sin(a * 2);
        const rz = 0.145 + 0.02 * Math.cos(a);
        const x = 0.19 + t * 0.11;
        const y = 0.28 + Math.cos(a) * ry * (1 - 0.12 * t);
        const z = Math.sin(a) * rz * (1 - 0.08 * t);
        const frontHot = Math.max(0, Math.sin(a + 0.55)) * Math.max(0, 0.6 - Math.cos(a));
        const stress = 0.42 + 0.85 * frontHot;
        const seam = 1.0 - Math.abs(t - 0.5) * 1.4;
        row.push({ p: [x, y, z], m: [1, Math.max(0.25, seam), 0.35 + 0.35 * t, stress] });
      }
      grid.push(row);
    }
    for (let r = 0; r < rings; r += 1) {
      for (let s = 0; s < segs; s += 1) {
        pushQuad(
          grid[r][s].p, grid[r + 1][s].p, grid[r + 1][s + 1].p, grid[r][s + 1].p,
          grid[r][s].m, grid[r + 1][s].m, grid[r + 1][s + 1].m, grid[r][s + 1].m,
          [0.04, 0.08, 0.0],
        );
      }
    }
  }

  // Part 2: Dual-panel lantern/puff right sleeve
  {
    const rings = 22;
    const segs = 28;
    const grid: GridVert[][] = [];
    for (let r = 0; r <= rings; r += 1) {
      const t = r / rings;
      const cx = 0.28 + t * 0.54;
      const cy = 0.29 - t * 0.50 - 0.06 * Math.sin(t * Math.PI);
      const cz = 0.02 * Math.sin(t * Math.PI);
      const puff = 0.135 + 0.105 * Math.pow(Math.sin(Math.min(1, t * 1.08) * Math.PI), 1.35) * (0.45 + 0.85 * t);
      const rad = t > 0.86 ? puff * (1 - ((t - 0.86) / 0.14) * 0.48) : puff;
      const row: GridVert[] = [];
      for (let s = 0; s <= segs; s += 1) {
        const a = (s / segs) * Math.PI * 2;
        const foldAmp = 0.016 * Math.sin(t * Math.PI) * (0.35 + t * 0.9);
        const pleat = foldAmp * Math.sin(a * 7 + t * 4.5);
        const rx = rad + pleat;
        const droop = Math.max(0, -Math.sin(a)) * 0.045 * Math.sin(t * Math.PI);
        const px = cx + Math.sin(a) * rx * 0.42;
        const py = cy + Math.sin(a) * rx * 0.92 - droop;
        const pz = cz + Math.cos(a) * rx;
        const seamEdge = (t < 0.09 ? 1.0 - t / 0.09 : 0.0) + (Math.abs(Math.cos(a)) < 0.11 ? 0.55 : 0.0);
        const elbowZone = Math.exp(-Math.pow((t - 0.48) * 5.0, 2)) * Math.max(0, -Math.sin(a));
        const rootZone = Math.exp(-Math.pow(t * 7.5, 2)) * Math.max(0, Math.cos(a - 0.4));
        const stress = 0.14 + 0.72 * elbowZone + 1.05 * rootZone;
        const bendW = Math.min(1.0, 0.55 + t * 0.55);
        row.push({ p: [px, py, pz], m: [2, Math.min(1, seamEdge), bendW, stress] });
      }
      grid.push(row);
    }
    for (let r = 0; r < rings; r += 1) {
      for (let s = 0; s < segs; s += 1) {
        pushQuad(
          grid[r][s].p, grid[r + 1][s].p, grid[r + 1][s + 1].p, grid[r][s + 1].p,
          grid[r][s].m, grid[r + 1][s].m, grid[r + 1][s + 1].m, grid[r][s + 1].m,
          [0.24, -0.10, 0.0],
        );
      }
    }
  }

  // Part 3: Double-walled wrist cuff piping ring
  {
    const rings = 5;
    const segs = 28;
    const grid: GridVert[][] = [];
    for (let r = 0; r <= rings; r += 1) {
      const t = r / rings;
      const cx = 0.81 + t * 0.09;
      const cy = -0.20 - t * 0.08;
      const rad = 0.082 + 0.012 * Math.sin(t * Math.PI);
      const row: GridVert[] = [];
      for (let s = 0; s <= segs; s += 1) {
        const a = (s / segs) * Math.PI * 2;
        const px = cx + Math.sin(a) * rad * 0.42;
        const py = cy + Math.sin(a) * rad * 0.92;
        const pz = Math.cos(a) * rad;
        row.push({ p: [px, py, pz], m: [3, t < 0.25 ? 0.85 : 0.15, 1.0, 0.18] });
      }
      grid.push(row);
    }
    for (let r = 0; r < rings; r += 1) {
      for (let s = 0; s < segs; s += 1) {
        pushQuad(
          grid[r][s].p, grid[r + 1][s].p, grid[r + 1][s + 1].p, grid[r][s + 1].p,
          grid[r][s].m, grid[r + 1][s].m, grid[r + 1][s + 1].m, grid[r][s + 1].m,
          [0.44, -0.24, 0.0],
        );
      }
    }
  }

  // Part 4: R0 inner arm core poking cleanly through cuff cavity
  {
    const rings = 10;
    const segs = 18;
    const grid: GridVert[][] = [];
    for (let r = 0; r <= rings; r += 1) {
      const t = r / rings;
      const cx = 0.36 + t * 0.66;
      const cy = 0.21 - t * 0.60;
      const rad = t > 0.84 ? 0.045 * (1 - (t - 0.84) * 2.5) : 0.056 - t * 0.014;
      const row: GridVert[] = [];
      for (let s = 0; s <= segs; s += 1) {
        const a = (s / segs) * Math.PI * 2;
        const px = cx + Math.sin(a) * rad * 0.42;
        const py = cy + Math.sin(a) * rad * 0.92;
        const pz = Math.cos(a) * rad;
        row.push({ p: [px, py, pz], m: [4, 0.0, 0.7 + 0.3 * t, 0.06] });
      }
      grid.push(row);
    }
    for (let r = 0; r < rings; r += 1) {
      for (let s = 0; s < segs; s += 1) {
        pushQuad(
          grid[r][s].p, grid[r + 1][s].p, grid[r + 1][s + 1].p, grid[r][s + 1].p,
          grid[r][s].m, grid[r + 1][s].m, grid[r + 1][s + 1].m, grid[r][s + 1].m,
          [0.0, 0.0, 0.0],
        );
      }
    }
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    metas: new Float32Array(meta),
    explodes: new Float32Array(exp),
    quadUVs: new Float32Array(quv),
    vertexCount: pos.length / 3,
    label: 'R0 Modular Sleeve & Armhole Assembly (Native Quad)',
  };
}

interface GltfJson {
  accessors?: Array<{ bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }>;
  bufferViews?: Array<{ byteOffset?: number; byteLength?: number }>;
  images?: Array<{ bufferView?: number; mimeType?: string }>;
  textures?: Array<{ source?: number }>;
  materials?: Array<{
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      metallicFactor?: number;
      roughnessFactor?: number;
      baseColorTexture?: { index?: number };
    };
  }>;
  meshes?: Array<{
    primitives?: Array<{
      attributes?: { POSITION?: number; NORMAL?: number; TEXCOORD_0?: number };
      indices?: number;
      material?: number;
    }>;
  }>;
}

/**
 * Lightweight zero-dependency GLB 2.0 parser -> flattened triangle mesh arrays for WebGL2.
 */
export function parseGlbBinary(arrayBuffer: ArrayBuffer): ViewportGeometry {
  const dv = new DataView(arrayBuffer);
  if (arrayBuffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) {
    throw new Error('Not a valid GLB 2.0 binary');
  }
  let offset = 12;
  let gltf: GltfJson | null = null;
  let binStart = 0;
  while (offset + 8 <= arrayBuffer.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (chunkType === 0x4e4f534a) {
      const jsonBytes = new Uint8Array(arrayBuffer, offset, chunkLen);
      gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes)) as GltfJson;
    } else if (chunkType === 0x004e4942) {
      binStart = offset;
    }
    offset += chunkLen;
  }
  if (!gltf || !binStart || !Array.isArray(gltf.meshes) || !gltf.accessors || !gltf.bufferViews) {
    throw new Error('GLB missing meshes or binary chunk');
  }

  const accessors = gltf.accessors;
  const bufferViews = gltf.bufferViews;

  const readAccessor = (idx: number): Float32Array | Uint16Array | Uint32Array | Uint8Array => {
    const acc = accessors[idx];
    const bv = bufferViews[acc.bufferView];
    const byteOffset = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const comps = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[acc.type] || 1;
    const count = acc.count * comps;
    if (acc.componentType === 5126) return new Float32Array(arrayBuffer, byteOffset, count);
    if (acc.componentType === 5123) return new Uint16Array(arrayBuffer, byteOffset, count);
    if (acc.componentType === 5125) return new Uint32Array(arrayBuffer, byteOffset, count);
    return new Uint8Array(arrayBuffer, byteOffset, count);
  };

  const pos: number[] = [];
  const norm: number[] = [];
  const meta: number[] = [];
  const exp: number[] = [];
  const quv: number[] = [];
  const tuv: number[] = [];
  const drawCalls: ViewportDrawCall[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const imageBlobs: Array<Blob | null> = (gltf.images || []).map((img) => {
    if (img.bufferView === undefined) return null;
    const bv = bufferViews[img.bufferView];
    if (!bv || !bv.byteLength) return null;
    const start = binStart + (bv.byteOffset || 0);
    const bytes = new Uint8Array(arrayBuffer, start, bv.byteLength);
    return new Blob([bytes.slice()], { type: img.mimeType || 'image/png' });
  });

  const materials: ViewportMaterial[] = (gltf.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    let imageIndex = -1;
    if (pbr.baseColorTexture && pbr.baseColorTexture.index !== undefined) {
      const tex = (gltf.textures || [])[pbr.baseColorTexture.index];
      if (tex && tex.source !== undefined) imageIndex = tex.source;
    }
    const bcf = Array.isArray(pbr.baseColorFactor) && pbr.baseColorFactor.length >= 4
      ? ([pbr.baseColorFactor[0], pbr.baseColorFactor[1], pbr.baseColorFactor[2], pbr.baseColorFactor[3]] as [number, number, number, number])
      : ([1, 1, 1, 1] as [number, number, number, number]);
    return {
      baseColorFactor: bcf,
      metallicFactor: typeof pbr.metallicFactor === 'number' ? pbr.metallicFactor : 0.0,
      roughnessFactor: typeof pbr.roughnessFactor === 'number' ? pbr.roughnessFactor : 0.48,
      imageIndex,
    };
  });

  gltf.meshes.forEach((mesh, meshIdx) => {
    (mesh.primitives || []).forEach((prim) => {
      if (prim.attributes?.POSITION === undefined) return;
      const pArr = readAccessor(prim.attributes.POSITION);
      const nArr = prim.attributes?.NORMAL !== undefined ? readAccessor(prim.attributes.NORMAL) : null;
      const uvArr = prim.attributes?.TEXCOORD_0 !== undefined ? readAccessor(prim.attributes.TEXCOORD_0) : null;
      const idxArr = prim.indices !== undefined ? readAccessor(prim.indices) : null;
      const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(pArr.length / 9);
      const partId = meshIdx % 4;
      const firstVertex = pos.length / 3;
      for (let t = 0; t < triCount; t += 1) {
        const i0 = idxArr ? idxArr[t * 3] : t * 3;
        const i1 = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
        const i2 = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
        const p0: Vec3 = [pArr[i0 * 3], pArr[i0 * 3 + 1], pArr[i0 * 3 + 2]];
        const p1: Vec3 = [pArr[i1 * 3], pArr[i1 * 3 + 1], pArr[i1 * 3 + 2]];
        const p2: Vec3 = [pArr[i2 * 3], pArr[i2 * 3 + 1], pArr[i2 * 3 + 2]];
        for (const p of [p0, p1, p2]) {
          if (p[0] < minX) minX = p[0];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[1] > maxY) maxY = p[1];
          if (p[2] < minZ) minZ = p[2];
          if (p[2] > maxZ) maxZ = p[2];
        }
        const ux = p1[0] - p0[0];
        const uy = p1[1] - p0[1];
        const uz = p1[2] - p0[2];
        const vx = p2[0] - p0[0];
        const vy = p2[1] - p0[1];
        const vz = p2[2] - p0[2];
        let fnx = uy * vz - uz * vy;
        let fny = uz * vx - ux * vz;
        let fnz = ux * vy - uy * vx;
        const nl = Math.hypot(fnx, fny, fnz) || 1;
        fnx /= nl;
        fny /= nl;
        fnz /= nl;

        const corners: Array<[number, Vec3, [number, number]]> = [
          [i0, p0, [0, 0]],
          [i1, p1, [1, 0]],
          [i2, p2, [0.5, 1]],
        ];
        for (const [vi, p, uv] of corners) {
          pos.push(p[0], p[1], p[2]);
          if (nArr) norm.push(nArr[vi * 3], nArr[vi * 3 + 1], nArr[vi * 3 + 2]);
          else norm.push(fnx, fny, fnz);
          meta.push(partId, 0.0, 0.0, 0.35 + 0.55 * Math.abs(fny));
          exp.push((partId - 1.5) * 0.16, 0, 0);
          quv.push(uv[0], uv[1]);
          if (uvArr) tuv.push(uvArr[vi * 2], uvArr[vi * 2 + 1]);
          else tuv.push(0.0, 0.0);
        }
      }
      const primVerts = pos.length / 3 - firstVertex;
      if (primVerts > 0) {
        drawCalls.push({
          firstVertex,
          vertexCount: primVerts,
          materialIndex: typeof prim.material === 'number' ? prim.material : -1,
        });
      }
    });
  });

  if (pos.length === 0) throw new Error('GLB contained zero triangles');

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
  const scale = 1.35 / span;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (pos[i] - cx) * scale;
    pos[i + 1] = (pos[i + 1] - cy) * scale;
    pos[i + 2] = (pos[i + 2] - cz) * scale;
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    metas: new Float32Array(meta),
    explodes: new Float32Array(exp),
    quadUVs: new Float32Array(quv),
    texUVs: new Float32Array(tuv),
    drawCalls,
    materials,
    imageBlobs,
    vertexCount: pos.length / 3,
    label: `Loaded GLB (${Math.round(pos.length / 9)} tris)`,
  };
}

export class WebGL2StudioViewport {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  gridProg: WebGLProgram;
  u: {
    proj: WebGLUniformLocation | null;
    view: WebGLUniformLocation | null;
    explode: WebGLUniformLocation | null;
    poseAngle: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    shaderMode: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    focusPart: WebGLUniformLocation | null;
    baseColorTex: WebGLUniformLocation | null;
    hasBaseTex: WebGLUniformLocation | null;
    baseColorFactor: WebGLUniformLocation | null;
    metallic: WebGLUniformLocation | null;
    roughness: WebGLUniformLocation | null;
  };
  gu: {
    proj: WebGLUniformLocation | null;
    view: WebGLUniformLocation | null;
    color: WebGLUniformLocation | null;
  };
  meshVao: WebGLVertexArrayObject | null;
  meshBuffers: WebGLBuffer[] = [];
  glTextures: Array<WebGLTexture | null> = [];
  materials: ViewportMaterial[] = [];
  drawCalls: ViewportDrawCall[] = [];
  whiteTex: WebGLTexture | null = null;
  anisoExt: EXT_texture_filter_anisotropic | null = null;
  uploadToken = 0;
  gridVao: WebGLVertexArrayObject | null = null;
  gridBuffer: WebGLBuffer | null = null;
  gridCount = 0;
  vertexCount = 0;
  meshLabel = '';
  isCustomGlb = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    if (typeof navigator !== 'undefined' && /\bjsdom\b/i.test(navigator.userAgent)) {
      throw new Error('WebGL2 not available');
    }
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;

    this.prog = createProgram(gl, VERT_SRC, FRAG_SRC);
    this.gridProg = createProgram(gl, GRID_VERT, GRID_FRAG);
    this.u = {
      proj: gl.getUniformLocation(this.prog, 'uProj'),
      view: gl.getUniformLocation(this.prog, 'uView'),
      explode: gl.getUniformLocation(this.prog, 'uExplode'),
      poseAngle: gl.getUniformLocation(this.prog, 'uPoseAngle'),
      time: gl.getUniformLocation(this.prog, 'uTime'),
      shaderMode: gl.getUniformLocation(this.prog, 'uShaderMode'),
      camPos: gl.getUniformLocation(this.prog, 'uCamPos'),
      focusPart: gl.getUniformLocation(this.prog, 'uFocusPart'),
      baseColorTex: gl.getUniformLocation(this.prog, 'uBaseColorTex'),
      hasBaseTex: gl.getUniformLocation(this.prog, 'uHasBaseTex'),
      baseColorFactor: gl.getUniformLocation(this.prog, 'uBaseColorFactor'),
      metallic: gl.getUniformLocation(this.prog, 'uMetallic'),
      roughness: gl.getUniformLocation(this.prog, 'uRoughness'),
    };
    this.gu = {
      proj: gl.getUniformLocation(this.gridProg, 'uProj'),
      view: gl.getUniformLocation(this.gridProg, 'uView'),
      color: gl.getUniformLocation(this.gridProg, 'uColor'),
    };

    this.meshVao = gl.createVertexArray();
    this.whiteTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.whiteTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');

    this._buildGrid();
  }

  private _buildGrid(): void {
    const gl = this.gl;
    const pts: number[] = [];
    const y = -0.56;
    for (let i = -5; i <= 5; i += 1) {
      const v = i * 0.24;
      pts.push(v, y, -1.2, v, y, 1.2);
      pts.push(-1.2, y, v, 1.2, y, v);
    }
    for (const rad of [0.82, 1.18]) {
      const segs = 64;
      for (let s = 0; s < segs; s += 1) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        pts.push(Math.cos(a0) * rad, y + 0.002, Math.sin(a0) * rad);
        pts.push(Math.cos(a1) * rad, y + 0.002, Math.sin(a1) * rad);
      }
    }
    this.gridCount = pts.length / 3;
    this.gridVao = gl.createVertexArray();
    gl.bindVertexArray(this.gridVao);
    this.gridBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  uploadGeometry(geo: ViewportGeometry, isCustom = false): void {
    const gl = this.gl;
    const token = ++this.uploadToken;
    this.meshBuffers.forEach((b) => gl.deleteBuffer(b));
    this.meshBuffers = [];
    this.glTextures.forEach((tx) => {
      if (tx) gl.deleteTexture(tx);
    });
    this.glTextures = [];
    gl.bindVertexArray(this.meshVao);

    const bindAttr = (loc: number, data: Float32Array, size: number) => {
      const b = gl.createBuffer();
      if (!b) return;
      this.meshBuffers.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };

    bindAttr(0, geo.positions, 3);
    bindAttr(1, geo.normals, 3);
    bindAttr(2, geo.metas, 4);
    bindAttr(3, geo.explodes, 3);
    bindAttr(4, geo.quadUVs, 2);
    bindAttr(5, geo.texUVs || new Float32Array((geo.vertexCount || 0) * 2), 2);
    gl.bindVertexArray(null);

    this.vertexCount = geo.vertexCount;
    this.meshLabel = geo.label || '';
    this.isCustomGlb = isCustom;
    this.materials = Array.isArray(geo.materials) ? geo.materials : [];
    this.drawCalls =
      Array.isArray(geo.drawCalls) && geo.drawCalls.length
        ? geo.drawCalls
        : [{ firstVertex: 0, vertexCount: geo.vertexCount, materialIndex: -1 }];

    const blobs = Array.isArray(geo.imageBlobs) ? geo.imageBlobs : [];
    this.glTextures = new Array<WebGLTexture | null>(blobs.length).fill(null);
    blobs.forEach((blob, idx) => {
      if (!blob || typeof createImageBitmap !== 'function') return;
      createImageBitmap(blob)
        .then((bmp) => {
          if (token !== this.uploadToken) {
            bmp.close?.();
            return;
          }
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
          if (this.anisoExt) {
            const maxA = Number(gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 4;
            gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
          }
          gl.bindTexture(gl.TEXTURE_2D, null);
          this.glTextures[idx] = tex;
          bmp.close?.();
        })
        .catch(() => {});
    });
  }

  hasMesh(): boolean {
    return this.vertexCount > 0;
  }

  clearMesh(): void {
    const gl = this.gl;
    this.uploadToken += 1;
    this.meshBuffers.forEach((b) => gl.deleteBuffer(b));
    this.meshBuffers = [];
    this.glTextures.forEach((tx) => {
      if (tx) gl.deleteTexture(tx);
    });
    this.glTextures = [];
    this.materials = [];
    this.drawCalls = [];
    this.vertexCount = 0;
    this.meshLabel = '';
    this.isCustomGlb = false;
  }

  loadProceduralModular(): string {
    const geo = buildModularSleeveGeometry();
    this.uploadGeometry(geo, false);
    return this.meshLabel;
  }

  loadVintageVan(): string {
    const geo = buildVintageVanGeometry();
    this.uploadGeometry(geo, false);
    return this.meshLabel;
  }

  loadGlbArrayBuffer(buf: ArrayBuffer, name = 'stage.glb'): string {
    const geo = parseGlbBinary(buf);
    geo.label = `${name} (${Math.round(geo.vertexCount / 3)} tris)`;
    this.uploadGeometry(geo, true);
    return geo.label;
  }

  render({ yaw, pitch, zoom, shader, explode, poseDeg, focusPart, time }: ViewportRenderParams): void {
    const gl = this.gl;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    gl.viewport(0, 0, w, h);
    gl.clearColor(0.055, 0.050, 0.110, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    const dist = 2.35 / Math.max(0.45, Math.min(2.8, zoom || 1.0));
    const yr = (yaw * Math.PI) / 180;
    const pr = Math.max(-1.25, Math.min(1.25, (pitch * Math.PI) / 180));
    const target: Vec3 = [0.0, 0.0, 0.0];
    const eye: Vec3 = [
      target[0] + dist * Math.cos(pr) * Math.sin(yr),
      target[1] + dist * Math.sin(pr),
      target[2] + dist * Math.cos(pr) * Math.cos(yr),
    ];

    const proj = mat4Perspective(0.68, w / Math.max(1, h), 0.05, 30.0);
    const view = mat4LookAt(eye, target, [0, 1, 0]);

    // Ground optical grid & concentric starlight orbit rings
    gl.useProgram(this.gridProg);
    gl.uniformMatrix4fv(this.gu.proj, false, proj);
    gl.uniformMatrix4fv(this.gu.view, false, view);
    gl.uniform4f(this.gu.color, 0.678, 0.620, 1.0, 0.24);
    gl.bindVertexArray(this.gridVao);
    gl.drawArrays(gl.LINES, 0, this.gridCount);

    if (this.vertexCount <= 0) {
      gl.bindVertexArray(null);
      return;
    }

    // Main mesh (per-primitive material & embedded PBR texture binding)
    const modeMap: Record<ViewportShader, number> = { clay: 0, wire: 1, seam: 2, heat: 3, toon: 4, pbr: 5 };
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.u.proj, false, proj);
    gl.uniformMatrix4fv(this.u.view, false, view);
    gl.uniform1f(this.u.explode, Math.max(0, Math.min(1, explode || 0)));
    gl.uniform1f(this.u.poseAngle, ((poseDeg || 0) * Math.PI) / 180);
    gl.uniform1f(this.u.time, time || 0);
    gl.uniform1i(this.u.shaderMode, modeMap[shader] ?? 5);
    gl.uniform3f(this.u.camPos, eye[0], eye[1], eye[2]);
    gl.uniform1f(this.u.focusPart, typeof focusPart === 'number' ? focusPart : -1.0);
    gl.uniform1i(this.u.baseColorTex, 0);

    gl.bindVertexArray(this.meshVao);
    gl.activeTexture(gl.TEXTURE0);
    for (const dc of this.drawCalls) {
      const mat = dc.materialIndex >= 0 ? this.materials[dc.materialIndex] : null;
      const tex = mat && mat.imageIndex >= 0 ? this.glTextures[mat.imageIndex] : null;
      const bcf = mat?.baseColorFactor || [0.88, 0.87, 0.85, 1.0];
      gl.bindTexture(gl.TEXTURE_2D, tex || this.whiteTex);
      gl.uniform1i(this.u.hasBaseTex, tex ? 1 : 0);
      gl.uniform4f(this.u.baseColorFactor, bcf[0], bcf[1], bcf[2], bcf[3]);
      gl.uniform1f(this.u.metallic, mat ? mat.metallicFactor : 0.0);
      gl.uniform1f(this.u.roughness, mat ? mat.roughnessFactor : 0.45);
      gl.drawArrays(gl.TRIANGLES, dc.firstVertex, dc.vertexCount);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    this.uploadToken += 1;
    this.meshBuffers.forEach((b) => gl.deleteBuffer(b));
    this.meshBuffers = [];
    this.glTextures.forEach((tx) => {
      if (tx) gl.deleteTexture(tx);
    });
    this.glTextures = [];
    if (this.whiteTex) gl.deleteTexture(this.whiteTex);
    if (this.gridBuffer) gl.deleteBuffer(this.gridBuffer);
    if (this.meshVao) gl.deleteVertexArray(this.meshVao);
    if (this.gridVao) gl.deleteVertexArray(this.gridVao);
    gl.deleteProgram(this.prog);
    gl.deleteProgram(this.gridProg);
  }
}

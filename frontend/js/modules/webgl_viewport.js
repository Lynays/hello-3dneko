/* Hello 3DNeko Studio v0.3 — Native Zero-CDN WebGL2 Mesh, Seam & Dynamic Heatmap Renderer */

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

  // Pivot arm/sleeve/cuff around right shoulder joint (0.28, 0.34, 0.0)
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

    // Hemisphere studio ambient (cool top sky, subtle slate bounce)
    float hemi = N.y * 0.5 + 0.5;
    vec3 envAmb = mix(vec3(0.14, 0.15, 0.20), vec3(0.36, 0.39, 0.46), hemi);

    // Specular Blinn-Phong calibrated by roughness & metallic F0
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

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`WebGL2 shader compile failed: ${log}`);
  }
  return sh;
}

function createProgram(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`WebGL2 program link failed: ${log}`);
  }
  return p;
}

function mat4Perspective(fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye, target, up) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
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
 * Pure binary GLB 2.0 parser (Zero-CDN) for real user/Blender assets.
 */

/**
 * Lightweight zero-dependency GLB 2.0 parser -> flattened triangle mesh arrays for WebGL2.
 */
// glTF stores column-major matrices, with local transforms composed as T * R * S.
function nodeMatrix(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation || [0, 0, 0, 1];
  const [a, b, c] = node.scale || [1, 1, 1];
  return [
    a*(1-2*y*y-2*z*z), a*2*(x*y+z*w), a*2*(x*z-y*w), 0,
    b*2*(x*y-z*w), b*(1-2*x*x-2*z*z), b*2*(y*z+x*w), 0,
    c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*x*x-2*y*y), 0,
    ...(node.translation || [0, 0, 0]), 1,
  ];
}

function forEachMeshInstance(doc, draw) {
  const nodes = doc.nodes || [];
  if (!nodes.length && !doc.scenes?.length) {
    doc.meshes.forEach((mesh, i) => draw(mesh, i, nodeMatrix({})));
    return;
  }
  const children = new Set(nodes.flatMap(n => n.children || []));
  const roots = doc.scenes?.length ? doc.scenes[doc.scene ?? 0]?.nodes || []
    : nodes.map((_, i) => i).filter(i => !children.has(i));
  const visited = new Set();
  function visit(i, parent) {
    if (!nodes[i] || visited.has(i)) throw new Error('Invalid GLB node hierarchy');
    visited.add(i);
    const node = nodes[i];
    const local = nodeMatrix(node);
    const world = local.map((_, j) => {
      const row = j % 4, col = j - row;
      return parent[row]*local[col] + parent[row+4]*local[col+1]
        + parent[row+8]*local[col+2] + parent[row+12]*local[col+3];
    });
    if (node.mesh != null) draw(doc.meshes[node.mesh], node.mesh, world);
    for (const child of node.children || []) visit(child, world);
  }
  for (const root of roots) visit(root, nodeMatrix({}));
}

function transformVectors(values, m, normal = false) {
  const out = new Float32Array(values.length);
  // Inverse transpose for normals, including nonuniform scale and reflected nodes.
  if (normal) {
    const [a,b,c,,d,e,f,,g,h,i] = m;
    const det = a*(e*i-f*h) + b*(f*g-d*i) + c*(d*h-e*g);
    if (!det) return null;
    m = [e*i-f*h, f*g-d*i, d*h-e*g, 0, c*h-b*i, a*i-c*g, b*g-a*h, 0,
      b*f-c*e, c*d-a*f, a*e-b*d, 0, 0, 0, 0].map(v => v / det);
  }
  for (let j = 0; j < values.length; j += 3) {
    const x = values[j], y = values[j+1], z = values[j+2];
    for (let k = 0; k < 3; k++) {
      out[j+k] = m[k]*x + m[k+4]*y + m[k+8]*z + m[k+12];
      if (!Number.isFinite(out[j+k])) throw new Error('Non-finite GLB vertex');
    }
  }
  return out;
}

export function parseGlbBinary(arrayBuffer) {
  const dv = new DataView(arrayBuffer);
  if (arrayBuffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67 ||
      dv.getUint32(4, true) !== 2 || dv.getUint32(8, true) !== arrayBuffer.byteLength) {
    throw new Error('Not a valid GLB 2.0 binary');
  }
  let offset = 12;
  let gltf = null;
  let binStart = 0, binLength = 0;
  while (offset + 8 <= arrayBuffer.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (offset + chunkLen > arrayBuffer.byteLength) throw new Error('Truncated GLB chunk');
    if (chunkType === 0x4e4f534a) {
      const jsonBytes = new Uint8Array(arrayBuffer, offset, chunkLen);
      gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
    } else if (chunkType === 0x004e4942) {
      binStart = offset;
      binLength = chunkLen;
    }
    offset += chunkLen;
  }
  if (!gltf || !binStart || !Array.isArray(gltf.meshes)) {
    throw new Error('GLB missing meshes or binary chunk');
  }

  const readView = (idx) => {
    const view = gltf.bufferViews?.[idx];
    const offset = view?.byteOffset ?? 0;
    if (!view || (view.buffer ?? 0) !== 0 || !Number.isInteger(offset) || offset < 0 ||
        !Number.isInteger(view.byteLength) || view.byteLength < 0 || offset + view.byteLength > binLength) {
      throw new Error('Invalid or external GLB buffer view');
    }
    return view;
  };
  const readAccessor = (idx, type) => {
    const acc = gltf.accessors?.[idx];
    if (!acc || acc.type !== type || acc.sparse) throw new Error('Unsupported GLB accessor');
    const bv = readView(acc.bufferView);
    const ArrayType = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array,
      5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[acc.componentType];
    if (!ArrayType) throw new Error('Unsupported GLB component type');
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
    const width = ArrayType.BYTES_PER_ELEMENT;
    const stride = bv.byteStride ?? (width * comps);
    const start = acc.byteOffset ?? 0;
    if (!Number.isInteger(acc.count) || acc.count <= 0 || !Number.isInteger(start) || start < 0 ||
        !Number.isInteger(stride) || stride < width * comps || stride % width ||
        start + (acc.count - 1) * stride + width * comps > bv.byteLength) {
      throw new Error('GLB accessor outside its buffer view');
    }
    const step = stride / width;
    const data = new ArrayType(arrayBuffer, binStart + (bv.byteOffset || 0) + start,
      (acc.count - 1) * step + comps);
    if (step === comps && !acc.normalized) return data;
    const result = new Float32Array(acc.count * comps);
    const max = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[acc.componentType];
    if (acc.normalized && !max) throw new Error('Invalid GLB normalization');
    for (let i = 0; i < acc.count; i++) {
      for (let k = 0; k < comps; k++) {
        const v = data[i * step + k];
        result[i * comps + k] = acc.normalized ? Math.max(-1, v / max) : v;
      }
    }
    return result;
  };

  const pos = [];
  const norm = [];
  const meta = [];
  const exp = [];
  const quv = [];
  const tuv = [];
  const drawCalls = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  // Parse embedded GLB materials & image blobs for Full Textured PBR rendering
  const imageBlobs = (gltf.images || []).map((img) => {
    if (img.bufferView === undefined) return null;
    const bv = readView(img.bufferView);
    const start = binStart + (bv.byteOffset || 0);
    const bytes = new Uint8Array(arrayBuffer, start, bv.byteLength);
    return new Blob([bytes.slice()], { type: img.mimeType || 'image/png' });
  });

  const materials = (gltf.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    let imageIndex = -1;
    if (pbr.baseColorTexture && pbr.baseColorTexture.index !== undefined) {
      const tex = (gltf.textures || [])[pbr.baseColorTexture.index];
      if (tex && tex.source !== undefined) imageIndex = tex.source;
    }
    return {
      baseColorFactor: Array.isArray(pbr.baseColorFactor) && pbr.baseColorFactor.length >= 4
        ? pbr.baseColorFactor.slice(0, 4)
        : [1, 1, 1, 1],
      metallicFactor: typeof pbr.metallicFactor === 'number' ? pbr.metallicFactor : 0.0,
      roughnessFactor: typeof pbr.roughnessFactor === 'number' ? pbr.roughnessFactor : 0.48,
      imageIndex,
    };
  });

  forEachMeshInstance(gltf, (mesh, meshIdx, world) => {
    (mesh.primitives || []).forEach((prim) => {
      if (prim.attributes?.POSITION === undefined || (prim.mode ?? 4) !== 4) return;
      const pArr = transformVectors(readAccessor(prim.attributes.POSITION, 'VEC3'), world);
      const nArr = prim.attributes.NORMAL != null
        ? transformVectors(readAccessor(prim.attributes.NORMAL, 'VEC3'), world, true) : null;
      const uvArr = prim.attributes.TEXCOORD_0 != null ? readAccessor(prim.attributes.TEXCOORD_0, 'VEC2') : null;
      const idxArr = prim.indices != null ? readAccessor(prim.indices, 'SCALAR') : null;
      if ((nArr && nArr.length !== pArr.length) || (uvArr && uvArr.length / 2 !== pArr.length / 3) ||
          (idxArr && !(idxArr instanceof Uint8Array || idxArr instanceof Uint16Array || idxArr instanceof Uint32Array)) ||
          (idxArr ? idxArr.length % 3 : pArr.length % 9)) throw new Error('Invalid GLB triangle data');
      const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(pArr.length / 9);
      const partId = meshIdx % 4;
      const firstVertex = pos.length / 3;
      for (let t = 0; t < triCount; t++) {
        const i0 = idxArr ? idxArr[t * 3] : t * 3;
        const i1 = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
        const i2 = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
        if (Math.max(i0, i1, i2) >= pArr.length / 3) throw new Error('GLB index out of range');
        const p0 = [pArr[i0 * 3], pArr[i0 * 3 + 1], pArr[i0 * 3 + 2]];
        const p1 = [pArr[i1 * 3], pArr[i1 * 3 + 1], pArr[i1 * 3 + 2]];
        const p2 = [pArr[i2 * 3], pArr[i2 * 3 + 1], pArr[i2 * 3 + 2]];
        for (const p of [p0, p1, p2]) {
          if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
          if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
        }
        const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
        const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
        let fnx = uy * vz - uz * vy, fny = uz * vx - ux * vz, fnz = ux * vy - uy * vx;
        const nl = Math.hypot(fnx, fny, fnz) || 1;
        fnx /= nl; fny /= nl; fnz /= nl;

        const corners = [[i0, p0, [0, 0]], [i1, p1, [1, 0]], [i2, p2, [0.5, 1]]];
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

  // Normalize mesh to fit nicely inside [-0.75, 0.75]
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
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!this.gl) throw new Error('WebGL2 not available');
    const gl = this.gl;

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
    this.meshBuffers = [];
    this.glTextures = [];
    this.materials = [];
    this.drawCalls = [];
    this.uploadToken = 0;
    this.vertexCount = 0;
    this.meshLabel = '';
    this.isCustomGlb = false;

    // 1x1 white fallback texture for untextured materials
    this.whiteTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.whiteTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');

    this._buildGrid();
    // Clean blank release stage: zero procedural dummy meshes by default
  }

  _buildGrid() {
    const gl = this.gl;
    const pts = [];
    const y = -0.56;
    for (let i = -5; i <= 5; i++) {
      const v = i * 0.24;
      pts.push(v, y, -1.2, v, y, 1.2);
      pts.push(-1.2, y, v, 1.2, y, v);
    }
    // Dual concentric PR #32 optical orbit rings centered at origin
    for (const rad of [0.82, 1.18]) {
      const segs = 64;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        pts.push(Math.cos(a0) * rad, y + 0.002, Math.sin(a0) * rad);
        pts.push(Math.cos(a1) * rad, y + 0.002, Math.sin(a1) * rad);
      }
    }
    this.gridCount = pts.length / 3;
    this.gridVao = gl.createVertexArray();
    gl.bindVertexArray(this.gridVao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  uploadGeometry(geo, isCustom = false) {
    const gl = this.gl;
    const token = ++this.uploadToken;
    this.meshBuffers.forEach((b) => gl.deleteBuffer(b));
    this.meshBuffers = [];
    this.glTextures.forEach((tx) => { if (tx) gl.deleteTexture(tx); });
    this.glTextures = [];

    gl.bindVertexArray(this.meshVao);

    const bindAttr = (loc, data, size) => {
      const b = gl.createBuffer();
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
    this.drawCalls = Array.isArray(geo.drawCalls) && geo.drawCalls.length
      ? geo.drawCalls
      : [{ firstVertex: 0, vertexCount: geo.vertexCount, materialIndex: -1 }];

    // Asynchronously decode embedded PNG/JPEG textures into sRGB mipmapped WebGL2 textures
    const blobs = Array.isArray(geo.imageBlobs) ? geo.imageBlobs : [];
    this.glTextures = new Array(blobs.length).fill(null);
    blobs.forEach((blob, idx) => {
      if (!blob || typeof createImageBitmap !== 'function') return;
      createImageBitmap(blob).then((bmp) => {
        if (token !== this.uploadToken) { bmp.close?.(); return; }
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
          const maxA = gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
          gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
        }
        gl.bindTexture(gl.TEXTURE_2D, null);
        this.glTextures[idx] = tex;
        bmp.close?.();
      }).catch(() => {});
    });
  }

  hasMesh() {
    return this.vertexCount > 0;
  }

  clearMesh() {
    const gl = this.gl;
    this.uploadToken += 1;
    this.meshBuffers.forEach((b) => gl.deleteBuffer(b));
    this.meshBuffers = [];
    this.glTextures.forEach((tx) => { if (tx) gl.deleteTexture(tx); });
    this.glTextures = [];
    this.materials = [];
    this.drawCalls = [];
    this.vertexCount = 0;
    this.meshLabel = '';
    this.isCustomGlb = false;
  }

  loadGlbArrayBuffer(buf, name = 'stage.glb') {
    const geo = parseGlbBinary(buf);
    geo.label = `${name} (${Math.round(geo.vertexCount / 3)} tris)`;
    this.uploadGeometry(geo, true);
    return geo.label;
  }

  render({ yaw, pitch, zoom, shader, explode, poseDeg, focusPart, time }) {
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
    const target = [0.0, 0.0, 0.0];
    const eye = [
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

    // Main loaded mesh (per-primitive material & embedded PBR texture binding)
    const modeMap = { clay: 0, wire: 1, seam: 2, heat: 3, toon: 4, pbr: 5 };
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
      const tex = (mat && mat.imageIndex >= 0) ? this.glTextures[mat.imageIndex] : null;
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
}

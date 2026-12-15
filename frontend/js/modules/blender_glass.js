/* Hello 3DNeko Studio — Rotating Beveled Glass Blender Mark (WebGL2 SDF Raymarcher) */

const vertex = `#version 300 es
out vec2 screen;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  screen = p * vec2(1., -1.);
  gl_Position = vec4(p,0.,1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform highp sampler2D outline;
uniform float seconds;
in vec2 screen;
out vec4 pixel;

mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

// All distances are in the 128-unit coordinate system of the Blender icon.
// Round the intersection of the silhouette and the depth slab.
float bevel(float radius, float z, float r) {
  vec2 d = vec2(radius,z) + r;
  return min(max(d.x,d.y),0.) + length(max(d,0.)) - r;
}

vec2 shape(vec3 p) {
  float edge = texture(outline, clamp(p.xy,-76.,76.) / 160. + .5).r;
  float frame = bevel(edge,abs(p.z)-9.4+edge*.062,5.2);
  vec3 eye = p - vec3(20.,7.,0.);
  float radial = length(eye.xy * vec2(1.,1.095));
  float rim = bevel(abs(radial-22.35)-4.7,abs(p.z)-8.4,3.3);
  float lens = (length(vec2(radial,eye.z*1.32))-17.25)*.75;
  if (frame < min(rim,lens)) return vec2(frame,0.);
  return rim < lens ? vec2(rim,1.) : vec2(lens,2.);
}

vec3 normalAt(vec3 p) {
  vec2 e=vec2(1.05,0.);
  return normalize(vec3(
    shape(p+e.xyy).x-shape(p-e.xyy).x,
    shape(p+e.yxy).x-shape(p-e.yxy).x,
    shape(p+e.yyx).x-shape(p-e.yyx).x));
}

// Reflections of a tall softbox, a ceiling strip and a cooler rim light.
float strip(float d, float width) {
  return 1.-smoothstep(width*.14,width,abs(d));
}
vec3 studio(vec3 ray) {
  float a = strip(ray.x+.46*ray.y+.48, .26)*smoothstep(-.25,.65,ray.z);
  float b = strip(ray.y-.12*ray.x+ .65, .18);
  float c = strip(ray.x-.27*ray.y-.69, .15);
  return vec3(.10,.07,.21) + vec3(.42,.37,.79)*max(0.,-ray.y)
       + vec3(1.,.93,.89)*(a*1.58+b*1.22)
       + vec3(.76,.78,1.)*(c*1.9+strip(ray.y-.63,.19)*.7);
}

void main() {
  // One turn in 20 seconds, lingering on the front of the mark.
  float phase=seconds*.314159-1.26;
  float yaw=phase-.47*sin(phase)-.09*sin(2.*phase);
  float pitch=.23+.115*cos(2.*phase+.7);
  mat3 view=mat3(1.);
  view[0].xz=turn(yaw)*view[0].xz;
  view[2].xz=turn(yaw)*view[2].xz;
  for (int i=0;i<3;i++) view[i].yz=turn(pitch)*view[i].yz;

  vec3 ray=normalize(vec3(screen*.145,-1.));
  vec3 dir=view*ray;
  vec3 p=view*(vec3(screen*71.,0.)-ray*78.);
  vec2 hit=vec2(0.);
  for (int i=0;i<58;i++) {
    hit=shape(p);
    if (hit.x<.045) break;
    p+=dir*hit.x;
    if (dot(p,dir)>80.) break;
  }
  if (hit.x>.045) { pixel=vec4(0.); return; }

  vec3 n=normalAt(p);
  vec3 worldN=n*view;
  float facing=clamp(-dot(dir,n),0.,1.);
  float fresnel=.065+.935*pow(1.-facing,3.);
  vec3 reflection=studio(reflect(ray,worldN));
  vec3 tint = hit.y<.5 ? vec3(1.,.438,.062) :
              hit.y<1.5 ? vec3(.84,.89,1.) : vec3(.035,.54,.99);
  // Follow the refracted ray through the thickness to the inner surface.
  vec3 inside=refract(dir,n,1./1.48);
  vec3 q=p+inside*.28;
  for (int i=0;i<24;i++) {
    float d=-shape(q).x;
    if (d<.035) break;
    q+=d*inside;
  }
  vec3 back=normalAt(q);
  vec3 bounce=reflect(inside,back)*view;
  float internal=1.-smoothstep(.68,.79,dot(inside,back));
  float path=length(p-q);
  vec3 through=studio(bounce)*.52;
  float light=.96-.15*worldN.y+.125*worldN.x - p.y*.002;
  vec3 body=tint*(light+.25*through+.17*internal);
  body+=mix(tint,vec3(1.,.88,.66),.49)*through*.52*internal;
  body*=1.-.34*smoothstep(14.,46.,path);
  if (hit.y>1.5) {
    // A single window reflection across the domed blue lens.
    vec3 r=reflect(ray,worldN);
    float window=strip(r.y+.24*r.x+.68,.28)*smoothstep(.1,.62,r.z);
    float glint=pow(max(dot(r,normalize(vec3(-.58,-.57,.63))),0.),85.);
    reflection = vec3(.27,.64,1.)*max(r.y,0.) + vec3(.85,.95,1.)*(window*1.28+glint*3.);
    body=tint*(.74+.4*worldN.y)+vec3(.01,.28,.52)*pow(1.-facing,1.6);
  }
  vec3 rgb=mix(body,reflection,.64*fresnel)+reflection*.20;
  rgb+=vec3(.16,.13,.32)*smoothstep(.3,.82,worldN.y);
  rgb+=vec3(.01,.045,.12)*internal;
  rgb+=vec3(1.,.90,.82)*pow(1.-facing,5.)*.48;
  float alpha=clamp(.445+fresnel*.62+path*.007+.25*reflection.r+.095*hit.y,.56,1.);
  rgb=min(rgb,vec3(.82))+.18*(1.-exp(-max(rgb-.82,vec3(0.))*5.6));
  pixel=vec4(rgb*alpha,alpha);
}`;

// Sample the orange silhouette once, including the opening for the lens.
// The two chamfer passes give the shader a distance to the nearest edge.
function distanceField(image) {
  const raster = document.createElement('canvas');
  const scale = 4;
  const w = 160 * scale;
  raster.width = raster.height = w;
  const ctx = raster.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(image, 16 * scale, 16 * scale, 128 * scale, 128 * scale);
  const rgba = ctx.getImageData(0, 0, w, w).data;
  let field = new Float32Array(w * w);
  const mask = new Uint8Array(w * w);
  for (let i = 0; i < mask.length; i++) {
    mask[i] = +(rgba[4 * i + 3] > 127 && rgba[4 * i] > rgba[4 * i + 2] + 80);
  }
  field.fill(w);
  for (let i = w; i < field.length - w; i++) {
    if (
      mask[i] !== mask[i - 1]
      || mask[i] !== mask[i + 1]
      || mask[i] !== mask[i - w]
      || mask[i] !== mask[i + w]
    ) {
      field[i] = 0.5;
    }
  }
  for (const step of [1, -1]) {
    const row = step * w;
    for (let j = w + 1; j < field.length - w - 1; j++) {
      const i = step === 1 ? j : field.length - 1 - j;
      field[i] = Math.min(
        field[i],
        field[i - step] + 1,
        field[i - row] + 1,
        field[i - row - 1] + Math.SQRT2,
        field[i - row + 1] + Math.SQRT2,
      );
    }
  }
  for (let i = 0; i < field.length; i++) field[i] *= (mask[i] ? -1 : 1) / scale;
  // Smooth pixel steps before taking normals, especially on the curved rim.
  let tmp = new Float32Array(field.length);
  for (const stride of [1, w, 1, w]) {
    for (let i = stride * 4; i < field.length - stride * 4; i++) {
      let sum = 0;
      for (let k = -4; k <= 4; k++) sum += field[i + stride * k];
      tmp[i] = sum / 9;
    }
    [field, tmp] = [tmp, field];
  }
  return { field, w };
}

export function createGlass(gl, image) {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Blender glass shader', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  const sdf = distanceField(image);
  if (!sdf) {
    gl.deleteProgram(program);
    return null;
  }
  const { field, w } = sdf;
  const texture = gl.createTexture();
  if (!texture) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, w, 0, gl.RED, gl.FLOAT, field);
  gl.useProgram(program);
  const seconds = gl.getUniformLocation(program, 'seconds');
  return {
    draw(time) {
      gl.uniform1f(seconds, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.useProgram(null);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

export function createBlenderMarkController(canvas, fallbackImg) {
  let active = false;
  let renderer = null;
  let frame = 0;
  let previous = 0;
  let elapsed = 0;
  let image = null;
  let session = 0;

  function setLive(live) {
    if (canvas) canvas.hidden = !live;
    if (fallbackImg) fallbackImg.hidden = live;
  }

  function stop() {
    session++;
    if (image) {
      image.onload = null;
      image = null;
    }
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
    previous = 0;
    elapsed = 0;
    canvas?.removeEventListener('webglcontextlost', handleContextLost);
    setLive(false);
  }

  function handleContextLost() {
    active = false;
    stop();
  }

  function draw(now) {
    if (!renderer) return;
    // Resume without jumping to a new angle after a background tab wakes.
    if (previous) elapsed += Math.min(now - previous, 80) / 1000;
    previous = now;
    renderer.draw(elapsed);
    frame = requestAnimationFrame(draw);
  }

  function setAnimate(shouldAnimate) {
    const want = Boolean(shouldAnimate);
    if (want === active) return;
    active = want;
    stop();
    if (!want || !canvas || !window.WebGL2RenderingContext) return;

    const token = ++session;
    const img = new Image();
    image = img;
    canvas.addEventListener('webglcontextlost', handleContextLost);
    img.onload = () => {
      if (token !== session || !active) return;
      const gl = canvas.getContext('webgl2', { antialias: false, depth: false });
      if (!gl) return;
      const nextRenderer = createGlass(gl, img);
      if (!nextRenderer) return;
      renderer = nextRenderer;
      draw(performance.now());
      setLive(true);
    };
    img.src = '/static/assets/onboarding/blender.svg';
  }

  return { setAnimate };
}

import fragment from './blenderGlass.frag?raw';

const vertex = `#version 300 es
out vec2 screen;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  screen = p * vec2(1., -1.);
  gl_Position = vec4(p,0.,1.);
}`;

// Sample the orange silhouette once, including the opening for the lens.
// The two chamfer passes give the shader a distance to the nearest edge.
function distanceField(image: HTMLImageElement) {
  const raster = document.createElement('canvas');
  const scale = 4;
  const w = 160 * scale;
  raster.width = raster.height = w;
  const ctx = raster.getContext('2d')!;
  ctx.drawImage(image, 16*scale, 16*scale, 128*scale, 128*scale);
  const rgba = ctx.getImageData(0, 0, w, w).data;
  let field = new Float32Array(w*w);
  const mask = new Uint8Array(w*w);
  for (let i = 0; i < mask.length; i++) {
    mask[i] = +(rgba[4*i+3] > 127 && rgba[4*i] > rgba[4*i+2] + 80);
  }
  field.fill(w);
  for (let i = w; i < field.length-w; i++) {
    if (mask[i] !== mask[i-1] || mask[i] !== mask[i+1] ||
        mask[i] !== mask[i-w] || mask[i] !== mask[i+w]) field[i] = .5;
  }
  for (const step of [1, -1]) {
    const row = step*w;
    for (let j = w+1; j < field.length-w-1; j++) {
      const i = step === 1 ? j : field.length-1-j;
      field[i] = Math.min(field[i], field[i-step]+1, field[i-row]+1,
        field[i-row-1]+Math.SQRT2, field[i-row+1]+Math.SQRT2);
    }
  }
  for (let i = 0; i < field.length; i++) field[i] *= (mask[i] ? -1 : 1) / scale;
  // Smooth pixel steps before taking normals, especially on the curved rim.
  let tmp = new Float32Array(field.length);
  for (const stride of [1, w, 1, w]) {
    for (let i = stride*4; i < field.length - stride*4; i++) {
      let sum = 0;
      for (let k = -4; k <= 4; k++) sum += field[i + stride*k];
      tmp[i] = sum / 9;
    }
    [field, tmp] = [tmp, field];
  }
  return { field, w };
}

export function createGlass(gl: WebGL2RenderingContext, image: HTMLImageElement) {
  const program = gl.createProgram();
  if (!program) return;
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) { gl.deleteProgram(program); return; }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Blender glass shader', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return;
  }
  const { field, w } = distanceField(image);
  const texture = gl.createTexture();
  if (!texture) { gl.deleteProgram(program); return; }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, w, 0, gl.RED, gl.FLOAT, field);
  gl.useProgram(program);
  const seconds = gl.getUniformLocation(program, 'seconds');
  return {
    draw(time: number) {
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

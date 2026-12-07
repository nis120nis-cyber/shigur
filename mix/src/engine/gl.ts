// WebGL2: background (frame with the person painted out) + the skinned puppet.

const BG_VS = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.999,1); }`;
const BG_FS = `#version 300 es
precision mediump float; in vec2 uv; out vec4 o;
uniform sampler2D base, mask, plate;
void main(){
  float m = smoothstep(.15,.5,texture(mask,uv).r);
  o = vec4(mix(texture(base,uv).rgb, texture(plate,uv).rgb, m), 1.);
}`;
const PUP_VS = `#version 300 es
in vec3 pos; in vec2 tc; out vec2 uv; uniform vec2 size;
void main(){ uv = tc; gl_Position = vec4(pos.x/size.x*2.-1., 1.-pos.y/size.y*2., pos.z*1.6-.8, 1); }`;
const PUP_FS = `#version 300 es
precision mediump float; in vec2 uv; out vec4 o; uniform sampler2D tex;
void main(){ vec4 c = texture(tex,uv); if (c.a < .5) discard; o = vec4(c.rgb, 1.); }`;

function shader(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
  return s;
}
function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  return p;
}

export type Src = TexImageSource;
export class Renderer {
  gl: WebGL2RenderingContext;
  private bg: WebGLProgram;
  private pup: WebGLProgram;
  private quad: WebGLBuffer;
  private posBuf: WebGLBuffer;
  private uvBuf: WebGLBuffer;
  private idxBuf: WebGLBuffer;
  private nIdx = 0;
  private tex: Record<'base' | 'mask' | 'plate' | 'cutout', WebGLTexture>;

  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: true });
    if (!gl) throw new Error('no_webgl');
    this.gl = gl;
    this.bg = program(gl, BG_VS, BG_FS);
    this.pup = program(gl, PUP_VS, PUP_FS);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.posBuf = gl.createBuffer()!;
    this.uvBuf = gl.createBuffer()!;
    this.idxBuf = gl.createBuffer()!;
    const t = () => {
      const x = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return x;
    };
    this.tex = { base: t(), mask: t(), plate: t(), cutout: t() };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  setImage(which: 'base' | 'plate' | 'cutout', src: Src) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[which]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }
  setRGB(which: 'plate', data: Uint8Array, w: number, h: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[which]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, data);
  }
  setMask(data: Uint8Array, w: number, h: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex.mask);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  }
  setMesh(uv: Float32Array, tris: Uint32Array) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.STATIC_DRAW);
    this.nIdx = tris.length;
  }

  /** Which triangles to draw this frame (same vertices). */
  setTris(tris: Uint32Array) {
    const gl = this.gl;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.DYNAMIC_DRAW);
    this.nIdx = tris.length;
  }

  draw(positions: Float32Array) {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);

    gl.useProgram(this.bg);
    const names = ['base', 'mask', 'plate'] as const;
    names.forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[n]);
      gl.uniform1i(gl.getUniformLocation(this.bg, n), i);
    });
    const p = gl.getAttribLocation(this.bg, 'p');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(p);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.useProgram(this.pup);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.cutout);
    gl.uniform1i(gl.getUniformLocation(this.pup, 'tex'), 0);
    gl.uniform2f(gl.getUniformLocation(this.pup, 'size'), W, H);
    const pos = gl.getAttribLocation(this.pup, 'pos'), tc = gl.getAttribLocation(this.pup, 'tc');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.enableVertexAttribArray(tc);
    gl.vertexAttribPointer(tc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0);
    gl.disableVertexAttribArray(pos);
    gl.disableVertexAttribArray(tc);
  }
}

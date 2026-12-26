// The acrylic prism, standing on a table with the customer's own picture in it.
//
// Prodigi has no blank photo to lay the art on, so the block is worked out
// instead: each pixel follows a ray of light into an inch of acrylic, where it
// bends, bounces off the polished sides, and meets the picture on the back.
// The sizes share one camera, so a 5 x 5 looks smaller than an 8 x 8.
//
// It is an illustration. Nobody has photographed a finished one yet, and how
// far the clear version's ink lets light through is a guess (`SHEER` below).

/** The scene's shape, width over height. */
export const SCENE_RATIO = 1.02;

const VERTEX = `#version 300 es
in vec2 at; void main(){ gl_Position = vec4(at, 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D art;
uniform vec2 view;
uniform vec2 face;      // the block's width and height, in inches
uniform bool clearBack;
out vec4 result;

const float IOR = 1.49;
const float DEEP = 0.5;     // half of the inch
const float BEVEL = 0.06;
const float SHEER = 0.42;   // how much of the light behind comes through ink
const int AA = 3;
const int LIGHTS = 12;

vec3 halfBox() { return vec3(face.x / 2., face.y / 2., DEEP); }
vec3 middle() { return vec3(0., face.y / 2., 0.); }

// The picture on the back face: colour premultiplied, and how solid it is.
vec4 ink(vec2 p, float lod) {
  vec2 uv = vec2(p.x / face.x + .5, p.y / face.y);
  // Each pixel is already the average of AA x AA rays, so the picture is read
  // that much finer (log2 of AA). Without it the lettering is softened twice.
  vec4 c = lod < 0. ? texture(art, uv, -1.6) : textureLod(art, uv, lod);
  vec3 straight = c.a > .003 ? c.rgb / c.a : vec3(0.);
  return vec4(pow(straight, vec3(2.2)), c.a);
}

bool box(vec3 ro, vec3 rd, out float tn, out float tf) {
  vec3 m = 1. / (rd + vec3(1e-6)), n = m * (ro - middle()), k = abs(m) * halfBox();
  vec3 a = -n - k, b = -n + k;
  tn = max(max(a.x, a.y), a.z); tf = min(min(b.x, b.y), b.z);
  return tn < tf && tf > 0.;
}

// How much of the lamp reaches a point on the table, and in what colour.
vec3 lamp(vec3 p) {
  vec3 sum = vec3(0.);
  float turn = fract(sin(dot(p.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
  for (int i = 0; i < LIGHTS; i++) {
    float r = sqrt((float(i) + .5) / float(LIGHTS)) * 2.6, a = float(i) * 2.39996 + turn;
    vec3 to = vec3(-9. + r * cos(a), 17., -9. + r * sin(a)) - p;
    vec3 through = vec3(1.);
    float t = (-DEEP - p.z) / to.z;
    vec3 q = p + to * t;
    float tn, tf;
    if (t > 0. && abs(q.x) < face.x / 2. && q.y > 0. && q.y < face.y) {
      if (clearBack) { vec4 c = ink(q.xy, 3.); through = mix(vec3(.9), c.rgb * .75, c.a); }
      else through = vec3(0.);
    } else if (box(p + vec3(0., .001, 0.), normalize(to), tn, tf)) through = vec3(.72);
    sum += through;
  }
  return sum / float(LIGHTS);
}

// dim is how dark the room in front of the block is, which only shows in it.
vec3 room(vec3 ro, vec3 rd, float dim) {
  vec3 wall = mix(vec3(.50, .40, .29), vec3(.30, .225, .155), smoothstep(-.02, .45, rd.y));
  vec3 col = wall;
  if (rd.y < -.0005) {
    float t = -ro.y / rd.y;
    vec3 p = ro + rd * max(t, 0.);
    float away = min(length(p.xz - vec2(-2., 1.)), 60.);
    vec3 table = vec3(.70, .565, .415) * (1.06 - .010 * away);
    vec2 d = max(abs(p.xz) - vec2(face.x / 2., DEEP), 0.);
    float near = 1. - .42 * exp(-length(d) * 2.2);
    if (away < 34.) table *= near * (vec3(.42, .40, .39) + vec3(.60, .60, .59) * lamp(p));
    col = mix(table, wall, smoothstep(9., 42., -p.z + abs(p.x) * .2));
  }
  // A soft window in front glances off the top left corner.
  float front = smoothstep(.0, .3, rd.z);
  col *= 1. - dim * front;
  col += vec3(1., .97, .92) * front * smoothstep(-.37, -.47, rd.x - rd.y * .3) * 1.5;
  col += vec3(1., .96, .9) * smoothstep(.35, .8, rd.y) * 1.1;
  return col;
}

float fresnel(float c, float from, float to) {
  float s = from / to * sqrt(max(0., 1. - c * c));
  if (s >= 1.) return 1.;
  float k = sqrt(1. - s * s);
  float a = (from * c - to * k) / (from * c + to * k), b = (from * k - to * c) / (from * k + to * c);
  return .5 * (a * a + b * b);
}

vec3 trace(vec3 ro, vec3 rd) {
  float tn, tf;
  if (!box(ro, rd, tn, tf)) return room(ro, rd, 0.);
  vec3 p = ro + rd * tn, h = halfBox(), l = p - middle();
  // Polished edges are very slightly rounded, and that is where they glint.
  vec3 n = normalize(sign(l) * max(abs(l) - (h - BEVEL), 0.));
  if (dot(n, rd) > -.02) n = normalize(n - rd * (dot(n, rd) + .02));
  float f = fresnel(-dot(n, rd), 1., IOR);
  vec3 col = f * room(p, reflect(rd, n), .85), left = vec3(1. - f);
  rd = refract(rd, n, 1. / IOR);
  for (int i = 0; i < 7; i++) {
    vec3 lp = p - middle(), far = (sign(rd) * h - lp) / (rd + vec3(1e-6));
    float t = max(min(min(far.x, far.y), far.z), 0.);
    p += rd * t;
    left *= exp(-t * vec3(.030, .010, .014));
    n = far.x <= far.y && far.x <= far.z ? vec3(sign(rd.x), 0., 0.)
      : far.y <= far.z ? vec3(0., sign(rd.y), 0.) : vec3(0., 0., sign(rd.z));
    if (n.z < -.5) {
      vec4 c = ink(p.xy, i == 0 ? -1. : 0.);
      if (!clearBack) return col + left * c.rgb;
      // No white is laid under it, so pale ink lets the room through.
      float pale = dot(c.rgb, vec3(.3, .6, .1));
      float sheer = SHEER * (.35 + .9 * pale);
      col += left * c.a * (1. - sheer) * c.rgb;
      left *= mix(vec3(1.), sheer * c.rgb * 1.5, c.a);
    }
    f = fresnel(dot(n, rd), IOR, 1.);
    if (f < 1.) col += left * (1. - f) * room(p + n * .002 + vec3(0., .003, 0.), refract(rd, -n, IOR), .45);
    left *= f;
    if (max(left.r, max(left.g, left.b)) < .01) break;
    rd = reflect(rd, n);
  }
  return col;
}

void main() {
  vec3 eye = vec3(9.6, 8.6, 27.), aim = vec3(.35, 3.72, 0.);
  vec3 w = normalize(aim - eye), u = normalize(cross(w, vec3(0., 1., 0.))), v = cross(u, w);
  vec3 sum = vec3(0.);
  for (int y = 0; y < AA; y++) for (int x = 0; x < AA; x++) {
    vec2 s = (gl_FragCoord.xy + (vec2(x, y) + .5) / float(AA) - .5) / view * 2. - 1.;
    s.x *= view.x / view.y;
    sum += min(trace(eye, normalize(w * 5.55 + u * s.x + v * s.y)), vec3(1.2));
  }
  vec3 c = sum / float(AA * AA);
  result = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.);
}`;

let stage;   // { canvas, gl, program }, or null once it has failed

function setUp() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(...gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "at");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  return { canvas, gl, program };
}

/**
 * Stands `art` (a canvas of the block's own shape) in the scene and answers a
 * canvas `width` pixels wide, or null where the browser can't, so the page can
 * show the picture on its own. The canvas is reused by the next call.
 */
export function prismScene(art, { inches, clear }, width) {
  if (stage?.gl.isContextLost()) stage = undefined;
  if (stage === undefined) stage = setUp();
  if (!stage) return null;
  const { canvas, gl, program } = stage;
  canvas.width = width;
  canvas.height = Math.round(width / SCENE_RATIO);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform2f(gl.getUniformLocation(program, "view"), canvas.width, canvas.height);
  gl.uniform2f(gl.getUniformLocation(program, "face"), ...inches);
  gl.uniform1i(gl.getUniformLocation(program, "clearBack"), clear ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return gl.getError() ? null : canvas;
}

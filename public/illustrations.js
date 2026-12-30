const vertex = `#version 300 es
  out vec2 point;
  void main() {
    point = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
    gl_Position = vec4(point, 0.0, 1.0);
  }`;

const fragment = `#version 300 es
  precision highp float;
  in vec2 point;
  uniform sampler2D atlas;
  uniform mat3 view;
  out vec4 pixel;

  void main() {
    // Intersect the orthographic view ray with the front of the unit sphere.
    float r = length(point);
    float alpha = clamp((1.0 - r) / fwidth(r) + .5, 0.0, 1.0);
    if (alpha == 0.0) discard;
    vec3 normal = vec3(point, sqrt(max(0.0, 1.0 - r*r)));
    vec3 world = view * normal;
    vec2 angles = vec2(atan(world.x, world.z), asin(clamp(world.y, -1.0, 1.0)));
    vec2 uv = vec2(.5) + angles / vec2(6.283185, -3.141593);
    // The two halves of the relief texture's luminance range encode sea and land.
    float relief = texture(atlas, uv).r;
    float land = smoothstep(.35, .65, relief);
    float light = smoothstep(-.72, .97, dot(normal, normalize(vec3(-.65, .78, .64))));
    vec3 stone = mix(vec3(.40, .62, .90), vec3(.97, 1.0, 1.025), light);
    stone += (relief - .83) * vec3(1.33, 1.06, .72);
    vec3 sea = mix(vec3(.035, .20, .67), vec3(.08, .44, .96), light);
    sea += (relief - .267) * vec3(.46, .91, 1.13);

    vec2 grid = angles * (9.0 / 3.141593);
    vec2 lines = abs(fract(grid + .5) - .5) / fwidth(grid);
    sea += .13 * (1.0 - smoothstep(.0, 1.1, min(lines.x, lines.y)));
    float gloss = pow(max(0.0, dot(normal, normalize(vec3(-.68, .47, .75)))), 17.0);
    sea += gloss * vec3(.38, .33, .17);
    vec3 color = mix(sea, stone, land);
    float rim = 1.0 - normal.z;
    color = mix(color, vec3(.54, .84, 1.0), .67 * rim * rim);
    color = mix(color, vec3(.98, 1.0, 1.0), pow(rim, 8.0));
    pixel = vec4(color, alpha);
  }`;

const planet = document.querySelector('.planet');
const beacon = planet.querySelector('.beacon');
const atlas = new Image();
const radians = Math.PI / 180;
const israel = { lon: 35 * radians, lat: 31.8 * radians };
const pointer = [0, 0];
const target = [0, 0];

function createRenderer() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, depth: false });
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < atlas.naturalWidth) return null;

  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const view = gl.getUniformLocation(program, 'view');
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, atlas);
  gl.generateMipmap(gl.TEXTURE_2D);
  if (gl.getError() !== gl.NO_ERROR) return null;

  let resize = true;
  const observer = new ResizeObserver(() => { resize = true; });
  observer.observe(planet);
  canvas.addEventListener('webglcontextlost', () => {
    observer.disconnect();
    canvas.remove();
    beacon.style.removeProperty('translate');
    render = null;
    schedule();
  });

  function drawGlobe(seconds) {
    if (resize) {
      canvas.width = canvas.height = Math.min(1200, planet.clientWidth * devicePixelRatio);
      gl.viewport(0, 0, canvas.width, canvas.height);
      resize = false;
    }
    const lon = (18 + 11 * Math.sin(seconds * .21) + 20 * pointer[0]) * radians;
    const lat = (21 + 3 * Math.sin(seconds * .31) - 14 * pointer[1]) * radians;
    const sinLon = Math.sin(lon), cosLon = Math.cos(lon);
    const sinLat = Math.sin(lat), cosLat = Math.cos(lat);
    gl.uniformMatrix3fv(view, false, [
      cosLon, 0, -sinLon,
      -sinLon * sinLat, cosLat, -cosLon * sinLat,
      sinLon * cosLat, sinLat, cosLon * cosLat,
    ]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Project the marker onto the same east and north axes, with CSS y pointing down.
    const offset = israel.lon - lon;
    const east = Math.cos(israel.lat) * Math.sin(offset);
    const north = Math.sin(israel.lat) * cosLat - Math.cos(israel.lat) * Math.cos(offset) * sinLat;
    beacon.style.translate = `${east * 50}% ${-north * 50}%`;
  }
  drawGlobe(0);
  planet.append(canvas);
  return drawGlobe;
}

const motion = document.querySelector('#motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let visible = false;
let render;
let paused = reduced.matches;
let frame, last = 0, seconds = 0;

const hero = document.querySelector('.hero');
hero.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || paused) return;
  target[0] = .5 - event.clientX / innerWidth;
  target[1] = .5 - event.clientY / innerHeight;
});
hero.addEventListener('pointerleave', () => target.fill(0));

function draw(now) {
  frame = requestAnimationFrame(draw);
  if (now - last < 32) return;
  seconds += Math.min(now - last, 60) / 1000;
  last = now;
  pointer[0] += (target[0] - pointer[0]) * .08;
  pointer[1] += (target[1] - pointer[1]) * .08;
  render(seconds);
}

function schedule() {
  cancelAnimationFrame(frame);
  if (paused || document.hidden || !visible) return;
  if (!atlas.src) {
    atlas.src = 'assets/relief.webp';
    return;
  }
  if (!atlas.complete || !atlas.naturalWidth) return;
  if (render === undefined) {
    try {
      render = createRenderer();
    } catch (error) {
      console.warn('Using the static illustration:', error);
      render = null;
    }
  }
  if (render) frame = requestAnimationFrame(draw);
}

function setPaused(value) {
  paused = value;
  if (!paused) document.body.classList.add('motion');
  document.body.classList.toggle('paused', paused);
  motion.title = paused ? 'הפעלת התנועה' : 'השהיית התנועה';
  motion.setAttribute('aria-label', motion.title);
  schedule();
}

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  schedule();
}).observe(planet);
atlas.addEventListener('load', schedule);
motion.addEventListener('click', () => setPaused(!paused));
reduced.addEventListener('change', () => setPaused(reduced.matches));
document.addEventListener('visibilitychange', schedule);
setPaused(paused);
document.querySelector('.controls').hidden = false;

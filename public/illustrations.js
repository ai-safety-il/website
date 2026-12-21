// Coordinates are fractions of the original artwork, measured from its top left.
const scenes = {
  portrait: `
    vec2 eye = vec2(765.0 / 1630.0, 499.0 / 1200.0);
    vec2 p = uv - eye;
    float ash = (1.0 - smoothstep(.09, .46, uv.x)) * (1.0 - smoothstep(.53, .74, uv.y));
    vec2 wind = vec2(.058, .014 + .009 * sin(uv.y * 32.0 + time * .6));
    vec3 color = mix(art(uv), flow(uv, wind * ash, time * .14 + uv.y), ash * .82);

    // A pulse follows the red veins out from the eye, leaving the silhouette anchored.
    float pulse = pow(.5 + .5 * cos(21.0 * length(p) - time * 2.1), 6.0);
    color.r += max(0.0, color.r - color.g) * pulse * ash * 1.5;
    color += vec3(.31, .045, .01) * exp(-180.0 * dot(p, p)) * (.55 + .45 * sin(time * 1.35));

    vec2 delta = uv - pointer;
    vec2 air = uv - delta * .5 * exp(-80.0 * dot(delta, delta));
    air.x = air.x * 1.36 + .017 * sin(6.0 * air.y + time * .6);
    float dust = sparks(air + vec2(.007, .021) * time, 18.0);
    float hot = sparks(air + vec2(.011, .038) * time, 11.0);
    color += (dust * mix(vec3(.95, .89, .78), ember, smoothstep(.53, .68, uv.y)) + hot * ember)
           * smoothstep(0.0, .13, uv.y) * (1.0 - smoothstep(.73, .88, uv.y))
           * (1.0 - smoothstep(.46, .8, uv.x));
    return color;`,

  core: `
    vec2 p = uv - .5;
    float r = length(p);
    // Differential rotation keeps the filaments moving relative to the hot core.
    float angle = time * .12 + .6 * sin(11.0 * r - time * .7);
    p = turn(angle) * p;
    p *= 1.0 + .043 * sin(13.0 * p.y + time) + .029 * cos(17.0 * p.x - time * 1.2);
    vec3 color = art(.5 + p);
    vec2 corona = turn(-time * .19) * (uv - .5);
    color += sparks(corona, 19.0) * vec3(1.0, .68, .33);
    color *= 1.0 + .16 * sin(23.0 * r - time * 1.8);
    return color * (1.0 - smoothstep(.43, .5, r));`,

  alchemy: `
    vec2 p = uv - vec2(.5, .598);
    float inside = 1.0 - smoothstep(.19, .222, length(p));
    float liquid = smoothstep(.45, .6, uv.y) * inside;
    vec2 current = vec2(.012 * sin(time * 1.4 + p.y * 42.0),
                        .023 * sin(time * 1.7 + p.x * 14.0) + .007 * sin(p.x * 35.0 - time));
    vec3 color = art(uv + current * liquid);

    // Taper the sampling offsets near the lip so the plume can't pull glass into nearby pixels.
    float drift = smoothstep(.028, .08, abs(uv.y - .265));
    float width = .044 + .19 * (1.0 - smoothstep(.02, .25, uv.y)) + .11 * smoothstep(.4, .57, uv.y);
    float vapor = (1.0 - smoothstep(width * .64, width, abs(p.x))) * (1.0 - smoothstep(.45, .61, uv.y));
    float curl = sin(uv.y * 23.0 + time * 1.8) * (.011 + .05 * (1.0 - smoothstep(.0, .28, uv.y)));
    vec3 plume = flow(uv + vec2(curl * drift, 0), vec2(.006, .063) * drift, time * .55);
    color = mix(color, plume, vapor);
    float bubbles = sparks(uv + vec2(.008 * sin(uv.y * 31.0 + time), time * .089), 18.0);
    color += (inside + vapor * drift) * bubbles * vec3(1.0, .8, .48);
    return color;`,
};

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(2.0 * p - 1.0, 0, 1);
}`;

function fragment(scene) {
  return `#version 300 es
    precision highp float;
    in vec2 uv;
    uniform sampler2D image;
    uniform float time;
    uniform vec2 pointer;
    out vec4 pixel;
    const vec3 ember = vec3(1.0, .27, .08);
    vec3 art(vec2 p) { return texture(image, p).rgb; }
    mat2 turn(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }

    // Stagger two copies so each resets while fully faded out.
    vec3 flow(vec2 p, vec2 direction, float phase) {
      float a = fract(phase) - .5;
      float b = fract(phase + .5) - .5;
      return mix(art(p + a * direction), art(p + b * direction), abs(2.0 * a));
    }

    float sparks(vec2 p, float density) {
      vec2 cell = p * density;
      vec3 seed = fract(floor(cell).xyx * vec3(.1031, .11369, .13787));
      seed += dot(seed, seed.yzx + 19.19);
      vec3 random = fract((seed.xxy + seed.yzz) * seed.zyx);
      vec2 offset = fract(cell) - (.12 + random.xy * .76);
      float radius = .012 + random.z * .025;
      float flicker = .52 + .4 * sin(time * 1.9 + 19.0 * random.y);
      return (1.0 - smoothstep(.0, radius, length(offset))) * flicker;
    }

    vec3 animate() { ${scene} }
    void main() { pixel = vec4(animate(), 1.0); }`;
}

const pointer = [-1, -1];
const portrait = document.querySelector('[data-scene="portrait"]');
document.querySelector('.hero').addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || paused) return;
  const rect = portrait.getBoundingClientRect();
  pointer[0] = (event.clientX - rect.left) / rect.width;
  pointer[1] = (event.clientY - rect.top) / rect.height;
});

function createRenderer(figure) {
  const image = figure.querySelector('img');
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) return null;

  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment(scenes[figure.dataset.scene]));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  gl.useProgram(program);
  const time = gl.getUniformLocation(program, 'time');
  const mouse = gl.getUniformLocation(program, 'pointer');
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  function upload() {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }
  upload();
  image.addEventListener('load', upload);
  let resize = true;
  new ResizeObserver(() => { resize = true; }).observe(figure);
  canvas.addEventListener('webglcontextlost', () => {
    canvas.remove();
    renderers.set(figure, null);
    schedule();
  });
  figure.append(canvas);
  return seconds => {
    if (resize) {
      const scale = Math.min(devicePixelRatio, 1.5, image.naturalWidth / figure.clientWidth);
      canvas.width = figure.clientWidth * scale;
      canvas.height = figure.clientHeight * scale;
      gl.viewport(0, 0, canvas.width, canvas.height);
      resize = false;
    }
    gl.uniform1f(time, seconds);
    if (mouse) gl.uniform2fv(mouse, pointer);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

const motion = document.querySelector('#motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const visible = new Set();
const renderers = new Map();
let paused = reduced.matches;
let frame, last = 0, seconds = 0;

function draw(now) {
  frame = requestAnimationFrame(draw);
  if (now - last < 32) return;
  seconds += Math.min(now - last, 60) / 1000;
  last = now;
  for (const figure of visible) renderers.get(figure)?.(seconds);
}

function schedule() {
  cancelAnimationFrame(frame);
  if (paused || document.hidden) return;
  let ready = false;
  for (const figure of visible) {
    if (!renderers.has(figure) && figure.querySelector('img').naturalWidth) {
      try {
        renderers.set(figure, createRenderer(figure));
      } catch (error) {
        console.warn('Using the static illustration:', error);
        renderers.set(figure, null);
      }
    }
    if (renderers.get(figure)) ready = true;
  }
  if (ready) frame = requestAnimationFrame(draw);
}

function setPaused(value) {
  paused = value;
  document.body.classList.toggle('paused', paused);
  motion.title = paused ? 'הפעלת התנועה' : 'השהיית התנועה';
  motion.setAttribute('aria-label', motion.title);
  motion.querySelector('svg').innerHTML = paused
    ? '<use href="#play"/>' : '<path d="M8 5v14m8-14v14" stroke-width="3"/>';
  schedule();
}

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) visible.add(entry.target);
    else visible.delete(entry.target);
  }
  schedule();
});
for (const figure of document.querySelectorAll('[data-scene]')) {
  observer.observe(figure);
  figure.querySelector('img').addEventListener('load', schedule);
}
motion.addEventListener('click', () => setPaused(!paused));
reduced.addEventListener('change', () => setPaused(reduced.matches));
document.addEventListener('visibilitychange', schedule);
setPaused(paused);

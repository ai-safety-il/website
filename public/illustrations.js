const vertex = `#version 300 es
  out vec2 uv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    uv = vec2(p.x, 1.0 - p.y);
    gl_Position = vec4(2.0 * p - 1.0, 0, 1);
  }`;

const scenes = {
  earth: `
    // Reproject the visible hemisphere, tapering rotation at the glass rim.
    vec2 p = (uv - .5) * 2.22;
    float z = sqrt(max(0.0, 1.0 - dot(p, p)));
    vec2 angle = vec2(.12 * sin(time * .25), .028 * sin(time * .34)) + pointer * .12;
    vec2 q = p + z * angle * smoothstep(.32, .8, z);
    vec4 color = texture(image, .5 + q / 2.22);
    float distanceToLight = length(q - vec2(.205, -.116));
    float pulse = fract(time * .34);
    color.rgb += .36 * (1.0 - pulse) * (1.0 - smoothstep(.0, .014, abs(distanceToLight - pulse * .27)));
    float reflection = sin(time * .53 + p.x * 3.0 - p.y * 2.0);
    color.rgb += vec3(.11, .09, .05) * pow(max(0.0, reflection), 12.0);
    return color;`,
  flag: `
    float phase = uv.x * 9.0 - time * 1.15;
    vec2 ripple = vec2(.008 * sin(phase * .7 + 3.0 * uv.y), .018 * sin(phase + uv.y));
    vec4 color = texture(image, uv + ripple);
    color.rgb *= 1.0 + .045 * cos(phase + 2.0 * uv.y);
    return color;`,
};

function createRenderer(figure) {
  const image = figure.querySelector('img');
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, depth: false });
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
  attach(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    in vec2 uv;
    uniform sampler2D image;
    uniform float time;
    uniform vec2 pointer;
    out vec4 pixel;
    vec4 animate() { ${scenes[figure.dataset.scene]} }
    void main() { pixel = animate(); }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const time = gl.getUniformLocation(program, 'time');
  const mouse = gl.getUniformLocation(program, 'pointer');
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);

  let resize = true;
  const observer = new ResizeObserver(() => { resize = true; });
  observer.observe(figure);
  canvas.addEventListener('webglcontextlost', () => {
    observer.disconnect();
    canvas.remove();

    renderers.set(figure, null);
    schedule();
  });
  figure.append(canvas);
  return seconds => {
    if (resize) {
      const scale = Math.min(devicePixelRatio, 2, image.naturalWidth / figure.clientWidth);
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
const pointer = [0, 0];
const target = [0, 0];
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
  if (!paused) document.body.classList.add('motion');
  document.body.classList.toggle('paused', paused);
  motion.title = paused ? 'הפעלת התנועה' : 'השהיית התנועה';
  motion.setAttribute('aria-label', motion.title);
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
document.querySelector('.controls').hidden = false;

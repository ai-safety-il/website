// A point's ID is its address on the surface. Nothing is re-sampled between frames.
const surfaceEnd = 448 * 224;
const streamEnd = surfaceEnd + 128 * 56;
const orbitEnd = streamEnd + 2 * 2048;
const globe = `
  uniform sampler2D atlas;
  const vec2 center = vec2(.18, 0.);
  const vec3 blue = vec3(.01, .25, .98);
  const vec3 ice = vec3(.06, .72, 1.);

  vec3 project(float lon, float lat) {
    lon -= radians(18. + 8.*sin(.18*time) - 19.*pointer.x);
    vec3 p = vec3(sin(lon)*cos(lat), sin(lat), cos(lon)*cos(lat));
    p.yz = rotate(radians(20. + 3.*sin(.23*time) - 12.*pointer.y)) * p.yz;
    p.xy = rotate(-.13) * p.xy;
    return p;
  }

  void earth(int id, vec3 seed) {
    float lat = PI * ((float(id / 448) + .5) / 224. - .5);
    float columns = round(448.*cos(lat));
    float col = float(id % 448);
    if (col >= columns) return;
    float lon = TAU * ((col + .5*float((id / 448) % 2)) / columns - .5);
    vec3 p = project(lon, lat);
    float land = texture(atlas, vec2(.5 + lon/TAU, .5 - lat/PI)).r;
    float rim = 1. - abs(p.z);
    float front = smoothstep(-.12, .18, p.z);
    float light = .39 + .45*p.y - .22*p.x + .46*(seed.y-.5);
    vec3 ink = mix(vec3(.006, .08, .49), blue, smoothstep(-.06, .46, light));
    ink = mix(ink, ice, smoothstep(.49, 1., light));
    float size = mix(.0055 + .002*rim, .0107, land) * (.72 + .56*seed.x);
    float a = mix(.18 + .43*rim, .98, land) * mix(.06, 1., front);

    // On the western edge, the orderly rows shear into individually moving bits.
    float edge = -p.x + .17*p.y + .09*sin(14.*p.y + .36*time);
    float shear = smoothstep(.35, 1.16, edge);
    float flight = shear * seed.z * seed.z;
    p.xy += flight * vec2(-1.27, .32*sin(7.*p.y + .4*time));
    p.xy += (seed.xy-.5)*(.001 + flight*.83);
    float dust = smoothstep(.0,.45,flight);
    a *= 1. - .87*dust;
    plot(p.xy + center, size, ink, a, 0);
  }

  void stream(int id, vec3 seed) {
    float t = fract(float(id % 128)/128. + time*(.043 + .02*seed.z));
    float strand = float(id / 128)/56. - .5;
    float spread = pow(seed.x, 4.);
    vec2 p = vec2(-.26 - 1.76*t, -.96 + 1.32*t - .21*sin(TAU*t));
    p.y += t * (strand*1.12 + .38*sin(7.*t + .36*time + 5.*strand));
    p += (seed.yz-.5)*(.006 + spread*(.38 + 2.*t));
    float a = smoothstep(.07,.32,t) * (1. - smoothstep(.72,.97,t));
    a *= (1. - smoothstep(.98,1.27,abs(p.y))) * (.36 + .47*seed.x);
    int code = seed.x > .972 ? 1 + id%4 : 0;
    float size = code > 0 ? .017+.015*seed.z : .0034 + .003*seed.z + .008*spread;
    if (code > 0) a *= .48;
    plot(p + center, size, mix(blue, ice, .46+.38*sin(strand*7.)), a, code);
  }

  void orbit(int id) {
    bool outer = id >= 2048;
    int i = id % 2048;
    bool node = i >= 2046;
    float angle = node ? (outer ? .17*time + 3.4 : .14*time - .42) : TAU*float(i)/2046.;
    vec2 p = vec2(cos(angle), sin(angle)) * (outer ? vec2(1.25,.52) : vec2(1.48,.39));
    p = rotate((outer ? -1.08 : .43) + .06*sin(.26*time) + .12*pointer.y) * p;
    if (sin(angle) > 0. && length(p) < 1.) return;
    if (i == 2046) plot(center+p, .14, ice, .62, -1);
    else if (node) plot(center+p, .035, blue, 1., 0);
    else plot(center+p, .0037, blue, (outer ? .26 : .43) * smoothstep(.74,1.16,length(p)), 0);
  }

  void beacon(int id) {
    vec2 p = center + project(radians(35.), radians(31.8)).xy;
    float pulse = fract(time*.3);
    if (id == 0) plot(p, .33, vec3(1.), 1., -1);
    else if (id == 1) plot(p, .08, vec3(1.), 1., 0);
    else if (id == 2) plot(p, .053, blue, 1., 0);
    else {
      float angle = TAU * float(id-3) / 128.;
      vec2 dir = vec2(cos(angle), sin(angle));
      plot(p + dir*(.066 + .105*pulse), .006, blue, 1.-pulse, 0);
    }
  }

  void main() {
    int id = gl_VertexID;
    gl_Position = vec4(2., 2., 0., 1.);
    vec3 seed = random(float(id));
    if (id < ${surfaceEnd}) earth(id, seed);
    else if (id < ${streamEnd}) stream(id - ${surfaceEnd}, seed);
    else if (id < ${orbitEnd}) orbit(id - ${streamEnd});
    else beacon(id - ${orbitEnd});
  }`;

const cageEnd = 12 * 512;
const coreEnd = cageEnd + 512 * 216;
const orb = `
  const vec3 azure = vec3(.035, .28, 1.);
  const vec3 cyan = vec3(.19, .84, 1.);
  const vec3 frost = vec3(.75, .94, 1.);

  vec3 camera(vec3 p) {
    p.xz = rotate(.64 + .15*sin(.18*time) + .26*pointer.x) * p.xz;
    p.yz = rotate(.36 + .05*cos(.31*time) - .16*pointer.y) * p.yz;
    return p;
  }

  void cage(int id) {
    int edge = id / 512;
    int i = id % 512;
    vec3 p = vec3(float(i)/511.*2. - 1., float(edge%2)*2.-1., float((edge/2)%2)*2.-1.);
    p = camera(.9 * (edge < 4 ? p : edge < 8 ? p.zxy : p.yzx));
    bool node = i == 0 || i == 511;
    if (length(p.xy) < .89 && p.z < 0.) return;
    if (p.z < -.55 && i%12 < 6) return;
    float crack = smoothstep(1.33, 1.96, p.x + p.y);
    p.xy += crack*crack*(random(float(id)).xy-.3)*.59;
    float a = (p.z < 0. ? .28 : .54) * (1.-crack);
    plot(p.xy, node ? .032 : .0046, node ? frost : cyan, a, 0);
  }

  void core(int id, vec3 seed) {
    float u = float(id % 512) * TAU / 512.;
    float v = (float(id / 512)/216. - .5) * PI;
    float wave = time*.54;
    float phase = 3.*u + 4.*v + wave;
    float fold = sin(phase + 1.4*sin(2.*v - wave)) * cos(v);
    float r = .87 + .14*fold + .09*sin(6.*v + wave + sin(u)*2.);
    vec3 p = r*vec3(cos(u)*cos(v), sin(v), sin(u)*cos(v));
    p.y += .18*sin(p.x*4. + wave)*cos(p.z*4. - wave*.6);
    p.xz = rotate(wave*.4) * p.xz;
    p.xy = rotate(.6 + pointer.x*.36) * p.xy;
    float light = .5 + .5*sin(phase + 1.9*fold - wave*.8);
    vec3 color = mix(azure, cyan, pow(light, 4.));
    color += vec3(.22,.09,0.)*smoothstep(.45,1.,-p.y);
    float energy = (.24 + .76*light) * (.68 + p.z*.45) * cos(v);
    plot(p.xy, .007 + .005*seed.x, color, energy, 0);
  }

  void escape(int id, vec3 seed) {
    float t = fract(seed.x + time*.106);
    float spread = (.24 + .63*t) * seed.y;
    vec2 p = vec2(.40 + 1.3*t, .36 + .79*t + .13*sin(6.*t - time*.51));
    p += (random(float(id)).xy-.5)*spread*2.;
    float a = smoothstep(.0,.36,t) * (1. - smoothstep(.52,1.,t));
    a *= 1. - smoothstep(1.25,1.72,max(p.x,p.y));
    int code = seed.y > .955 ? 1 + id%4 : 0;
    float size = code > 0 ? .023+.021*seed.z : .004+.012*seed.z;
    if (code > 0) a *= .6;
    plot(p, size, mix(azure, frost, seed.z), a, code);
  }

  void main() {
    int id = gl_VertexID;
    gl_Position = vec4(2., 2., 0., 1.);
    if (id < ${cageEnd}) cage(id);
    else if (id < ${coreEnd}) core(id - ${cageEnd}, random(float(id)));
    else escape(id - ${coreEnd}, random(float(id)));
  }`;

const flag = `
  // An equilateral triangle and its reflection form the two interlocking bands.
  float triangle(vec2 p) {
    return max(-p.y, abs(p.x)*.866025 + .5*p.y);
  }

  void main() {
    int id = gl_VertexID;
    vec3 seed = random(float(id));
    vec2 uv = vec2(float(id % 288)/287., float(id / 288)/209.)*2.-1.;
    vec2 cloth = uv * vec2(1.375, 1.);
    float star = min(abs(triangle(cloth) - .234), abs(triangle(-cloth) - .234));
    bool dyed = star < .041 || abs(abs(uv.y)-.725) < .094;
    float phase = uv.x*4.25 + .38*uv.y + .61*time + 3.3;
    float bend = .44 + .56*smoothstep(.0,.86,length(cloth));
    float fold = bend*(sin(phase) + .29*sin(phase*1.9-.8*uv.y));
    vec3 p = vec3(cloth, .25*fold);
    p.y += .15*fold - .04*uv.x + .045*sin(uv.x*2. - time*.48);
    p.x += .065*cos(phase)*bend + .055*uv.y;
    p.xz = rotate(-.14 + .27*pointer.x) * p.xz;
    p.xy = rotate(-.065) * p.xy;
    p.xy *= 1. + p.z*.11;
    float light = .5 + .42*cos(phase) + .14*cos(phase*1.9-.8*uv.y);
    vec3 ink = mix(vec3(.01,.06,.48), vec3(.04,.44,1.), light);
    vec3 linen = mix(vec3(.32,.55,.92), vec3(.96,.99,1.), light);
    float drift = smoothstep(.50,1.06,-uv.x) * seed.x*seed.x;
    p.xy += drift * (vec2(-.65,.31*sin(phase)) + (seed.yz-.5)*.6);
    float a = (1. - smoothstep(1.52,1.98,abs(p.x))) * (dyed ? .98 : .64);
    a *= 1. - smoothstep(1.29, 1.49, abs(p.y));
    float size = (dyed ? .0097 : .0066) * (.91 + seed.z*.19 + drift);
    int code = drift > .46 && seed.y > .9 ? 1 + int(4.*seed.z) : 0;
    plot(p.xy, code > 0 ? .04 : size, dyed ? ink : linen, a, code);
  }`;

export const scenes = {
  globe: { source: globe, span: 3.6, count: orbitEnd + 3 + 128, map: 'assets/land.webp' },
  orb: { source: orb, span: 3.48, count: coreEnd + 2100, additive: true },
  flag: { source: flag, span: 4, count: 288 * 210 },
};

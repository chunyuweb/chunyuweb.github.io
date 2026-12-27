// An inclined accretion disc. The gravitational centre stays at the centre of the frame.
(() => {
  'use strict';
  const canvas = document.getElementById('gravity');
  const button = document.getElementById('gravity-play');
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) { canvas.parentElement.hidden = true; return; }
  const W = 940, H = 260, TAU = 2 * Math.PI;
  const {sin, cos, sqrt, exp, min, max, abs, log} = Math;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = motion.matches, visible = true, frame = 0, last = 0, clock = 0;
  if (new URLSearchParams(location.search).get('scene') === 'sphere') clock = 13;
  let seed = 680971;
  function random() {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  }
  const spread = () => random() + random() + random() - 1.5;
  const ramp = x => max(0, min(1, x));
  // Two tidal streams feed a shared spiral. A broader scattering of
  // stars keeps the space between the arms alive as the material flows inward.
  const colors = ['#241025','#571d3e','#9d2850','#d85260','#b76aa7','#5f4eaa','#258ea8','#e5903a','#ffbb4c'];
  const rgb = colors.map(hex => parseInt(hex.slice(1),16));
  const warmArm = [1,2,2,3,4,7,3,7,8], coolArm = [0,1,1,4,5,5,6,6,8];
  // Fixed, irregularly spaced directions on the sphere. Keep these
  // samples independent of the random sequence used for the original spiral.
  const count = 15800;
  let shellSeed = 870529;
  function sample(){
    shellSeed = (Math.imul(1664525,shellSeed)+1013904223)>>>0;
    return shellSeed/4294967296;
  }
  const shellRadius = 107, cycle = 29;
  let pixels;
  const stars = Array.from({length:count}, (_,i) => {
    const kind = i % 10;
    const side = (i & 1) ? Math.PI : 0;
    const scatter = kind >= 8;
    const disc = kind < 6;
    const glow = random() ** 12;
    const warm = random();
    const tone = warm < .42 ? (random() < .54 ? 0 : 1) :
      warm < .68 ? (random() < .7 ? 2 : 3) :
      warm < .82 ? 4 + Math.floor(random() * 3) : (random() < .55 ? 7 : 8);
    const pole = 2*sample() - 1, longitude = TAU*sample();
    const ring = sqrt(1 - pole * pole);
    const u = ring*cos(longitude), v = pole, w = ring*sin(longitude);
    const cluster = .48*sin(5*u+3*v) + .39*cos(4*w-2*u+v) + .25*sin(8*v+5*w);
    const shade = cluster + (sample()-.5)*1.05;
    const pigment = shade > .78 ? 8 : shade > .51 ? 7 : shade > .29 ? 3 :
      shade > .08 ? 2 : shade > -.21 ? 1 : shade > -.58 ? 5 : 6;
    const shell = .965 + .039*(sample()+sample()-1) + .015*cluster;
    return {
      ux:shell*u, uy:shell*v, uz:shell*w, pigment, lag:.46 + .52*warm,
      grain:.54 + .50*sample() + .31*glow,
      disc, start:random(), rate:(.82 + random() * .37) / (disc ? 21 : 35),
      angle:side + (scatter ? -.24 : 0) + spread() * (scatter ? .61 : .125),
      drift:spread() * (scatter ? 3.28 : 1.04),
      arm:scatter ? .84 : 1,
      depth:spread(),
      tint:disc ? (side ? warmArm : coolArm)[tone] : tone, phase:random()*TAU, glint:glow > .958,
      size:(.42 + .51 * random() + .65 * glow) * (scatter ? .88 : 1),
      ink:.44 + .51 * random(),
      spring: .78 + random() * .46,
      dx:0, dy:0, vx:0, vy:0
    };
  });

  // Small warm/cool highlights, drawn once and reused at different intensities.
  function light(color) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 48;
    const g = tile.getContext('2d');
    const halo = g.createRadialGradient(24,24,0,24,24,24);
    halo.addColorStop(0,'#fffcea');
    halo.addColorStop(.09,color);
    halo.addColorStop(.25,color + '73');
    halo.addColorStop(1,color + '00');
    g.fillStyle = halo;
    g.fillRect(0,0,48,48);
    // Catchlights taper to a pinprick instead of outlining the stars.
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(24,1); g.lineTo(25.92,22.5); g.lineTo(41,24);
    g.lineTo(25.92,25.5); g.lineTo(24,47); g.lineTo(22.08,25.5);
    g.lineTo(7,24); g.lineTo(22.08,22.5); g.closePath();
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(24,24,2.8,0,TAU); g.fill();
    return tile;
  }
  const glows = ['#ffa829','#e75576','#5fa9e9'].map(light);
  const cx = W/2, cy = H/2;
  const smooth = t => { t = ramp(t); return t*t*(3 - 2*t); };
  const pointer = {x: 0, y: 0, fromX: 0, fromY: 0, inside: false, down: false, wake: 0};
  function point(event) {
    if (!event.isPrimary || paused) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = (event.clientX - rect.left) * W / rect.width;
    pointer.y = (event.clientY - rect.top) * H / rect.height;
    if (!pointer.inside) {
      pointer.fromX = pointer.x;
      pointer.fromY = pointer.y;
      pointer.wake = .32;
    }
    pointer.inside = true;
  }
  function leave() { pointer.inside = pointer.down = false; pointer.wake = 0; }
  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || paused) return;
    point(e);
    pointer.down = true;
  });
  canvas.addEventListener('pointerup', e => { pointer.down = false; pointer.wake *= .32; if (e.pointerType === 'touch') leave(); });
  canvas.addEventListener('pointercancel', leave);
  canvas.addEventListener('pointerleave', leave);

  // Sweep the whole pointer segment so fast strokes leave a continuous wake.
  // Displacements orbit their original streamline and settle at slightly
  // different rates instead of snapping back to a fixed set of coordinates.
  // Ease radial motion to a stop before folding the spiral into a sphere.
  // This also keeps recycled particles from hopping between orbits mid-fold.
  function orbitalTime(t) {
    const s = t % cycle;
    const past = Math.floor(t / cycle) * 10;
    if (s < 5) return past + s;
    if (s < 8) return past + s - (s - 5) ** 2 / 6;
    if (s < 24) return past + 6.5;
    if (s < 27) return past + 6.5 + (s - 24) ** 2 / 6;
    return past + s - 19;
  }
  function draw(dt) {
    const data = pixels.data, width = pixels.width, height = pixels.height;
    const scale = width / W;
    data.fill(255);
    const sx = pointer.x - pointer.fromX, sy = pointer.y - pointer.fromY;
    const stroke2 = sx * sx + sy * sy;
    const reach = pointer.down ? 171 : 126;
    // Release when the pointer rests, even if it stays over the star field.
    const distance = sqrt(stroke2);
    pointer.wake = pointer.down ? 1 : min(1, pointer.wake * exp(-3.8 * dt) + distance / 45);
    const stirring = pointer.inside && dt > 0 && pointer.wake > .001;
    const push = dt * (pointer.down ? 39 : 25) * pointer.wake;
    const impulse = (pointer.down ? 6.8 : 5.2) / (1 + distance / 74);
    // The normal precesses about a tilted axis. Only the projected disc
    // rocks and turns, leaving the centre of gravity fixed.
    const beat = clock * .46, roll = clock * .226 - 1.34;
    const tilt = .565 + .078 * sin(beat);
    const bank = -.12 + .102 * cos(beat);
    const ca = cos(bank), sa = sin(bank);
    const t = clock % cycle, flow = orbitalTime(clock);
    const compression = smooth((t-5)/5) * (1-smooth((t-20.6)/6));
    const spin = clock * .60, cs = cos(spin), ss = sin(spin);
    const shine = [];
    for (const p of stars) {
      const order = t < 8 || t > 24 ? 0 :
        smooth((t - 8 - p.lag) / 3.7) * (1 - smooth((t - 19.6 - p.lag) / 3.4));
      const life = 1 - ((p.start + flow * p.rate) % 1);
      const r = (p.disc ? 190 : 476) * life * (p.disc ? 1.25 - .25 * life : .41 + .59 * life);
      const inner = 110 / (r + 16);
      const curve = log(1 + inner * inner);
      const theta = p.angle + compression * (1.35 + 1.6 / (1 + r/64)) + (p.disc ?
        roll + 1.6 * Math.acos(min(1,r/190)) + 1.16 * curve + p.drift * (.39 + .69 * sin(life * Math.PI)) :
        .02 + 3.36 * curve * p.arm + p.drift * (.056 + .12 * min(1,curve)));
      const a = r * cos(theta), b = tilt * r * sin(theta) + p.depth * min(12, r * .061);
      const radial = (1 - order) * (1 - compression * (p.disc ? .44 : .64));
      let x = cx + radial * (ca * a - sa * b), y = cy + radial * (sa * a + ca * b);
      let front=0, sun=0;
      if (order>0) {
        // Rotate in three dimensions about a single inclined axis. Depth
        // controls the translucence of the rear surface and the sunlit side.
        const X = cs*p.ux + ss*p.uz, Z = -ss*p.ux + cs*p.uz;
        const Y = .934*p.uy - .357*Z, depth = .357*p.uy + .934*Z;
        const sx = .94*X - .341*Y, sy = .341*X + .94*Y;
        x += order * shellRadius * sx;
        y += order * shellRadius * sy;
        front = smooth((depth+.16)/.38);
        sun = ramp(.37 - .48*sx - .62*sy + .38*depth);
      }
      const core = smooth((r - 7) / 39) * (1-order) + .70*order;
      if (stirring) {
        const u = x + core * p.dx - pointer.fromX, v = y + core * p.dy - pointer.fromY;
        const along = stroke2 ? ramp((u * sx + v * sy) / stroke2) : 0;
        const a = u - sx * along, b = v - sy * along;
        const q = 1 - (a * a + b * b) / (reach * reach);
        if (q > 0) {
          const strength = q * q * core;
          p.vx += strength * (sx * impulse + push * (a - .54 * b));
          p.vy += strength * (sy * impulse + push * (b + .54 * a));
        }
      }
      if (dt && (p.vx || p.vy || p.dx || p.dy)) {
        const speed = p.spring * (1 + .48 * (1 - core));
        const drag = exp(-4.9 * speed * dt);
        const k = 11 * speed * speed * dt;
        p.vx = (p.vx - k * p.dx) * drag;
        p.vy = (p.vy - k * p.dy) * drag;
        const turn = dt * (.59 + 84 / (r + 35));
        const prevX = p.dx;
        p.dx += p.vx * dt - p.dy * turn;
        p.dy += p.vy * dt + prevX * turn;
        if (abs(p.dx) + abs(p.dy) + abs(p.vx) + abs(p.vy) < .01 || (r < 1.0 && !order)) {
          p.dx = p.dy = p.vx = p.vy = 0;
        }
      }
      const px = x + core * p.dx, py = y + core * p.dy;
      const visibility = (p.disc ? smooth((190 - r) / 52) : smooth((475 - r) / 132)) * smooth((r - .75) / 13);
      const fade = (visibility + order*(1-visibility)) * smooth((min(py,H-py)-2)/(37-22*order)) *
        smooth((min(px,W-px)-8)/54);
      if (fade < .01) continue;
      const ink = p.ink * (.69 + .31 * core) * (1 - .38 * compression);
      const shellInk = (.12 + .88*front) * (1 - .39*sun) * (.68 + .36*p.ink);
      const weight = fade * (ink + order * (shellInk-ink));
      const size = p.size * (.72 + (p.disc ? .385 : .48) * core);
      const radius = size + order * (p.grain * (.74 + .26*front) - size);
      const tone = r < 7 + 14 * p.ink ? (p.tint < 2 ? 2 : p.tint > 4 ? 8 : 3) :
        r < 19 + 17 * p.ink && p.tint > 3 ? 8 :
        p.tint;
      // Composite subpixel discs directly into one opaque image. A one-pixel
      // coverage ramp keeps faint stars continuous even on low-DPI screens.
      const X = px * scale - .5, Y = py * height / H - .5;
      const outer = radius * scale + .5, limit = outer * outer;
      const left = max(0, Math.ceil(X - outer)), right = min(width - 1, X + outer);
      const bottom = min(height - 1, Y + outer);
      const c0 = rgb[tone], c1 = rgb[p.pigment];
      const red = (c0>>16) + order*((c1>>16)-(c0>>16));
      const green = ((c0>>8)&255) + order*(((c1>>8)&255)-((c0>>8)&255));
      const blue = (c0&255) + order*((c1&255)-(c0&255));
      for (let j = max(0, Math.ceil(Y - outer)); j <= bottom; j++) {
        const d = (j - Y) ** 2;
        for (let i = left; i <= right; i++) {
          const d2 = d + (i - X) ** 2;
          if (d2 >= limit) continue;
          const alpha = weight * min(1,outer - sqrt(d2));
          const k = (j * width + i) * 4;
          data[k]   += alpha * (red - data[k]);
          data[k+1] += alpha * (green - data[k+1]);
          data[k+2] += alpha * (blue - data[k+2]);
        }
      }
      if (p.glint && r > 14) {
        const pulse = .5 + .5 * sin(clock * (1.05 + p.ink) + p.phase);
        const size = (3.75 + 4.15 * pulse) * radius;
        const sprite = tone > 6 || tone < 1 ? 0 : tone > 3 || tone === 1 ? 2 : 1;
        shine.push([px, py, size, fade * (1-order+.96*order*front) * smooth((r - 14) / 14) * (.36 + .64 * pulse), sprite]);
      }
    }
    pointer.fromX = pointer.x;
    pointer.fromY = pointer.y;
    ctx.putImageData(pixels,0,0);
    for (const [x,y,size,opacity,sprite] of shine) {
      ctx.globalAlpha = opacity;
      ctx.drawImage(glows[sprite],x-size,y-size,2*size,2*size);
    }
    ctx.globalAlpha = 1;
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (!pixels || (last && now - last < 10)) return;
    const dt = last ? min(.035, (now - last) / 1000) : 0;
    last = now;
    clock += dt;
    draw(dt);
  }
  function translate() {
    const zh = document.documentElement.lang.startsWith('zh');
    canvas.setAttribute('aria-label', zh ? '粒子从涡旋收拢为自转的球体，再散回涡旋。移动鼠标可拨动粒子。' : 'A spiral of particles collapses into a rotating sphere and unravels again. Move the pointer to stir them.');
    button.title = zh ? (paused ? '播放粒子动画' : '暂停粒子动画') : (paused ? 'Play particle animation' : 'Pause particle animation');
    button.setAttribute('aria-label', button.title);
    button.dataset.paused = String(paused);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    leave();
    translate();
    if (!paused && visible && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function resize() {
    const width = Math.round(canvas.getBoundingClientRect().width * (devicePixelRatio || 1));
    if (!width) return;
    if (pixels && pixels.width === min(W * 2, width)) return;
    canvas.width = min(W * 2, width);
    canvas.height = Math.round(canvas.width * H / W);
    pixels = ctx.createImageData(canvas.width,canvas.height);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    draw(0);
  }
  button.addEventListener('click', () => { paused = !paused; sync(); });
  motion.addEventListener('change', () => { paused = motion.matches; sync(); });
  new MutationObserver(translate).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }).observe(canvas);
  new ResizeObserver(resize).observe(canvas.parentElement);
  window.addEventListener('resize', resize);
  canvas.addEventListener('contextrestored', () => { pixels = null; resize(); });
  document.addEventListener('visibilitychange', sync);
  resize();
  sync();
})();

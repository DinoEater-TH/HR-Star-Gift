/* ============================================================
   HR DRAGON BALL — starfield.js
   พื้นหลังอวกาศ: ดวงดาวระยิบระยับ + ดาวตกเป็นครั้งคราว
   ============================================================ */

export function initStarfield(canvas) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let stars = [];
  let meteors = [];
  let raf = 0;
  let running = true;
  let lastMeteor = 0;

  const TINTS = ['#ffffff', '#ffe9b5', '#bcd6ff', '#ffd28a'];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
  }

  function build() {
    const count = Math.min(220, Math.round((width * height) / 9000));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.5 + 0.3,
      base: Math.random() * 0.55 + 0.18,
      twinkle: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.018 + 0.004,
      tint: TINTS[Math.floor(Math.random() * TINTS.length)]
    }));
  }

  function drawSky() {
    ctx.clearRect(0, 0, width, height);
    for (const s of stars) {
      const alpha = reduceMotion ? s.base : s.base + Math.sin(s.twinkle) * 0.28;
      ctx.globalAlpha = Math.max(0.05, Math.min(1, alpha));
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      if (s.r > 1.25) {
        ctx.globalAlpha = Math.max(0.02, alpha * 0.18);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMeteors(dt) {
    if (reduceMotion) return;
    if (Date.now() - lastMeteor > 5200 && Math.random() < 0.012) {
      lastMeteor = Date.now();
      meteors.push({
        x: Math.random() * width * 0.75 + width * 0.15,
        y: Math.random() * height * 0.32,
        len: Math.random() * 120 + 80,
        speed: Math.random() * 0.55 + 0.65,
        life: 0,
        alpha: 1
      });
    }
    meteors = meteors.filter((m) => m.alpha > 0.02 && m.life < 2600);
    for (const m of meteors) {
      m.x -= m.speed * dt * 0.65;
      m.y += m.speed * dt * 0.34;
      m.life += dt;
      m.alpha = Math.max(0, 1 - m.life / 2200);
      const grad = ctx.createLinearGradient(m.x, m.y, m.x + m.len, m.y - m.len * 0.52);
      grad.addColorStop(0, `rgba(255,235,190,${m.alpha})`);
      grad.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x + m.len, m.y - m.len * 0.52);
      ctx.stroke();
    }
  }

  let prev = performance.now();
  function frame(now) {
    if (!running) return;
    const dt = Math.min(48, now - prev);
    prev = now;
    if (!reduceMotion) {
      for (const s of stars) s.twinkle += s.speed * (dt / 16);
    }
    drawSky();
    drawMeteors(dt);
    raf = requestAnimationFrame(frame);
  }

  function onVisibility() {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(raf);
    } else if (!running) {
      running = true;
      prev = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
  raf = requestAnimationFrame(frame);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

// Confetti celebration for milestones (badge unlock, perfect short session).
// Extracted from createApp (A4). The frame token is module state: createApp is
// constructed once per page, so the behaviour is the same as the former closure.
// Reduced-motion users and environments without a document get no animation.

let confettiToken = 0;

function prefersReducedMotion() {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

// `enabled` is the learner's own switch (v1.1.0 E1: "each gamification and
// personalisation component individually toggleable"). A caller that has no
// preference store — the unit tests, a future surface outside the app — gets the
// previous behaviour, so the parameter cannot silently disable celebrations.
export function launchConfetti({ enabled = true } = {}) {
  if (enabled === false) return;
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  document.querySelector('.confetti-layer')?.remove();
  // Every launch invalidates the previous frame loop, so two milestones in a
  // row cannot leave an animation running against a detached canvas.
  const token = ++confettiToken;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-layer';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const host = document.querySelector('#confetti-layer') || document.body;
  host.append(canvas);
  const context = canvas.getContext('2d');
  if (!context) { canvas.remove(); return; }
  const colors = ['#4f7cff', '#8b5cf6', '#22b8a6', '#f2c14e', '#e15a6d'];
  const pieces = Array.from({ length: 110 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * canvas.height * 0.3,
    size: 5 + Math.random() * 7,
    speed: 2.2 + Math.random() * 3.4,
    drift: (Math.random() - 0.5) * 1.6,
    rotation: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)]
  }));
  const started = performance.now();
  const frame = now => {
    if (token !== confettiToken) { canvas.remove(); return; }
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const piece of pieces) {
      piece.y += piece.speed;
      piece.x += piece.drift;
      piece.rotation += piece.spin;
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.rotation);
      context.fillStyle = piece.color;
      context.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * 0.6);
      context.restore();
    }
    if (now - started < 2200) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}


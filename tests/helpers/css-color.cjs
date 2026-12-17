'use strict';
// One CSS colour parser for the accessibility harness.
//
// Two of the gate's measurements need the same job — the pixel sampler reading back painted text,
// and the style-derived contrast probe that reads `getComputedStyle` — and for a while they each
// carried their own regex. That duplication is what turned a shipped `color-mix()` ink into a false
// alarm: the sampler had been taught `color(srgb …)` while the probe had not, and the probe's split
// on `\s+|\/` produced empty tokens around the alpha slash, so `parseFloat('')` arrived at the
// assertion as a `NaN:1` contrast ratio. One definition, unit-tested below, cannot drift.
//
// It is deliberately dependency-free and browser-safe: callers running inside `page.evaluate`
// receive `parseCssColor.toString()` and rebuild it with `new Function`.
//
// `tests/a11y-rendered-contrast.cjs` still carries its own equivalent parser for the pixel sampler.
// Do not add a third one: migrate it here instead.
//
// Returns `[red, green, blue, alpha]` with channels in 0-255 and alpha in 0-1, or `null` when the
// colour cannot be turned into sRGB without sampling pixels. A `null` must be reported as
// "unmeasured" — never as a pass and never as a ratio.

function parseCssColor(value) {
  const s = String(value).trim();
  if (!s) return null;

  const toChannel = (token, scaled) => {
    const value = Number.parseFloat(token);
    if (!Number.isFinite(value)) return NaN;
    if (token.endsWith('%')) return (value / 100) * 255;
    return scaled ? value * 255 : value;
  };
  const toAlpha = token => {
    if (token === undefined) return 1;
    const value = Number.parseFloat(token);
    if (!Number.isFinite(value)) return NaN;
    return token.endsWith('%') ? value / 100 : value;
  };
  const channelParts = (body, scaled) => {
    // One separator class: splitting `0.42 0.25 0.94 / 0.24` on `\s+|\/` yields empty tokens around
    // the slash and `parseFloat('')` is NaN, which surfaced as a NaN:1 contrast ratio.
    const parts = body.trim().split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const rgb = [toChannel(parts[0], scaled), toChannel(parts[1], scaled), toChannel(parts[2], scaled)];
    const a = toAlpha(parts[3]);
    if (rgb.some(Number.isNaN) || Number.isNaN(a)) return null;
    return [rgb[0], rgb[1], rgb[2], a];
  };

  // `rgb(43, 56, 81)`, `rgb(43 56 81 / 0.5)`, and percentage channels.
  const rgb = s.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = channelParts(rgb[1], false);
    return parts;
  }

  // `color(srgb 0.06 0.1 0.2)` / `color(srgb r g b / a)` — a 0-1 colour space, and the form
  // Chromium reports for a `color-mix()` ink. Other registered spaces (oklch, lab, display-p3) are
  // left unmeasured rather than guessed at: an approximate ratio can fail a real page.
  // `color(srgb 0.06 0.1 0.2)` / `color(srgb r g b / a)` — a 0-1 colour space, and the form
  // Chromium reports for a `color-mix()` ink. Other registered spaces (oklch, lab, display-p3) are
  // left unmeasured rather than guessed at: an approximate ratio can fail a real page.
  const fn = s.match(/^color\(\s*([a-z0-9-]+)(?:\s+([a-z0-9-]+))?\s+([^)]+)\)$/i);
  if (fn) {
    const space = fn[1].toLowerCase();
    if (space !== 'srgb') return null;
    if (fn[2] && fn[2].toLowerCase() !== 'linear-rgb') return null;
    return channelParts(fn[3], true);
  }

  const hex = s.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    const digits = hex[1];
    if (digits.length === 3 || digits.length === 4) {
      const ch = i => parseInt(digits[i] + digits[i], 16);
      return [ch(0), ch(1), ch(2), digits.length === 4 ? ch(3) / 255 : 1];
    }
    if (digits.length === 6 || digits.length === 8) {
      const ch = i => parseInt(digits.slice(i, i + 2), 16);
      return [ch(0), ch(2), ch(4), digits.length === 8 ? ch(6) / 255 : 1];
    }
  }

  if (/^transparent$/i.test(s)) return [0, 0, 0, 0];
  return null;
}

// Alpha compositing that preserves the alpha slot, so a result can be composited again. Dropping it
// was the second half of the NaN incident.
function overColor(fg, bg) {
  const a = fg[3] === undefined || fg[3] === null ? 1 : fg[3];
  return [
    fg[0] * a + bg[0] * (1 - a),
    fg[1] * a + bg[1] * (1 - a),
    fg[2] * a + bg[2] * (1 - a),
    Math.min(1, a + (bg[3] === undefined ? 1 : bg[3]) * (1 - a))
  ];
}

// The background a element actually paints against, given the `background-color` of the element and each of
// its ancestors, nearest first.
//
// WHY THIS IS A SEPARATE FUNCTION. The a11y gate used to composite the translucent layers over white and
// *then* reach for the row's real background — and `overColor(opaque, base)` returns the opaque operand
// unchanged, so the fix-up was a no-op: a 24%-alpha accent over the classic-light row surface `#fffefa`
// reported [219.48, 208.92, 251.4] (the answer for `#ffffff`) instead of [219.48, 208.16, 247.6]. That is
// the lenient direction, on exactly the pairing the probe exists to measure. Walking the stack in one
// place, with the base resolved first, is what keeps the order right; it lives here rather than inline in
// the probe so a Node test can assert the arithmetic without a browser.
function backgroundStack(colorsFromInnerOut) {
  const layers = [];
  let base = null;
  const raw = [];                                        // kept so a caller can re-derive the answer
  const list = colorsFromInnerOut || [];
  for (let index = 0; index < list.length; index += 1) {
    const value = list[index];
    if (typeof value === 'string') raw.push(value);
    const color = typeof value === 'string' ? parseCssColor(value) : value;
    if (!color || color[3] === 0) continue;              // fully transparent: nothing to composite
    if (color[3] >= 1) { base = color; raw.push(value); break; }   // the paint stack ends here
    layers.push(color);
  }
  return { layers, base, raw };
}

/** Put the collected translucent layers onto `base`, nearest layer last (the order the browser paints). */
function compositeStack(layers, base) {
  const under = base && base.length ? base : [255, 255, 255, 1];   // white only when nothing opaque exists
  return (layers || []).reduceRight((acc, top) => overColor(top, acc), under);
}

/** The one-call form: resolve the stack, then composite it. */
function flattenBackground(colorsFromInnerOut, fallbackBase) {
  const { layers, base } = backgroundStack(colorsFromInnerOut);
  return compositeStack(layers, base || fallbackBase);
}

module.exports = { parseCssColor, overColor, backgroundStack, compositeStack, flattenBackground };

#!/usr/bin/env node
/**
 * generate-profile.js
 * Generates dark.svg and light.svg for the Wizz GitHub profile README.
 * Run: node scripts/generate-profile.js
 */

const fs = require("fs");
const path = require("path");

const data  = JSON.parse(fs.readFileSync(path.join(__dirname, "../profile.data.json"),  "utf8"));
const theme = JSON.parse(fs.readFileSync(path.join(__dirname, "../theme.tokens.json"), "utf8"));

const OUT_DIR = path.join(__dirname, "../assets/profile");
fs.mkdirSync(OUT_DIR, { recursive: true });

// ─── timing helpers ────────────────────────────────────────────────────────────

function t(seconds) {
  return seconds.toFixed(2) + "s";
}

function buildTimings(bootLines, envLines, tokens) {
  const d = tokens.hero.bootDelay;
  const s = tokens.hero.lineStagger;

  // prompt line 0: command
  const promptStart = d;

  // boot lines start after command
  const bootStart = promptStart + 0.5;
  const bootTimes = bootLines.map((_, i) => bootStart + i * s);

  // env block starts after all boot lines
  const envStart  = bootTimes[bootTimes.length - 1] + s + 0.35;
  const envTimes  = envLines.map((_, i) => envStart + i * s);

  // closing prompt after env
  const closingPromptTime = envTimes[envTimes.length - 1] + s + 0.35;

  // cursor blink start
  const cursorStart = closingPromptTime + 0.4;

  // total duration for repeat
  const totalDuration = cursorStart + 2.5;

  return { promptStart, bootTimes, envTimes, closingPromptTime, cursorStart, totalDuration };
}

// ─── tag rendering ─────────────────────────────────────────────────────────────

function tagColor(tag, c) {
  switch (tag) {
    case "OK":   return c.ok;
    case "WARN": return c.warn;
    case "SYS":  return c.sys;
    default:     return c.textMuted;
  }
}

// ─── SVG reveal animation (SMIL) ───────────────────────────────────────────────
// Uses opacity 0→1 with a freeze fill. Works in GitHub's SVG renderer.
// Static fallback: initial opacity is set to 1 in a <noscript>-style approach,
// but since GitHub strips JS we instead set visibility="visible" and use
// begin= to control timing — if SMIL doesn't run, elements stay at their
// initial opacity. We set initial opacity="0" but fallback is handled by
// also rendering a static layer underneath.

function revealAnim(id, beginTime, totalDuration) {
  return `<animate attributeName="opacity" values="0;0;1;1" keyTimes="0;${(beginTime/totalDuration).toFixed(4)};${Math.min((beginTime/totalDuration + 0.001), 0.9999).toFixed(4)};1" dur="${t(totalDuration)}" fill="freeze" calcMode="discrete"/>`;
}

// ─── generate SVG ──────────────────────────────────────────────────────────────

function generateSVG(colorKey) {
  const c      = theme[colorKey];
  const h      = theme.hero;
  const font   = theme.font.mono;
  const id     = data.identity;
  const boot   = data.boot;

  const W = h.width;
  const H = h.height;
  const LH = h.lineHeight;
  const TW = h.terminalWidth;

  // Layout
  const HERO_NAME_Y  = 52;
  const REAL_NAME_Y  = 72;
  const TERM_X       = 20;
  const TERM_Y       = h.terminalY;    // top of terminal box
  const TERM_PAD_X   = 18;
  const TERM_PAD_Y   = 14;
  const TERM_INNER_X = TERM_X + TERM_PAD_X;
  const HEADER_H = 20; // terminal header bar height
  const TERM_CONTENT_Y = TERM_Y + HEADER_H + TERM_PAD_Y + LH; // y of first line inside

  const bootLines = boot.lines;
  const envLines  = boot.env;
  const timings   = buildTimings(bootLines, envLines, theme);
  const DUR       = timings.totalDuration;

  // Terminal height = header + prompt + boot lines + blank + env lines + blank + prompt
  const lineCount = 1 + bootLines.length + 1 + envLines.length + 1 + 1;
  const TERM_H    = HEADER_H + TERM_PAD_Y * 2 + lineCount * LH + 6;

  // scanline count
  const SCANLINE_COUNT = Math.floor(H / 3);

  // ── scanlines ───────────────────────────────────────────────
  const scanlines = Array.from({ length: SCANLINE_COUNT }, (_, i) =>
    `<line x1="0" y1="${i * 3}" x2="${W}" y2="${i * 3}" stroke="${c.scanline}" stroke-width="1"/>`
  ).join("\n    ");

  // ── boot lines SVG elements ─────────────────────────────────
  function bootLineSVG(line, index) {
    const y = TERM_CONTENT_Y + (1 + index) * LH; // +1 for command line
    const tagStr = `[ ${line.tag.padEnd(4)} ]`;
    const tColor = tagColor(line.tag, c);
    const anim   = revealAnim(`bl${index}`, timings.bootTimes[index], DUR);

    return `
    <g opacity="0">
      ${anim}
      <text x="${TERM_INNER_X}" y="${y}" fill="${tColor}" font-size="11" font-family="${font}">${escX(tagStr)}</text>
      <text x="${TERM_INNER_X + 64}" y="${y}" fill="${c.textPrimary}" font-size="11" font-family="${font}">${escX(line.text)}</text>
    </g>`;
  }

  // ── env lines ───────────────────────────────────────────────
  function envLineSVG(entry, index) {
    const y = TERM_CONTENT_Y + (1 + bootLines.length + 1 + index) * LH;
    const anim = revealAnim(`el${index}`, timings.envTimes[index], DUR);
    const keyStr = entry.key.padEnd(10);

    return `
    <g opacity="0">
      ${anim}
      <text x="${TERM_INNER_X}" y="${y}" fill="${c.textMuted}" font-size="11" font-family="${font}">${escX(keyStr)}</text>
      <text x="${TERM_INNER_X + 78}" y="${y}" fill="${c.accent}" font-size="11" font-family="${font}">${escX(":")}</text>
      <text x="${TERM_INNER_X + 88}" y="${y}" fill="${c.textPrimary}" font-size="11" font-family="${font}">${escX(entry.value)}</text>
    </g>`;
  }

  // command line (always visible but fades in)
  const CMD_Y = TERM_CONTENT_Y;
  const promptAnim = revealAnim("prompt0", timings.promptStart, DUR);
  const closingY  = TERM_CONTENT_Y + (1 + bootLines.length + 1 + envLines.length + 1) * LH;
  const closingAnim = revealAnim("closing", timings.closingPromptTime, DUR);

  // cursor blink
  const CURSOR_X = TERM_INNER_X + measureText(`${boot.prompt} `, 11);
  const cursorAnim = `
    <animate attributeName="opacity" values="0;0;1;1;0;0;1;1;0" keyTimes="0;${f(timings.cursorStart/DUR)};${f((timings.cursorStart+0.05)/DUR)};${f((timings.cursorStart+0.5)/DUR)};${f((timings.cursorStart+0.55)/DUR)};${f((timings.cursorStart+1.0)/DUR)};${f((timings.cursorStart+1.05)/DUR)};${f((timings.cursorStart+1.5)/DUR)};1" dur="${t(DUR)}" fill="freeze" calcMode="discrete"/>
    <animateTransform attributeName="transform" type="translate" values="0,0" dur="${t(DUR)}" fill="freeze"/>`;

  // ── static fallback layer (shown if SMIL doesn't execute) ───
  // rendered at low opacity so if SMIL works, the animated layer dominates
  // GitHub's SVG renderer DOES support SMIL, so this is a belt-and-suspenders approach
  const staticFallback = buildStaticFallback(
    c, font, TERM_X, TERM_Y, TERM_H, TW, TERM_INNER_X, TERM_CONTENT_Y,
    TERM_PAD_X, LH, boot, id, W, H
  );

  // ── terminal box decoration ──────────────────────────────────
  // Corner markers
  const corners = [
    `<text x="${TERM_X + 4}" y="${TERM_Y - 2}" fill="${c.border2}" font-size="10" font-family="${font}">┌</text>`,
    `<text x="${TERM_X + TW - 14}" y="${TERM_Y - 2}" fill="${c.border2}" font-size="10" font-family="${font}">┐</text>`,
    `<text x="${TERM_X + 4}" y="${TERM_Y + TERM_H + 8}" fill="${c.border2}" font-size="10" font-family="${font}">└</text>`,
    `<text x="${TERM_X + TW - 14}" y="${TERM_Y + TERM_H + 8}" fill="${c.border2}" font-size="10" font-family="${font}">┘</text>`,
  ].join("\n    ");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Wizz engineering terminal boot sequence">
  <title>WIZZ — Jithin Rishi — Engineering Lab</title>
  <desc>Animated terminal boot sequence for Wizz's GitHub profile. Shows system initialization, active projects, and current build status.</desc>

  <!-- Background -->
  <rect width="${W}" height="${H}" fill="${c.bg}"/>

  <!-- Static fallback layer — readable if animation doesn't run; animations will override at full opacity -->
  <g id="static-fallback" opacity="0.22">
    ${staticFallback}
  </g>

  <!-- Subtle scanlines -->
  <g opacity="1">
    ${scanlines}
  </g>

  <!-- Hero name — always visible, no animation needed -->
  <text x="${TERM_X}" y="${HERO_NAME_Y}" fill="${c.textPrimary}" font-size="42" font-family="${font}" font-weight="700" letter-spacing="-1">WIZZ</text>
  <text x="${TERM_X}" y="${REAL_NAME_Y}" fill="${c.textMuted}" font-size="12" font-family="${font}" letter-spacing="3">Jithin Rishi</text>

  <!-- Accent line under name -->
  <line x1="${TERM_X}" y1="${REAL_NAME_Y + 8}" x2="${TERM_X + 200}" y2="${REAL_NAME_Y + 8}" stroke="${c.accentDim}" stroke-width="1"/>

  <!-- Terminal box -->
  <rect x="${TERM_X}" y="${TERM_Y}" width="${TW}" height="${TERM_H}" fill="${c.surface}" rx="2" ry="2"/>
  <rect x="${TERM_X}" y="${TERM_Y}" width="${TW}" height="${TERM_H}" fill="none" stroke="${c.border}" stroke-width="1" rx="2" ry="2"/>

  <!-- Terminal header bar -->
  <rect x="${TERM_X}" y="${TERM_Y}" width="${TW}" height="20" fill="${c.surface2}" rx="2" ry="2"/>
  <rect x="${TERM_X}" y="${TERM_Y + 10}" width="${TW}" height="10" fill="${c.surface2}"/>
  <text x="${TERM_X + TERM_PAD_X}" y="${TERM_Y + 14}" fill="${c.textDim}" font-size="10" font-family="${font}">wizzlab — bash</text>
  <!-- Terminal window dots -->
  <circle cx="${TERM_X + TW - 50}" cy="${TERM_Y + 10}" r="4" fill="${c.border2}"/>
  <circle cx="${TERM_X + TW - 36}" cy="${TERM_Y + 10}" r="4" fill="${c.border2}"/>
  <circle cx="${TERM_X + TW - 22}" cy="${TERM_Y + 10}" r="4" fill="${c.accentDim}"/>

  <!-- Separator -->
  <line x1="${TERM_X}" y1="${TERM_Y + 20}" x2="${TERM_X + TW}" y2="${TERM_Y + 20}" stroke="${c.border}" stroke-width="1"/>

  <!-- === ANIMATED CONTENT === -->

  <!-- Command prompt line -->
  <g opacity="0">
    ${promptAnim}
    <text x="${TERM_INNER_X}" y="${CMD_Y}" fill="${c.accent}" font-size="11" font-family="${font}">${escX(boot.prompt)}</text>
    <text x="${TERM_INNER_X + measureText(boot.prompt + ' ', 11)}" y="${CMD_Y}" fill="${c.textPrimary}" font-size="11" font-family="${font}">${escX(boot.command)}</text>
  </g>

  <!-- Boot lines -->
  ${bootLines.map((line, i) => bootLineSVG(line, i)).join("")}

  <!-- Separator line between boot and env -->
  <g opacity="0">
    ${revealAnim("sep", timings.envTimes[0] - 0.1, DUR)}
    <line x1="${TERM_INNER_X}" y1="${TERM_CONTENT_Y + (1 + bootLines.length + 0.5) * LH}" x2="${TERM_INNER_X + TW - TERM_PAD_X * 2}" y2="${TERM_CONTENT_Y + (1 + bootLines.length + 0.5) * LH}" stroke="${c.border2}" stroke-width="1"/>
  </g>

  <!-- Env block -->
  ${envLines.map((entry, i) => envLineSVG(entry, i)).join("")}

  <!-- Separator before closing prompt -->
  <g opacity="0">
    ${revealAnim("sep2", timings.closingPromptTime - 0.1, DUR)}
    <line x1="${TERM_INNER_X}" y1="${TERM_CONTENT_Y + (1 + bootLines.length + 1 + envLines.length + 0.5) * LH}" x2="${TERM_INNER_X + TW - TERM_PAD_X * 2}" y2="${TERM_CONTENT_Y + (1 + bootLines.length + 1 + envLines.length + 0.5) * LH}" stroke="${c.border2}" stroke-width="1"/>
  </g>

  <!-- Closing prompt -->
  <g opacity="0">
    ${closingAnim}
    <text x="${TERM_INNER_X}" y="${closingY}" fill="${c.accent}" font-size="11" font-family="${font}">${escX(boot.prompt)}</text>
  </g>

  <!-- Blinking cursor -->
  <g>
    <rect x="${TERM_INNER_X + measureText(boot.prompt + ' ', 11)}" y="${closingY - 11}" width="7" height="13" fill="${c.cursor}" rx="1"/>
    ${cursorAnim}
  </g>

</svg>`;

  return svg;
}

// ─── static fallback build ─────────────────────────────────────────────────────

function buildStaticFallback(c, font, TERM_X, TERM_Y, TERM_H, TW, TERM_INNER_X, TERM_CONTENT_Y, TERM_PAD_X, LH, boot, id, W, H) {
  const lines = [
    `${boot.prompt} ${boot.command}`,
    ...boot.lines.map(l => `  [ ${l.tag.padEnd(4)} ] ${l.text}`),
    "",
    ...boot.env.map(e => `  ${e.key.padEnd(10)}: ${e.value}`),
    "",
    `${boot.prompt} _`,
  ];

  return lines.map((line, i) => {
    const y = TERM_CONTENT_Y + i * LH;
    return `<text x="${TERM_INNER_X}" y="${y}" fill="${c.textPrimary}" font-size="11" font-family="${font}">${escX(line)}</text>`;
  }).join("\n    ");
}

// ─── helpers ───────────────────────────────────────────────────────────────────

function escX(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function f(n) {
  return Math.max(0, Math.min(1, n)).toFixed(4);
}

// Approximate monospace text width at given font-size (11px ≈ 6.6px/char)
function measureText(str, size) {
  return Math.round(str.length * (size * 0.601));
}

// ─── write output ──────────────────────────────────────────────────────────────

["dark", "light"].forEach(colorKey => {
  const svg     = generateSVG(colorKey);
  const outPath = path.join(OUT_DIR, `${colorKey}.svg`);
  fs.writeFileSync(outPath, svg, "utf8");
  console.log(`✓ wrote ${outPath}`);
});

console.log("Done.");

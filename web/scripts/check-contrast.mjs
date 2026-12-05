#!/usr/bin/env node
/** WCAG contrast verification for the TurnUp design tokens. */
function lum(hex) {
  const c = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const f = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const T = {
  cream: "#FFF7ED", surface: "#FFFFFF",
  accent: "#EA7137", accentStrong: "#C2551F", accentDeep: "#A8430F",
  ink: "#292929", inkMuted: "#71665D",
  success: "#25845B", successStrong: "#1D6C49",
  warning: "#B7791F", warningStrong: "#8F5D13",
  error: "#C74646",
  errorStrong: "#B03A3A",
  errorSoft: "#FBE5E5",
};

const checks = [
  // [fg, bg, min, description]
  [T.ink, T.cream, 4.5, "body text on cream"],
  [T.ink, T.surface, 4.5, "body text on white"],
  [T.inkMuted, T.cream, 4.5, "muted text on cream"],
  [T.inkMuted, T.surface, 4.5, "muted text on white"],
  ["#FFFFFF", T.accentStrong, 4.5, "button text on primary"],
  ["#FFFFFF", "#A93A3A", 4.5, "button text on destructive hover"],
  ["#FFFFFF", T.error, 4.5, "button text on destructive"],
  [T.accentDeep, T.cream, 4.5, "accent link text on cream"],
  [T.accentDeep, T.surface, 4.5, "accent link text on white"],
  [T.accentDeep, "#FBEADD", 4.5, "accent badge text on accent-soft"],
  [T.successStrong, "#E2F2EB", 4.5, "success badge text on success-soft"],
  [T.warningStrong, "#FBF0DC", 4.5, "warning badge text on warning-soft"],
  [T.errorStrong, T.errorSoft, 4.5, "error badge text on error-soft"],
  [T.errorStrong, T.cream, 4.5, "error strong text on cream"],
  [T.successStrong, T.cream, 4.5, "success strong text on cream"],
  [T.warningStrong, T.cream, 4.5, "warning strong text on cream"],
  [T.error, T.cream, 4.5, "error text on cream"],
  [T.error, T.surface, 4.5, "error text on white"],
  // Non-text (UI components / large text): 3.0 minimum
  [T.accent, T.surface, 3.0, "accent UI elements / large display text on white"],
  [T.accentStrong, T.cream, 3.0, "accent-strong UI elements (focus ring) on cream"],
  [T.accentStrong, T.surface, 3.0, "accent-strong UI elements (focus ring) on white"],
];

let fail = 0;
for (const [fg, bg, min, desc] of checks) {
  const c = contrast(fg, bg);
  const ok = c >= min;
  if (!ok) fail++;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${c.toFixed(2).padStart(5)}  >= ${min.toFixed(1)}  ${desc}  (${fg} on ${bg})`,
  );
}
process.exit(fail ? 1 : 0);

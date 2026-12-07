/**
 * Visual themes. The stylesheets are written in the original light palette; at build time
 * a Vite plugin (see vite.config.ts) rewrites every color literal to `var(--c-<hex>, <hex>)`
 * and emits one block of variables per theme, computed here from the light color in OKLCH.
 * Keeping the math in one place means new CSS colors pick up every theme automatically.
 */

export type ThemeId = 'system' | 'light' | 'parchment' | 'dark' | 'midnight';

export interface ThemeOption { id: ThemeId; name: string; description: string; swatch: [string, string, string] }

export const THEMES: ThemeOption[] = [
  { id: 'system', name: 'Match system', description: 'Light or dark, following your computer', swatch: ['#faf9f5', '#1d2420', '#294d40'] },
  { id: 'light', name: 'Sage', description: 'The original light theme', swatch: ['#faf9f5', '#f1f3ed', '#294d40'] },
  { id: 'parchment', name: 'Parchment', description: 'Warm, paper-toned light', swatch: ['#faf5ea', '#f3ead8', '#5a4a2c'] },
  { id: 'dark', name: 'Evergreen night', description: 'Dark, with the familiar greens', swatch: ['#1d2420', '#252e29', '#9ec4a9'] },
  { id: 'midnight', name: 'Midnight', description: 'Deep blue dark, easy on the eyes', swatch: ['#191d27', '#212634', '#a7b6e3'] },
];

/** Themes whose page is dark: these set `color-scheme: dark` for scrollbars and form controls. */
export const DARK_THEMES: ReadonlySet<ThemeId> = new Set(['dark', 'midnight']);
export const STORAGE_KEY = 'loredna.theme';
export const THEME_CHANGED = 'loredna:theme-changed';

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some(theme => theme.id === value);
}

// ---------- Color math (sRGB <-> OKLCH) ----------

interface Rgba { r: number; g: number; b: number; a: number }

export function parseHex(hex: string): Rgba | null {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex.trim());
  if (!m) return null;
  let digits = m[1];
  if (digits.length <= 4) digits = [...digits].map(d => d + d).join('');
  const n = (i: number) => parseInt(digits.slice(i, i + 2), 16) / 255;
  return { r: n(0), g: n(2), b: n(4), a: digits.length === 8 ? n(6) : 1 };
}

const toLinear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const fromLinear = (c: number) => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

export function toOklch({ r, g, b }: Rgba) {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), H: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 };
}

function oklchToRgb(L: number, C: number, H: number) {
  const A = C * Math.cos(H * Math.PI / 180), B = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(fromLinear);
}

/** Converts back to sRGB hex, reducing chroma until the color fits the sRGB gamut. */
function oklchToHex(L: number, C: number, H: number, a: number) {
  L = Math.min(1, Math.max(0, L));
  let rgb = oklchToRgb(L, C, H);
  for (let i = 0; i < 24 && rgb.some(c => c < -0.001 || c > 1.001); i++) { C *= 0.9; rgb = oklchToRgb(L, C, H); }
  const byte = (c: number) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0');
  return `#${rgb.map(byte).join('')}${a < 1 ? byte(a) : ''}`;
}

/** Moves hue toward a target by `amount` (0–1) along the shorter arc. */
function shiftHue(h: number, target: number, amount: number) {
  const delta = ((target - h + 540) % 360) - 180;
  return (h + delta * amount + 360) % 360;
}

// ---------- Theme transforms ----------

/** Dark themes flip lightness: the near-white page becomes ~0.21 and the dark text ~0.88. */
function darkLightness(L: number) {
  return Math.min(0.95, 0.2 + (1 - L) * 1.02);
}

const transforms: Record<Exclude<ThemeId, 'system' | 'light'>, (L: number, C: number, H: number) => [number, number, number]> = {
  parchment: (L, C, H) => [L - 0.008, C + (L > 0.85 ? 0.012 : 0.008), shiftHue(H, 80, C < 0.06 ? 0.85 : 0.45)],
  dark: (L, C, H) => {
    const L2 = darkLightness(L);
    // Pale tints turn into deep surfaces: keep a little of their hue, not their full chroma.
    return [L2, L > 0.8 ? C * 0.75 : C * 0.9, H];
  },
  midnight: (L, C, H) => {
    const L2 = darkLightness(L) - 0.01;
    const neutral = C < 0.07; // the app's grey-greens become cool slate; real accents keep their hue
    return [L2, neutral ? Math.max(C * 0.9, 0.022) : C * 0.85, neutral ? shiftHue(H, 268, 0.9) : H];
  },
};

/** The color a light-palette hex becomes in a theme (the hex itself for Sage). */
export function themeColor(hex: string, theme: Exclude<ThemeId, 'system'>): string {
  const rgba = parseHex(hex);
  if (!rgba || theme === 'light') return hex;
  const { L, C, H } = toOklch(rgba);
  // Translucent dark colors are scrims and soft shadows; inverting them would make a light haze.
  if (rgba.a < 1 && L < 0.5 && DARK_THEMES.has(theme)) {
    const [, C2, H2] = transforms[theme](L, C, H);
    return oklchToHex(Math.min(L, 0.2), C2, H2, Math.min(1, rgba.a * 1.6));
  }
  const [L2, C2, H2] = transforms[theme](L, C, H);
  return oklchToHex(L2, C2, H2, rgba.a);
}

// ---------- CSS rewriting (used by the Vite plugin) ----------

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const NAMED: Record<string, string> = { white: '#ffffff', black: '#000000' };
/** Shadows stay as written: a pale "shadow" in a dark theme would glow. */
const SKIP_PROPS = /^(box-shadow|text-shadow|filter)$/i;

export const varName = (hex: string) => `--c-${hex.slice(1).toLowerCase()}`;

/**
 * Rewrites color literals in declarations to theme variables and returns the colors found.
 * Data URIs (like the select arrow) and shadows are left alone.
 */
export function rewriteCss(css: string): { code: string; colors: Set<string> } {
  const colors = new Set<string>();
  const code = css.replace(/([{;]\s*)(-?-?[a-zA-Z][a-zA-Z0-9-]*)(\s*:\s*)([^;{}]+)/g, (whole, lead: string, prop: string, colon: string, value: string) => {
    if (SKIP_PROPS.test(prop) || value.includes('url(')) return whole;
    let next = value.replace(HEX, hex => { colors.add(hex.toLowerCase()); return `var(${varName(hex)},${hex})`; });
    if (/^(color|background|background-color|border(-[a-z]+)*-color|border(-[a-z]+)?|outline(-color)?|fill|stroke|caret-color|text-decoration-color|column-rule-color)$/i.test(prop)) {
      next = next.replace(/\b(white|black)\b/gi, word => { const hex = NAMED[word.toLowerCase()]; colors.add(hex); return `var(${varName(hex)},${hex})`; });
    }
    return lead + prop + colon + next;
  });
  return { code, colors };
}

/** The variable blocks for every theme, for a set of light-palette colors. */
export function themeVariablesCss(colors: Iterable<string>): string {
  const list = [...new Set([...colors].map(c => c.toLowerCase()))].sort();
  const block = (theme: Exclude<ThemeId, 'system' | 'light'>) => list.map(hex => `${varName(hex)}:${themeColor(hex, theme)}`).join(';');
  const dark = block('dark');
  return [
    `:root[data-theme=parchment]{${block('parchment')}}`,
    `:root[data-theme=dark]{color-scheme:dark;${dark}}`,
    `:root[data-theme=midnight]{color-scheme:dark;${block('midnight')}}`,
    `@media (prefers-color-scheme:dark){:root[data-theme=system]{color-scheme:dark;${dark}}}`,
  ].join('\n');
}

// ---------- Applying a theme in the browser ----------

export function readTheme(): ThemeId {
  try { const stored = localStorage.getItem(STORAGE_KEY); return isThemeId(stored) ? stored : 'light'; } catch { return 'light'; }
}

const META_COLORS: Record<Exclude<ThemeId, 'system'>, string> = { light: '#203d35', parchment: '#4a3d24', dark: '#1d2420', midnight: '#191d27' };

export function applyTheme(theme: ThemeId) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const resolved = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[resolved]);
}

export function saveTheme(theme: ThemeId) {
  try { localStorage.setItem(STORAGE_KEY, theme); } catch { /* A preference only. */ }
  applyTheme(theme);
  window.dispatchEvent(new Event(THEME_CHANGED));
}

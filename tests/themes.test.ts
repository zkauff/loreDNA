import { describe, expect, it } from 'vitest';
import { parseHex, rewriteCss, themeColor, themeVariablesCss, toOklch } from '../src/lib/themes';

const lightness = (hex: string) => toOklch(parseHex(hex)!).L;

describe('rewriteCss', () => {
  it('turns color literals into theme variables with the original as fallback', () => {
    const { code, colors } = rewriteCss('.a{color:#2C3631;border:1px solid #dde2d7}.b{background:white}');
    expect(code).toBe('.a{color:var(--c-2c3631,#2C3631);border:1px solid var(--c-dde2d7,#dde2d7)}.b{background:var(--c-ffffff,#ffffff)}');
    expect([...colors]).toEqual(['#2c3631', '#dde2d7', '#ffffff']);
  });

  it('themes custom properties but leaves shadows and data URIs alone', () => {
    const css = ':root{--paper:#fdfcf8}.a{box-shadow:0 1px 2px #213b2915}.b{background-image:url("data:image/svg+xml,%23636f65")}';
    const { code } = rewriteCss(css);
    expect(code).toContain('--paper:var(--c-fdfcf8,#fdfcf8)');
    expect(code).toContain('box-shadow:0 1px 2px #213b2915');
    expect(code).toContain('%23636f65');
  });

  it('does not touch selectors', () => {
    expect(rewriteCss('a:hover{color:#fff}').code).toBe('a:hover{color:var(--c-fff,#fff)}');
  });
});

describe('themeColor', () => {
  it('keeps Sage identical to the source palette', () => {
    expect(themeColor('#faf9f5', 'light')).toBe('#faf9f5');
  });

  it('flips page and text lightness in dark themes, keeping them readable', () => {
    for (const theme of ['dark', 'midnight'] as const) {
      const page = themeColor('#faf9f5', theme);
      const text = themeColor('#2c3631', theme);
      expect(lightness(page)).toBeLessThan(0.3);
      expect(lightness(text)).toBeGreaterThan(0.8);
    }
  });

  it('keeps translucent dark scrims dark and keeps alpha', () => {
    const scrim = themeColor('#162c2465', 'dark');
    expect(scrim).toHaveLength(9);
    expect(lightness(scrim.slice(0, 7))).toBeLessThan(0.3);
  });

  it('keeps parchment light and warm', () => {
    const page = parseHex(themeColor('#faf9f5', 'parchment'))!;
    expect(lightness(themeColor('#faf9f5', 'parchment'))).toBeGreaterThan(0.9);
    expect(page.r).toBeGreaterThan(page.b);
  });
});

it('emits a variable block for every theme', () => {
  const css = themeVariablesCss(['#faf9f5']);
  for (const selector of [':root[data-theme=parchment]', ':root[data-theme=dark]', ':root[data-theme=midnight]', '(prefers-color-scheme:dark)']) expect(css).toContain(selector);
  expect(css).toContain('--c-faf9f5:');
});

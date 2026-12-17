import { describe, it, expect } from 'vitest';
import {
  parseCssColor,
  compositeOver,
  computeContrastRatio,
  resolveEffectiveBackground,
} from '../../src/core/contrast';
import { createTestDomEnv } from '../helpers/mock-env';

function parseHtmlDocument(bodyHtml: string): Document {
  return new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head></head><body>${bodyHtml}</body></html>`,
    'text/html'
  );
}

describe('parseCssColor', () => {
  it('parses transparent keyword', () => {
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor('  TRANSPARENT  ')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });

  it('parses #RGB, #RRGGBB, #RGBA, and #RRGGBBAA hex formats case-insensitively', () => {
    expect(parseCssColor('#000')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseCssColor('#FFF')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('#777')).toEqual({ r: 119, g: 119, b: 119, a: 1 });
    expect(parseCssColor('#f0a')).toEqual({ r: 255, g: 0, b: 170, a: 1 });
    expect(parseCssColor('#E8EFF7')).toEqual({ r: 232, g: 239, b: 247, a: 1 });
    expect(parseCssColor('#595959')).toEqual({ r: 89, g: 89, b: 89, a: 1 });

    const shortRgba = parseCssColor('#f008');
    expect(shortRgba).not.toBeNull();
    if (!shortRgba) throw new Error('Expected #f008 to parse');
    expect(shortRgba.r).toBe(255);
    expect(shortRgba.g).toBe(0);
    expect(shortRgba.b).toBe(0);
    expect(shortRgba.a).toBeCloseTo(136 / 255, 2);

    const longRgba = parseCssColor('#11223380');
    expect(longRgba).not.toBeNull();
    if (!longRgba) throw new Error('Expected #11223380 to parse');
    expect(longRgba.r).toBe(17);
    expect(longRgba.g).toBe(34);
    expect(longRgba.b).toBe(51);
    expect(longRgba.a).toBeCloseTo(128 / 255, 2);
  });

  it('parses rgb(), rgba(), and CSS Color 4 space-separated rgb(r g b / a)', () => {
    expect(parseCssColor('rgb(232, 239, 247)')).toEqual({ r: 232, g: 239, b: 247, a: 1 });
    expect(parseCssColor('rgba(0, 0, 0, 0)')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor('rgba(12, 34, 56, 0.5)')).toEqual({ r: 12, g: 34, b: 56, a: 0.5 });
    expect(parseCssColor('rgb(100 150 200 / 0.25)')).toEqual({
      r: 100,
      g: 150,
      b: 200,
      a: 0.25,
    });
  });

  it('parses named CSS colors case-insensitively and returns null for invalid input', () => {
    expect(parseCssColor('white')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('BLACK')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseCssColor('gray')).toEqual({ r: 128, g: 128, b: 128, a: 1 });
    expect(parseCssColor('Grey')).toEqual({ r: 128, g: 128, b: 128, a: 1 });
    expect(parseCssColor('red')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseCssColor('navy')).toEqual({ r: 0, g: 0, b: 128, a: 1 });
    expect(parseCssColor('')).toBeNull();
    expect(parseCssColor('#12345')).toBeNull();
    expect(parseCssColor('notacolor')).toBeNull();
  });
});

describe('computeContrastRatio and compositeOver', () => {
  it('computes WCAG 2.1 contrast ratios for reference pairs', () => {
    const black = { r: 0, g: 0, b: 0 };
    const white = { r: 255, g: 255, b: 255 };
    const gray777 = { r: 119, g: 119, b: 119 };
    const gray595959 = { r: 89, g: 89, b: 89 };

    expect(computeContrastRatio(black, white)).toBeCloseTo(21.0, 2);
    expect(computeContrastRatio(white, black)).toBeCloseTo(21.0, 2);
    expect(computeContrastRatio(white, white)).toBeCloseTo(1.0, 2);

    const gray777Ratio = computeContrastRatio(gray777, white);
    expect(gray777Ratio).toBeCloseTo(4.48, 2);
    expect(gray777Ratio).toBeLessThan(4.5);

    const gray595959Ratio = computeContrastRatio(gray595959, white);
    expect(gray595959Ratio).toBeCloseTo(7.0, 2);
    expect(gray595959Ratio).toBeGreaterThanOrEqual(7.0);
  });

  it('composites translucent foreground over opaque background before computing contrast', () => {
    const white = { r: 255, g: 255, b: 255 };
    const translucentBlack = { r: 0, g: 0, b: 0, a: 0.4 };
    const composited = compositeOver(translucentBlack, white);

    expect(composited.r).toBeCloseTo(153, 0);
    expect(composited.g).toBeCloseTo(153, 0);
    expect(composited.b).toBeCloseTo(153, 0);

    const ratio = computeContrastRatio(composited, white);
    expect(ratio).toBeCloseTo(2.85, 1);
    expect(ratio).toBeLessThan(4.5);
  });
});

describe('resolveEffectiveBackground', () => {
  it('resolves transparent child inside colored table cell to the cell background color', () => {
    const doc = parseHtmlDocument(
      '<table><tbody><tr><td style="background-color: rgb(232, 239, 247)"><span>Label</span></td></tr></tbody></table>'
    );
    const span = doc.querySelector('span');
    if (!span) throw new Error('Expected span element');

    const env = createTestDomEnv();
    expect(resolveEffectiveBackground(span, env)).toEqual({ r: 232, g: 239, b: 247 });
  });

  it('composites translucent ancestor layers bottom-up over an opaque ancestor', () => {
    const doc = parseHtmlDocument(
      '<div id="outer"><div id="mid"><span id="inner">Text</span></div></div>'
    );
    const outer = doc.getElementById('outer');
    const mid = doc.getElementById('mid');
    const inner = doc.getElementById('inner');
    if (!outer || !mid || !inner) throw new Error('Expected nested elements');

    const env = createTestDomEnv();
    env.styles.set(outer, { backgroundColor: 'rgb(255, 255, 255)' });
    env.styles.set(mid, { backgroundColor: 'rgba(0, 0, 0, 0.2)' });
    env.styles.set(inner, { backgroundColor: 'rgba(0, 0, 0, 0)' });

    const resolved = resolveEffectiveBackground(inner, env);
    expect(resolved.r).toBeCloseTo(204, 0);
    expect(resolved.g).toBeCloseTo(204, 0);
    expect(resolved.b).toBeCloseTo(204, 0);
  });

  it('falls back to white when the entire ancestor chain is transparent', () => {
    const doc = parseHtmlDocument('<div><span>Orphan background</span></div>');
    const span = doc.querySelector('span');
    if (!span) throw new Error('Expected span element');

    const env = createTestDomEnv();
    expect(resolveEffectiveBackground(span, env)).toEqual({ r: 255, g: 255, b: 255 });
  });
});

import type { DomEnv } from './env';
import { createBrowserDomEnv } from './env';

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED_COLORS: Record<string, { r: number; g: number; b: number }> = {
  black: { r: 0, g: 0, b: 0 },
  white: { r: 255, g: 255, b: 255 },
  red: { r: 255, g: 0, b: 0 },
  green: { r: 0, g: 128, b: 0 },
  blue: { r: 0, g: 0, b: 255 },
  gray: { r: 128, g: 128, b: 128 },
  grey: { r: 128, g: 128, b: 128 },
  silver: { r: 192, g: 192, b: 192 },
  yellow: { r: 255, g: 255, b: 0 },
  navy: { r: 0, g: 0, b: 128 },
  maroon: { r: 128, g: 0, b: 0 },
  purple: { r: 128, g: 0, b: 128 },
  teal: { r: 0, g: 128, b: 128 },
  orange: { r: 255, g: 165, b: 0 },
  lime: { r: 0, g: 255, b: 0 },
  aqua: { r: 0, g: 255, b: 255 },
  cyan: { r: 0, g: 255, b: 255 },
  fuchsia: { r: 255, g: 0, b: 255 },
  magenta: { r: 255, g: 0, b: 255 },
  olive: { r: 128, g: 128, b: 0 },
};

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const RGB_FUNC_RE = /^rgba?\(([^)]+)\)$/;
const NUMBER_OR_PERCENT_RE = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(%?)$/;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseHexColor(normalized: string): RgbaColor | null {
  const match = HEX_COLOR_RE.exec(normalized);
  if (!match) {
    return null;
  }
  const hex = match[1];
  if (hex.length === 3 || hex.length === 4) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
    return { r, g, b, a };
  }
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

function parseScaledNumber(token: string, max: number): number | null {
  const match = NUMBER_OR_PERCENT_RE.exec(token);
  if (!match) {
    return null;
  }
  const numeric = Number(match[1]);
  if (!Number.isFinite(numeric)) {
    return null;
  }
  const scaled = match[2] === '%' ? (numeric / 100) * max : numeric;
  return clamp(scaled, 0, max);
}

function buildRgba(
  rToken: string,
  gToken: string,
  bToken: string,
  aToken?: string
): RgbaColor | null {
  const r = parseScaledNumber(rToken, 255);
  const g = parseScaledNumber(gToken, 255);
  const b = parseScaledNumber(bToken, 255);
  const a = aToken !== undefined ? parseScaledNumber(aToken, 1) : 1;
  if (r === null || g === null || b === null || a === null) {
    return null;
  }
  return { r, g, b, a };
}

function parseRgbFunction(normalized: string): RgbaColor | null {
  const match = RGB_FUNC_RE.exec(normalized);
  if (!match) {
    return null;
  }
  const inner = match[1].trim();
  if (inner.includes(',')) {
    const parts = inner.split(',').map((part) => part.trim());
    if (parts.length !== 3 && parts.length !== 4) {
      return null;
    }
    return buildRgba(
      parts[0],
      parts[1],
      parts[2],
      parts.length === 4 ? parts[3] : undefined
    );
  }

  const slashParts = inner.split('/');
  if (slashParts.length > 2) {
    return null;
  }
  const channels = slashParts[0].trim().split(/\s+/);
  if (channels.length !== 3) {
    return null;
  }
  const alphaToken = slashParts.length === 2 ? slashParts[1].trim() : undefined;
  return buildRgba(channels[0], channels[1], channels[2], alphaToken);
}

export function parseCssColor(raw: string): RgbaColor | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === '') {
    return null;
  }
  if (normalized === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  if (normalized.startsWith('#')) {
    return parseHexColor(normalized);
  }
  if (normalized.startsWith('rgb')) {
    return parseRgbFunction(normalized);
  }
  const named = NAMED_COLORS[normalized];
  if (named) {
    return { r: named.r, g: named.g, b: named.b, a: 1 };
  }
  return null;
}

export function compositeOver(
  fg: RgbaColor,
  bg: { r: number; g: number; b: number }
): { r: number; g: number; b: number } {
  const alpha = clamp(fg.a, 0, 1);
  const invAlpha = 1 - alpha;
  return {
    r: fg.r * alpha + bg.r * invAlpha,
    g: fg.g * alpha + bg.g * invAlpha,
    b: fg.b * alpha + bg.b * invAlpha,
  };
}

function linearizeChannel(channel8Bit: number): number {
  const s = clamp(channel8Bit, 0, 255) / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function computeRelativeLuminance(color: { r: number; g: number; b: number }): number {
  const r = linearizeChannel(color.r);
  const g = linearizeChannel(color.g);
  const b = linearizeChannel(color.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function computeContrastRatio(
  fg: { r: number; g: number; b: number },
  bg: { r: number; g: number; b: number }
): number {
  const lum1 = computeRelativeLuminance(fg);
  const lum2 = computeRelativeLuminance(bg);
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function resolveEffectiveBackground(
  el: Element,
  env?: DomEnv
): { r: number; g: number; b: number } {
  const resolvedEnv =
    env ?? createBrowserDomEnv(el.ownerDocument?.defaultView ?? window);
  const translucentLayers: RgbaColor[] = [];
  let base: { r: number; g: number; b: number } = { r: 255, g: 255, b: 255 };

  let current: Element | null = el;
  while (current !== null) {
    const parsed = parseCssColor(resolvedEnv.getStyle(current).backgroundColor);
    if (parsed !== null) {
      if (parsed.a >= 1) {
        base = { r: parsed.r, g: parsed.g, b: parsed.b };
        break;
      }
      if (parsed.a > 0) {
        translucentLayers.push(parsed);
      }
    }
    current = current.parentElement;
  }

  let effective = base;
  for (let i = translucentLayers.length - 1; i >= 0; i--) {
    effective = compositeOver(translucentLayers[i], effective);
  }
  return effective;
}

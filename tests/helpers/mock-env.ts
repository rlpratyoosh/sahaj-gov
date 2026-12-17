import type { DomEnv, RectLike, StyleLike } from '../../src/core/env';

export interface TestDomEnvOverrides {
  rects?: Map<Element, Partial<RectLike>>;
  styles?: Map<Element, Partial<StyleLike>>;
  viewport?: { width: number; height: number };
  defaultControlRect?: Partial<RectLike>;
  defaultLabelRect?: Partial<RectLike>;
}

export interface TestDomEnv extends DomEnv {
  rects: Map<Element, Partial<RectLike>>;
  styles: Map<Element, Partial<StyleLike>>;
}

const DEFAULT_CONTROL_RECT: RectLike = {
  top: 0,
  left: 0,
  right: 160,
  bottom: 48,
  width: 160,
  height: 48,
};

const DEFAULT_LABEL_RECT: RectLike = {
  top: 0,
  left: 0,
  right: 120,
  bottom: 20,
  width: 120,
  height: 20,
};

const DEFAULT_STYLE: StyleLike = {
  display: 'block',
  visibility: 'visible',
  opacity: '1',
  color: 'rgb(0, 0, 0)',
  backgroundColor: 'rgba(0, 0, 0, 0)',
  fontSize: '16px',
  fontWeight: '400',
};

const DEFAULT_VIEWPORT = {
  width: 1280,
  height: 800,
};

function isControlElement(el: Element): boolean {
  const tagName = el.tagName.toUpperCase();
  if (
    tagName === 'INPUT' ||
    tagName === 'SELECT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'BUTTON'
  ) {
    return true;
  }
  return tagName === 'A' && el.hasAttribute('href');
}

function mergeRect(base: RectLike, patch?: Partial<RectLike>): RectLike {
  if (!patch) {
    return { ...base };
  }
  const top = patch.top ?? base.top;
  const left = patch.left ?? base.left;
  const width =
    patch.width !== undefined
      ? patch.width
      : patch.right !== undefined
        ? Math.max(0, patch.right - left)
        : base.width;
  const height =
    patch.height !== undefined
      ? patch.height
      : patch.bottom !== undefined
        ? Math.max(0, patch.bottom - top)
        : base.height;
  const right = patch.right ?? left + width;
  const bottom = patch.bottom ?? top + height;
  return { top, left, right, bottom, width, height };
}

export function createTestDomEnv(overrides?: TestDomEnvOverrides): TestDomEnv {
  const rects = overrides?.rects ?? new Map<Element, Partial<RectLike>>();
  const styles = overrides?.styles ?? new Map<Element, Partial<StyleLike>>();
  const controlBaseRect = mergeRect(DEFAULT_CONTROL_RECT, overrides?.defaultControlRect);
  const labelBaseRect = mergeRect(DEFAULT_LABEL_RECT, overrides?.defaultLabelRect);
  const viewport = {
    width: overrides?.viewport?.width ?? DEFAULT_VIEWPORT.width,
    height: overrides?.viewport?.height ?? DEFAULT_VIEWPORT.height,
  };

  return {
    rects,
    styles,
    getRect(el: Element): RectLike {
      const baseRect = isControlElement(el) ? controlBaseRect : labelBaseRect;
      return mergeRect(baseRect, rects.get(el));
    },
    getStyle(el: Element): StyleLike {
      const styleOverride = styles.get(el);
      const inlineStyle = 'style' in el ? (el as HTMLElement).style : undefined;
      return {
        display: styleOverride?.display || inlineStyle?.display || DEFAULT_STYLE.display,
        visibility:
          styleOverride?.visibility || inlineStyle?.visibility || DEFAULT_STYLE.visibility,
        opacity: styleOverride?.opacity || inlineStyle?.opacity || DEFAULT_STYLE.opacity,
        color: styleOverride?.color || inlineStyle?.color || DEFAULT_STYLE.color,
        backgroundColor:
          styleOverride?.backgroundColor ||
          inlineStyle?.backgroundColor ||
          DEFAULT_STYLE.backgroundColor,
        fontSize: styleOverride?.fontSize || inlineStyle?.fontSize || DEFAULT_STYLE.fontSize,
        fontWeight:
          styleOverride?.fontWeight || inlineStyle?.fontWeight || DEFAULT_STYLE.fontWeight,
      };
    },
    getViewport(): { width: number; height: number } {
      return { ...viewport };
    },
  };
}

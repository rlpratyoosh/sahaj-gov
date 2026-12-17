export interface RectLike {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface StyleLike {
  display: string;
  visibility: string;
  opacity: string;
  color: string;
  backgroundColor: string;
  fontSize: string;
  fontWeight: string;
}

export interface DomEnv {
  getRect(el: Element): RectLike;
  getStyle(el: Element): StyleLike;
  getViewport(): { width: number; height: number };
}

export function createBrowserDomEnv(win: Window): DomEnv {
  return {
    getRect(el: Element): RectLike {
      const rect = el.getBoundingClientRect();
      return {
        top: rect.top,
        left: rect.left,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    },
    getStyle(el: Element): StyleLike {
      // Resolve computed styles from the element's owning frame when crossing iframe boundaries.
      const owningWin =
        win.document && el.ownerDocument && el.ownerDocument !== win.document
          ? (el.ownerDocument.defaultView ?? win)
          : win;
      const style = owningWin.getComputedStyle(el);
      return {
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        color: style.color,
        backgroundColor: style.backgroundColor,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
      };
    },
    getViewport(): { width: number; height: number } {
      const docEl = win.document?.documentElement;
      return {
        width: win.innerWidth ?? docEl?.clientWidth ?? 0,
        height: win.innerHeight ?? docEl?.clientHeight ?? 0,
      };
    },
  };
}

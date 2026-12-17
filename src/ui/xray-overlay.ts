import type { AuditViolation, ViolationType } from '../core/types';

interface OverlayItem {
  violation: AuditViolation;
  boxEl: HTMLDivElement;
  pillEl: HTMLSpanElement;
}

const XRAY_OVERLAY_STYLES = `
:host {
  all: initial;
}

.xray-container {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483646;
  overflow: hidden;
}

.xray-boxes-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
}

.xray-box {
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  pointer-events: none;
  border-radius: 3px;
  will-change: transform;
}

.xray-box--critical {
  border: 2px solid #DC2626;
  background-color: rgba(220, 38, 38, 0.08);
}

.xray-box--major {
  border: 2px solid #D97706;
  background-color: rgba(217, 119, 6, 0.08);
}

.xray-box--minor {
  border: 2px solid #2563EB;
  background-color: rgba(37, 99, 235, 0.08);
}

.xray-pill {
  position: absolute;
  top: -1px;
  left: -2px;
  transform: translateY(-100%);
  font-family: "Noto Sans Gujarati", "Noto Sans Devanagari", "Noto Sans", system-ui, sans-serif;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.2;
  padding: 2px 5px;
  border-radius: 3px 3px 0 0;
  white-space: nowrap;
  letter-spacing: 0.02em;
}

.xray-pill[data-inside="true"] {
  top: 0;
  left: 0;
  transform: none;
  border-radius: 0 0 3px 0;
}

.xray-box--critical .xray-pill {
  background-color: #DC2626;
  color: #FFFFFF;
}

.xray-box--major .xray-pill {
  background-color: #D97706;
  color: #111827;
}

.xray-box--minor .xray-pill {
  background-color: #2563EB;
  color: #FFFFFF;
}

.xray-focus-box {
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  pointer-events: none;
  border: 3px solid #FACC15;
  outline: 2px solid #0F172A;
  box-shadow: 0 0 0 5px rgba(250, 204, 21, 0.45);
  background-color: rgba(250, 204, 21, 0.14);
  border-radius: 4px;
  z-index: 2;
  will-change: transform;
  display: none;
}
`;

const DEFAULT_LABELS: Record<ViolationType, string> = {
  ORPHANED_INPUT: 'ORPHAN',
  MICRO_TOUCH_TARGET: 'SMALL',
  TABLE_LAYOUT_SOUP: 'TABLE',
  CONTRAST_FAILURE: 'CONTRAST',
  TAB_ORDER_TRAP: 'TAB TRAP',
  BUREAUCRATIC_JARGON: 'JARGON',
  COGNITIVE_OVERLOAD: 'OVERLOAD',
};

function formatViolationPillLabel(violation: AuditViolation): string {
  if (violation.type === 'ORPHANED_INPUT') {
    return 'ORPHAN';
  }
  if (violation.type === 'BUREAUCRATIC_JARGON') {
    return 'JARGON';
  }
  if (violation.metric && violation.metric.trim().length > 0) {
    return violation.type === 'TABLE_LAYOUT_SOUP'
      ? `TABLE ${violation.metric}`
      : violation.metric;
  }
  return DEFAULT_LABELS[violation.type];
}

export class XRayOverlay {
  private readonly targetDoc: Document;
  private readonly targetWin: Window | null;
  private hostEl: HTMLDivElement | null = null;
  private containerEl: HTMLDivElement | null = null;
  private boxesLayerEl: HTMLDivElement | null = null;
  private focusBoxEl: HTMLDivElement | null = null;
  private items: OverlayItem[] = [];
  private focusedElement: Element | null = null;
  private visible = true;
  private destroyed = false;
  private listenersAttached = false;
  private rafId: number | null = null;
  private rafFallbackTimerId: ReturnType<typeof setTimeout> | null = null;
  private focusTimerId: ReturnType<typeof setTimeout> | null = null;

  private readonly handleViewportChange = (): void => {
    this.scheduleSync();
  };

  constructor(targetDoc: Document) {
    this.targetDoc = targetDoc;
    this.targetWin = targetDoc.defaultView ?? (typeof window !== 'undefined' ? window : null);
    this.ensureMounted();
  }

  public render(violations: readonly AuditViolation[]): void {
    if (this.destroyed || !this.ensureMounted() || !this.boxesLayerEl) {
      return;
    }

    this.boxesLayerEl.textContent = '';
    this.items = [];

    for (const violation of violations) {
      const boxEl = this.targetDoc.createElement('div');
      boxEl.className = `xray-box xray-box--${violation.severity}`;
      boxEl.style.display = 'none';

      const pillEl = this.targetDoc.createElement('span');
      pillEl.className = 'xray-pill';
      pillEl.textContent = formatViolationPillLabel(violation);

      boxEl.appendChild(pillEl);
      this.boxesLayerEl.appendChild(boxEl);
      this.items.push({ violation, boxEl, pillEl });
    }

    this.boxesLayerEl.style.display = this.visible ? 'block' : 'none';
    if (this.containerEl) {
      this.containerEl.style.display =
        this.visible || this.focusedElement !== null ? 'block' : 'none';
    }

    this.scheduleSync();
  }

  public show(): void {
    if (this.destroyed) {
      return;
    }
    this.visible = true;
    if (!this.ensureMounted()) {
      return;
    }
    if (this.containerEl) {
      this.containerEl.style.display = 'block';
    }
    if (this.boxesLayerEl) {
      this.boxesLayerEl.style.display = 'block';
    }
    this.scheduleSync();
  }

  public hide(): void {
    this.visible = false;
    this.cancelScheduledFrame();
    this.clearFocus();
    if (this.boxesLayerEl) {
      this.boxesLayerEl.style.display = 'none';
    }
    if (this.containerEl) {
      this.containerEl.style.display = 'none';
    }
  }

  public focusElement(el: Element, pulseMs = 1600): void {
    if (this.destroyed || !el.isConnected || !this.ensureMounted()) {
      return;
    }

    try {
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    } catch {
      // Guarded against mock DOMs or legacy frames rejecting scrollIntoView options.
    }

    this.clearFocus();
    this.focusedElement = el;

    if (this.containerEl) {
      this.containerEl.style.display = 'block';
    }

    this.syncFocusBox();
    this.scheduleSync();

    this.focusTimerId = globalThis.setTimeout(() => {
      this.clearFocus();
    }, pulseMs);
  }

  public clearFocus(): void {
    if (this.focusTimerId !== null) {
      globalThis.clearTimeout(this.focusTimerId);
      this.focusTimerId = null;
    }
    this.focusedElement = null;
    if (this.focusBoxEl) {
      this.focusBoxEl.style.display = 'none';
    }
    if (!this.visible && this.containerEl) {
      this.containerEl.style.display = 'none';
    }
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.cancelScheduledFrame();
    this.clearFocus();
    this.unbindListeners();

    if (this.hostEl) {
      this.hostEl.remove();
      this.hostEl = null;
    }
    this.containerEl = null;
    this.boxesLayerEl = null;
    this.focusBoxEl = null;
    this.items = [];
  }

  private ensureMounted(): boolean {
    if (this.destroyed || !this.targetDoc.body) {
      return false;
    }

    if (this.hostEl && this.hostEl.isConnected) {
      this.bindListeners();
      return true;
    }

    const hostEl = this.targetDoc.createElement('div');
    hostEl.setAttribute('data-sahaj-xray-host', 'true');

    const shadow = hostEl.attachShadow({ mode: 'open' });
    const styleEl = this.targetDoc.createElement('style');
    styleEl.textContent = XRAY_OVERLAY_STYLES;

    const containerEl = this.targetDoc.createElement('div');
    containerEl.className = 'xray-container';
    containerEl.style.display = this.visible ? 'block' : 'none';

    const boxesLayerEl = this.targetDoc.createElement('div');
    boxesLayerEl.className = 'xray-boxes-layer';

    const focusBoxEl = this.targetDoc.createElement('div');
    focusBoxEl.className = 'xray-focus-box';

    containerEl.appendChild(boxesLayerEl);
    containerEl.appendChild(focusBoxEl);
    shadow.appendChild(styleEl);
    shadow.appendChild(containerEl);

    this.targetDoc.body.appendChild(hostEl);

    this.hostEl = hostEl;
    this.containerEl = containerEl;
    this.boxesLayerEl = boxesLayerEl;
    this.focusBoxEl = focusBoxEl;

    this.bindListeners();
    return true;
  }

  private bindListeners(): void {
    if (this.listenersAttached) {
      return;
    }
    // Capture scroll events across nested scrollable containers inside legacy portals.
    this.targetDoc.addEventListener('scroll', this.handleViewportChange, {
      capture: true,
      passive: true,
    });
    if (this.targetWin) {
      this.targetWin.addEventListener('scroll', this.handleViewportChange, {
        capture: true,
        passive: true,
      });
      this.targetWin.addEventListener('resize', this.handleViewportChange, {
        passive: true,
      });
    }
    this.listenersAttached = true;
  }

  private unbindListeners(): void {
    if (!this.listenersAttached) {
      return;
    }
    this.targetDoc.removeEventListener('scroll', this.handleViewportChange, {
      capture: true,
    });
    if (this.targetWin) {
      this.targetWin.removeEventListener('scroll', this.handleViewportChange, {
        capture: true,
      });
      this.targetWin.removeEventListener('resize', this.handleViewportChange);
    }
    this.listenersAttached = false;
  }

  private scheduleSync(): void {
    if (
      this.destroyed ||
      (!this.visible && this.focusedElement === null) ||
      this.rafId !== null ||
      this.rafFallbackTimerId !== null
    ) {
      return;
    }

    const win = this.targetWin;
    if (win && typeof win.requestAnimationFrame === 'function') {
      this.rafId = win.requestAnimationFrame(() => {
        this.rafId = null;
        this.syncPositions();
      });
      return;
    }

    if (typeof globalThis.requestAnimationFrame === 'function') {
      this.rafId = globalThis.requestAnimationFrame(() => {
        this.rafId = null;
        this.syncPositions();
      });
      return;
    }

    this.rafFallbackTimerId = globalThis.setTimeout(() => {
      this.rafFallbackTimerId = null;
      this.syncPositions();
    }, 16);
  }

  private cancelScheduledFrame(): void {
    if (this.rafId !== null) {
      const cancelRaf =
        this.targetWin && typeof this.targetWin.cancelAnimationFrame === 'function'
          ? this.targetWin.cancelAnimationFrame.bind(this.targetWin)
          : globalThis.cancelAnimationFrame;
      if (typeof cancelRaf === 'function') {
        cancelRaf(this.rafId);
      }
      this.rafId = null;
    }

    if (this.rafFallbackTimerId !== null) {
      globalThis.clearTimeout(this.rafFallbackTimerId);
      this.rafFallbackTimerId = null;
    }
  }

  private getViewportBounds(): { width: number; height: number } {
    const docEl = this.targetDoc.documentElement;
    const width =
      this.targetWin && this.targetWin.innerWidth > 0
        ? this.targetWin.innerWidth
        : docEl?.clientWidth ?? 0;
    const height =
      this.targetWin && this.targetWin.innerHeight > 0
        ? this.targetWin.innerHeight
        : docEl?.clientHeight ?? 0;
    return { width, height };
  }

  private isRectVisibleInViewport(
    rect: DOMRect,
    viewportWidth: number,
    viewportHeight: number,
  ): boolean {
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }
    if (rect.bottom <= 0 || rect.right <= 0) {
      return false;
    }
    if (rect.top >= viewportHeight || rect.left >= viewportWidth) {
      return false;
    }
    return true;
  }

  private syncPositions(): void {
    if (this.destroyed) {
      return;
    }

    const { width: viewportWidth, height: viewportHeight } = this.getViewportBounds();

    if (this.visible) {
      for (const item of this.items) {
        if (!item.violation.element.isConnected) {
          item.boxEl.style.display = 'none';
          continue;
        }
        const rect = item.violation.element.getBoundingClientRect();
        if (!this.isRectVisibleInViewport(rect, viewportWidth, viewportHeight)) {
          item.boxEl.style.display = 'none';
          continue;
        }
        item.boxEl.style.display = 'block';
        item.boxEl.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
        item.boxEl.style.width = `${rect.width}px`;
        item.boxEl.style.height = `${rect.height}px`;
        item.pillEl.dataset.inside = rect.top < 20 ? 'true' : 'false';
      }
    }

    this.syncFocusBox(viewportWidth, viewportHeight);
  }

  private syncFocusBox(viewportWidth?: number, viewportHeight?: number): void {
    if (!this.focusBoxEl) {
      return;
    }
    if (!this.focusedElement || !this.focusedElement.isConnected) {
      this.focusBoxEl.style.display = 'none';
      return;
    }

    const bounds =
      viewportWidth !== undefined && viewportHeight !== undefined
        ? { width: viewportWidth, height: viewportHeight }
        : this.getViewportBounds();

    const rect = this.focusedElement.getBoundingClientRect();
    if (!this.isRectVisibleInViewport(rect, bounds.width, bounds.height)) {
      this.focusBoxEl.style.display = 'none';
      return;
    }

    this.focusBoxEl.style.display = 'block';
    this.focusBoxEl.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
    this.focusBoxEl.style.width = `${rect.width}px`;
    this.focusBoxEl.style.height = `${rect.height}px`;
  }
}

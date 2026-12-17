import { SahajEngine } from '../core/index';
import { SahajPanel } from '../ui/panel';

const TOGGLE_KEY = Symbol.for('sahaj.gov.toggle');
const DRAWER_WIDTH_PX = '420px';
const PILL_WIDTH_PX = '48px';
const DRAWER_Z_INDEX = '2147483647';

const DRAWER_HOST_STYLES = `
:host {
  all: initial;
  display: block;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  font-family: "Noto Sans Gujarati", "Noto Sans Devanagari", "Noto Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.sahaj-drawer-frame {
  display: block;
  width: 100%;
  height: 100%;
  background-color: #F8FAFC;
  border-left: 1px solid #CBD5E1;
  box-sizing: border-box;
}

.sahaj-edge-pill {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 48px;
  min-height: 132px;
  padding: 12px 6px;
  border: 1px solid #33557A;
  border-right: none;
  border-left: 3px solid #D97706;
  border-radius: 12px 0 0 12px;
  background-color: #0F2942;
  color: #FFFFFF;
  cursor: pointer;
  box-shadow: -4px 4px 18px rgba(15, 23, 42, 0.28);
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  box-sizing: border-box;
}

.sahaj-edge-pill:hover {
  background-color: #1E3A5F;
}

.sahaj-edge-pill:focus-visible {
  outline: 3px solid #FBBF24;
  outline-offset: -3px;
}

.sahaj-edge-pill-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background-color: #FFFFFF;
  color: #0F2942;
  font-weight: 800;
  font-size: 14px;
  flex-shrink: 0;
}

.sahaj-edge-pill-label {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  letter-spacing: 0.03em;
  white-space: nowrap;
}
`;

function setElementVisibility(el: HTMLElement, visible: boolean): void {
  el.hidden = !visible;
  el.style.display = visible ? '' : 'none';
}

function applyDrawerLayout(hostEl: HTMLDivElement, collapsed: boolean): void {
  hostEl.style.position = 'fixed';
  hostEl.style.right = '0';
  hostEl.style.zIndex = DRAWER_Z_INDEX;
  hostEl.style.margin = '0';
  hostEl.style.padding = '0';
  hostEl.style.border = 'none';
  hostEl.style.background = 'transparent';

  if (collapsed) {
    hostEl.style.top = '50%';
    hostEl.style.width = PILL_WIDTH_PX;
    hostEl.style.maxWidth = PILL_WIDTH_PX;
    hostEl.style.height = 'auto';
    hostEl.style.transform = 'translateY(-50%)';
    hostEl.style.boxShadow = 'none';
    hostEl.setAttribute('data-sahaj-collapsed', 'true');
    return;
  }

  hostEl.style.top = '0';
  hostEl.style.width = DRAWER_WIDTH_PX;
  hostEl.style.maxWidth = '100vw';
  hostEl.style.height = '100vh';
  hostEl.style.transform = 'none';
  hostEl.style.boxShadow = '-4px 0 24px rgba(15, 23, 42, 0.22)';
  hostEl.removeAttribute('data-sahaj-collapsed');
}

function createEdgePill(doc: Document, onExpand: () => void): HTMLButtonElement {
  const pillBtn = doc.createElement('button');
  pillBtn.type = 'button';
  pillBtn.className = 'sahaj-edge-pill';
  pillBtn.setAttribute('aria-label', 'Expand Sahaj-Gov drawer');
  pillBtn.title = 'Expand Sahaj-Gov drawer';

  const mark = doc.createElement('span');
  mark.className = 'sahaj-edge-pill-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = 'S';

  const label = doc.createElement('span');
  label.className = 'sahaj-edge-pill-label';
  label.textContent = 'Sahaj-Gov';

  pillBtn.appendChild(mark);
  pillBtn.appendChild(label);
  pillBtn.addEventListener('click', onExpand);
  setElementVisibility(pillBtn, false);
  return pillBtn;
}

function mountOrToggleDrawer(): void {
  const winStore = window as unknown as Record<symbol, unknown>;
  const existingToggle = winStore[TOGGLE_KEY];
  if (typeof existingToggle === 'function') {
    (existingToggle as () => void)();
    return;
  }

  if (!document.body) {
    return;
  }

  const engine = new SahajEngine(document);
  engine.audit();
  engine.compile();

  const hostEl = document.createElement('div');
  hostEl.setAttribute('data-sahaj-drawer-host', 'true');
  applyDrawerLayout(hostEl, false);

  const hostShadow = hostEl.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = DRAWER_HOST_STYLES;

  const panelMountEl = document.createElement('div');
  panelMountEl.className = 'sahaj-drawer-frame';

  const panel = new SahajPanel();
  let isCollapsed = false;
  let isClosed = false;

  const collapseDrawer = (): void => {
    if (isClosed || isCollapsed) {
      return;
    }
    isCollapsed = true;
    applyDrawerLayout(hostEl, true);
    setElementVisibility(panelMountEl, false);
    setElementVisibility(edgePillBtn, true);
    panel.onHidden();
  };

  const expandDrawer = (): void => {
    if (isClosed || !isCollapsed) {
      return;
    }
    isCollapsed = false;
    applyDrawerLayout(hostEl, false);
    setElementVisibility(edgePillBtn, false);
    setElementVisibility(panelMountEl, true);
    panel.onShown();
  };

  const toggleDrawer = (): void => {
    if (isClosed) {
      return;
    }
    if (isCollapsed) {
      expandDrawer();
      return;
    }
    collapseDrawer();
  };

  const handlePillClick = (): void => {
    expandDrawer();
  };

  const edgePillBtn = createEdgePill(document, handlePillClick);

  const closeDrawer = (): void => {
    if (isClosed) {
      return;
    }
    isClosed = true;

    if (winStore[TOGGLE_KEY] === toggleDrawer) {
      delete winStore[TOGGLE_KEY];
    }
    edgePillBtn.removeEventListener('click', handlePillClick);
    window.removeEventListener('pagehide', handlePageHide);

    panel.destroy();
    engine.destroy();
    hostShadow.textContent = '';
    hostEl.remove();
  };

  const handlePageHide = (): void => {
    closeDrawer();
  };

  hostShadow.appendChild(styleEl);
  hostShadow.appendChild(panelMountEl);
  hostShadow.appendChild(edgePillBtn);
  document.body.appendChild(hostEl);

  // Register before mount so even synchronous re-invocation detects the active drawer.
  winStore[TOGGLE_KEY] = toggleDrawer;
  window.addEventListener('pagehide', handlePageHide);

  panel.mount(panelMountEl, engine, {
    onCollapse: collapseDrawer,
    onClose: closeDrawer,
  });
}

mountOrToggleDrawer();

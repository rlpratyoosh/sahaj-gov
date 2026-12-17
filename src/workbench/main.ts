import { SahajEngine } from '../core/index';
import { SahajPanel } from '../ui/panel';

const DEFAULT_PORTAL_URL = '/portals/gujarat-income.html';
const ZERO_NETWORK_TEXT = '0 B sent (Local-Only)';

interface NetworkBadgeState {
  text: string;
  isExternal: boolean;
}

function isExternalResourceEntry(entry: PerformanceEntry): boolean {
  try {
    const url = new URL(entry.name, window.location.href);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.origin !== window.location.origin
    );
  } catch {
    return false;
  }
}

function readTransferBytes(entry: PerformanceEntry): number {
  if ('transferSize' in entry && typeof entry.transferSize === 'number' && entry.transferSize > 0) {
    return entry.transferSize;
  }
  return 0;
}

function isFrameDocumentReady(iframe: HTMLIFrameElement): boolean {
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  return Boolean(
    doc &&
      doc.readyState === 'complete' &&
      doc.body &&
      doc.body.childElementCount > 0 &&
      win &&
      win.location.href !== 'about:blank',
  );
}

class WorkbenchController {
  private readonly iframe: HTMLIFrameElement;
  private readonly panelRoot: HTMLElement;
  private readonly resetBtn: HTMLElement;
  private readonly portalButtons: HTMLButtonElement[];

  private currentEngine: SahajEngine | null = null;
  private currentPanel: SahajPanel | null = null;
  private mountedDoc: Document | null = null;
  private activePortalUrl: string;
  private externalRequestCount = 0;
  private externalBytes = 0;
  private resourceObserver: PerformanceObserver | null = null;
  private readonly portalClickHandlers: Array<{ btn: HTMLButtonElement; handler: () => void }> = [];

  private readonly handleFrameLoad = (): void => {
    this.mountFromIframe();
  };

  private readonly handleResetClick = (): void => {
    this.loadPortal(this.activePortalUrl, true);
  };

  private readonly handlePageHide = (): void => {
    this.destroy();
  };

  constructor(
    iframe: HTMLIFrameElement,
    panelRoot: HTMLElement,
    resetBtn: HTMLElement,
    portalButtons: HTMLButtonElement[],
  ) {
    this.iframe = iframe;
    this.panelRoot = panelRoot;
    this.resetBtn = resetBtn;
    this.portalButtons = portalButtons;
    this.activePortalUrl = iframe.getAttribute('src') || DEFAULT_PORTAL_URL;
  }

  public start(): void {
    this.startNetworkObserver();
    this.bindEvents();
    this.syncPortalSwitcher();

    // Deferred module scripts can execute after the local iframe has already finished loading.
    if (isFrameDocumentReady(this.iframe)) {
      this.mountFromIframe();
    }
  }

  public destroy(): void {
    this.teardownCurrent();
    this.resourceObserver?.disconnect();
    this.resourceObserver = null;
    this.iframe.removeEventListener('load', this.handleFrameLoad);
    this.resetBtn.removeEventListener('click', this.handleResetClick);
    for (const item of this.portalClickHandlers) {
      item.btn.removeEventListener('click', item.handler);
    }
    this.portalClickHandlers.length = 0;
    window.removeEventListener('pagehide', this.handlePageHide);
  }

  private bindEvents(): void {
    for (const btn of this.portalButtons) {
      const portalUrl = btn.dataset.portal;
      if (!portalUrl) {
        continue;
      }
      const handler = (): void => {
        this.loadPortal(portalUrl, false);
      };
      btn.addEventListener('click', handler);
      this.portalClickHandlers.push({ btn, handler });
    }
    this.resetBtn.addEventListener('click', this.handleResetClick);
    this.iframe.addEventListener('load', this.handleFrameLoad);
    window.addEventListener('pagehide', this.handlePageHide);
  }

  private startNetworkObserver(): void {
    if (typeof PerformanceObserver === 'undefined') {
      return;
    }
    try {
      this.resourceObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (isExternalResourceEntry(entry)) {
            this.externalRequestCount += 1;
            this.externalBytes += readTransferBytes(entry);
          }
        }
        const badge = this.formatNetworkBadge();
        this.currentPanel?.updateNetworkBadge(badge.text, badge.isExternal);
      });
      this.resourceObserver.observe({ entryTypes: ['resource'] });
    } catch {
      this.resourceObserver = null;
    }
  }

  private formatNetworkBadge(): NetworkBadgeState {
    if (this.externalRequestCount === 0) {
      return { text: ZERO_NETWORK_TEXT, isExternal: false };
    }
    return {
      text: `${this.externalRequestCount} ext (${this.externalBytes} B)`,
      isExternal: true,
    };
  }

  private teardownCurrent(): void {
    this.currentPanel?.destroy();
    this.currentPanel = null;
    this.currentEngine?.destroy();
    this.currentEngine = null;
    this.mountedDoc = null;
  }

  private syncPortalSwitcher(): void {
    for (const btn of this.portalButtons) {
      const isActive = btn.dataset.portal === this.activePortalUrl;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  private mountFromIframe(): void {
    if (!isFrameDocumentReady(this.iframe)) {
      return;
    }
    const doc = this.iframe.contentDocument;
    if (!doc || doc === this.mountedDoc) {
      return;
    }

    this.teardownCurrent();

    const engine = new SahajEngine(doc);
    engine.audit();
    engine.compile();

    const badge = this.formatNetworkBadge();
    const panel = new SahajPanel();
    panel.mount(this.panelRoot, engine, {
      showNetworkBadge: true,
      initialNetworkBadgeText: badge.text,
    });
    panel.updateNetworkBadge(badge.text, badge.isExternal);

    this.currentEngine = engine;
    this.currentPanel = panel;
    this.mountedDoc = doc;
  }

  private loadPortal(url: string, forceReload: boolean): void {
    if (!forceReload && url === this.activePortalUrl && this.mountedDoc !== null) {
      return;
    }
    this.activePortalUrl = url;
    this.syncPortalSwitcher();
    this.teardownCurrent();

    const frameWin = this.iframe.contentWindow;
    if (forceReload && frameWin && frameWin.location.pathname.endsWith(url)) {
      frameWin.location.reload();
      return;
    }
    this.iframe.src = url;
  }
}

function initWorkbench(): void {
  const iframeEl = document.getElementById('portal-frame');
  const panelRootEl = document.getElementById('sahaj-panel-root');
  const resetBtnEl = document.getElementById('reset-portal-btn');
  const portalButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-portal]'));

  if (!iframeEl || iframeEl.tagName !== 'IFRAME' || !panelRootEl || !resetBtnEl) {
    return;
  }

  const controller = new WorkbenchController(
    iframeEl as HTMLIFrameElement,
    panelRootEl,
    resetBtnEl,
    portalButtons,
  );
  controller.start();
}

initWorkbench();

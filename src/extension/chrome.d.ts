declare namespace chrome {
  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
      title?: string;
      active?: boolean;
      windowId?: number;
    }
  }

  namespace action {
    interface ActionClickedEvent {
      addListener(callback: (tab: chrome.tabs.Tab) => void): void;
      removeListener(callback: (tab: chrome.tabs.Tab) => void): void;
    }

    const onClicked: ActionClickedEvent;
  }

  namespace scripting {
    interface InjectionTarget {
      tabId: number;
      allFrames?: boolean;
      frameIds?: number[];
    }

    interface ScriptInjection {
      target: InjectionTarget;
      files?: string[];
      world?: 'ISOLATED' | 'MAIN';
    }

    interface InjectionResult<T = unknown> {
      frameId: number;
      result?: T;
    }

    function executeScript<T = unknown>(
      injection: ScriptInjection,
    ): Promise<InjectionResult<T>[]>;
  }
}

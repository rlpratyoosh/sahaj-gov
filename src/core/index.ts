import { auditDocument } from './auditor';
import { compileFormAST } from './compiler';
import { createBrowserDomEnv } from './env';
import type { DomEnv } from './env';
import { DomSyncer } from './syncer';
import type { SyncCallbacks } from './syncer';
import type { AuditReport, FormAST } from './types';

export * from './types';
export * from './env';
export * from './visibility';
export * from './contrast';
export * from './auditor';
export * from './extractor';
export * from './security';
export * from './registry';
export * from './classifier';
export * from './compiler';
export * from './syncer';

export class SahajEngine {
  private readonly doc: Document;
  private readonly env: DomEnv;
  private auditReport: AuditReport | null = null;
  private ast: FormAST | null = null;
  private syncer: DomSyncer | null = null;

  constructor(doc: Document, env?: DomEnv) {
    this.doc = doc;
    this.env = env ?? createBrowserDomEnv(doc.defaultView ?? window);
  }

  audit(): AuditReport {
    this.auditReport = auditDocument(this.doc, this.env);
    return this.auditReport;
  }

  compile(): FormAST {
    this.ast = compileFormAST(this.doc, this.env);
    return this.ast;
  }

  /** Lazily calls compile() if ast is null; destroys any prior DomSyncer before creating & attaching a new one. */
  attach(callbacks?: SyncCallbacks): DomSyncer {
    const ast = this.ast ?? this.compile();
    if (this.syncer !== null) {
      this.syncer.destroy();
      this.syncer = null;
    }
    const syncer = new DomSyncer(this.doc, ast, callbacks);
    syncer.attach();
    this.syncer = syncer;
    return syncer;
  }

  getAuditReport(): AuditReport | null {
    return this.auditReport;
  }

  getAST(): FormAST | null {
    return this.ast;
  }

  getSyncer(): DomSyncer | null {
    return this.syncer;
  }

  destroy(): void {
    this.syncer?.destroy();
    this.syncer = null;
    this.ast = null;
    this.auditReport = null;
  }
}

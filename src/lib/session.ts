import { EventEmitter } from 'stream';
import { applyPatch } from 'rfc6902';
import { Block } from './types';

const sessions =
  (global as any)._sessionManagerSessions || new Map<string, SessionManager>();
if (process.env.NODE_ENV !== 'production') {
  (global as any)._sessionManagerSessions = sessions;
}

class SessionManager {
  private static sessions: Map<string, SessionManager> = sessions;
  readonly id: string;
  readonly ownerUserId: string | null;
  private blocks = new Map<string, Block>();
  private events: { event: string; data: any }[] = [];
  private dataUpdateEventIndex = new Map<string, number>();
  private emitter = new EventEmitter();
  private TTL_MS = 30 * 60 * 1000;
  private ttlTimeout?: NodeJS.Timeout;

  constructor(id?: string, ownerUserId?: string | null) {
    this.id = id ?? crypto.randomUUID();
    this.ownerUserId = ownerUserId ?? null;

    // Default error listener preventing ERR_UNHANDLED_ERROR crashes in Node EventEmitter
    this.emitter.on('error', () => {});

    this.resetTtl();
  }

  private resetTtl(): void {
    if (this.ttlTimeout) {
      clearTimeout(this.ttlTimeout);
    }
    this.ttlTimeout = setTimeout(() => {
      this.destroy();
    }, this.TTL_MS);
  }

  static getSession(id: string): SessionManager | undefined {
    return this.sessions.get(id);
  }

  static getAllSessions(): SessionManager[] {
    return Array.from(this.sessions.values());
  }

  static createSession(ownerUserId?: string | null): SessionManager {
    const session = new SessionManager(undefined, ownerUserId);
    this.sessions.set(session.id, session);
    return session;
  }

  static destroySession(id: string): void {
    const session = this.sessions.get(id);
    if (session) {
      session.destroy();
    } else {
      this.sessions.delete(id);
    }
  }

  destroy(): void {
    if (this.ttlTimeout) {
      clearTimeout(this.ttlTimeout);
      this.ttlTimeout = undefined;
    }
    this.removeAllListeners();
    this.events = [];
    this.dataUpdateEventIndex.clear();
    this.blocks.clear();
    SessionManager.sessions.delete(this.id);
  }

  removeAllListeners() {
    this.emitter.removeAllListeners();
  }

  emit(event: string, data: any) {
    this.resetTtl();
    this.emitter.emit(event, data);
    this.events.push({ event, data });
  }

  emitBlock(block: Block) {
    this.resetTtl();
    this.blocks.set(block.id, block);
    this.emit('data', {
      type: 'block',
      block: block,
    });
  }

  getBlock(blockId: string): Block | undefined {
    return this.blocks.get(blockId);
  }

  updateBlock(blockId: string, patch: any[]) {
    const block = this.blocks.get(blockId);

    if (block) {
      this.resetTtl();
      applyPatch(block, patch);
      this.blocks.set(blockId, block);

      const eventData = {
        type: 'updateBlock',
        blockId: blockId,
        patch: patch,
      };

      const isSingleDataReplace =
        Array.isArray(patch) &&
        patch.length === 1 &&
        patch[0]?.op === 'replace' &&
        patch[0]?.path === '/data';

      if (isSingleDataReplace) {
        const existingIdx = this.dataUpdateEventIndex.get(blockId);
        if (existingIdx !== undefined && this.events[existingIdx]) {
          this.events[existingIdx].data = eventData;
          this.emitter.emit('data', eventData);
          return;
        }
        this.emit('data', eventData);
        this.dataUpdateEventIndex.set(blockId, this.events.length - 1);
        return;
      }

      this.emit('data', eventData);
    }
  }

  getAllBlocks() {
    return Array.from(this.blocks.values());
  }

  subscribe(listener: (event: string, data: any) => void): () => void {
    const currentEventsLength = this.events.length;

    const handler = (event: string) => (data: any) => listener(event, data);
    const dataHandler = handler('data');
    const endHandler = handler('end');
    const errorHandler = handler('error');

    this.emitter.on('data', dataHandler);
    this.emitter.on('end', endHandler);
    this.emitter.on('error', errorHandler);

    for (let i = 0; i < currentEventsLength; i++) {
      const { event, data } = this.events[i];
      listener(event, data);
    }

    return () => {
      this.emitter.off('data', dataHandler);
      this.emitter.off('end', endHandler);
      this.emitter.off('error', errorHandler);
    };
  }
}

export default SessionManager;

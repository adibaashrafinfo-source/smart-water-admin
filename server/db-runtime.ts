// Runs mock-module API calls against MySQL.
//
// The business logic is written against an in-memory database object. This runtime
//   1. serialises requests (one at a time per Node process, plus a MySQL named lock for writes),
//   2. refreshes the in-memory copy when another process committed a newer version,
//   3. runs the call,
//   4. writes only the changed rows back to MySQL in one transaction (all or nothing),
//   5. throws the in-memory changes away if the call failed.
import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolConnection } from "mysql2/promise";
import { getServerCache, setServerCache } from "../src/api/mock/db";
import type { MockDBShape } from "../src/api/mock/model";
import { MysqlStore, StaleError, type Shadow } from "./mysql-store";

export interface RequestContext {
  /** User id taken from a valid session cookie (null = anonymous). */
  userId: string | null;
  remember: boolean;
  ip: string;
  userAgent: string;
  /** Set by auth.login through the session driver. */
  newSession?: { userId: string; remember: boolean } | undefined;
  /** Set by auth.logout through the session driver. */
  endSession?: boolean | undefined;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export class BusyError extends Error {
  constructor() { super("The server is busy. Please try again in a moment."); this.name = "BusyError"; }
}

export class DbRuntime {
  private shadow: Shadow | null = null;
  private dirty = false;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(readonly store: MysqlStore) {}

  /** Loads the database from MySQL into memory. */
  async start() {
    await this.reload();
  }

  async reload() {
    const { db, shadow } = await this.store.load();
    this.shadow = shadow;
    setServerCache(db, () => { this.dirty = true; });
  }

  /** Replace the in-memory database (used by the installer) and persist all of it. */
  async replaceAll(db: MockDBShape) {
    const conn = await this.store.pool.getConnection();
    try {
      await conn.query("SELECT GET_LOCK('uh_write', 30)");
      const version = await this.store.currentVersion();
      const base: Shadow = { tables: new Map(), kv: new Map(), version };
      this.shadow = await this.store.persist(conn, db, base);
      setServerCache(db, () => { this.dirty = true; });
    } finally {
      try { await conn.query("SELECT RELEASE_LOCK('uh_write')"); } catch { /* ignore */ }
      conn.release();
    }
  }

  /**
   * Run `fn` with exclusive access to the database. `lock: false` is for calls that only read.
   * The function must return plain data (we stringify inside the lock so nothing leaks out of the cache).
   */
  run<T>(opts: { lock: boolean }, fn: () => Promise<T>): Promise<T> {
    const result = this.chain.then(() => this.exec(opts, fn), () => this.exec(opts, fn));
    this.chain = result.catch(() => undefined);
    return result;
  }

  private async exec<T>(opts: { lock: boolean }, fn: () => Promise<T>): Promise<T> {
    let lockConn: PoolConnection | null = null;
    try {
      if (opts.lock) {
        lockConn = await this.store.pool.getConnection();
        const [rows] = await lockConn.query("SELECT GET_LOCK('uh_write', 30) AS got");
        if (Number((rows as { got: number }[])[0]?.got) !== 1) throw new BusyError();
      }
      const stored = await this.store.currentVersion();
      if (!this.shadow || stored !== this.shadow.version) await this.reload();
      this.dirty = false;
      const result = await fn();
      if (this.dirty) {
        const db = getServerCache();
        if (!db || !this.shadow) throw new Error("Database cache is missing.");
        const conn = lockConn ?? (await this.store.pool.getConnection());
        try {
          this.shadow = await this.store.persist(conn, db, this.shadow);
        } finally {
          if (!lockConn) conn.release();
        }
        this.dirty = false;
      }
      return result;
    } catch (e) {
      if (this.dirty || e instanceof StaleError) {
        this.dirty = false;
        await this.reload().catch((err) => console.error("reload after failure failed", err));
      }
      throw e;
    } finally {
      if (lockConn) {
        try { await lockConn.query("SELECT RELEASE_LOCK('uh_write')"); } catch { /* ignore */ }
        lockConn.release();
      }
    }
  }
}

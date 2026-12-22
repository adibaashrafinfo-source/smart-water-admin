// MySQL persistence for the UH data model.
//
// The business logic (src/api/mock/*) works on one JSON object: { users: [...], products: [...], cms: {...}, ... }.
// This store keeps that object in real MySQL tables:
//   * every collection (array of rows) is a table  uh_<name>  with columns  pk, seq, data, updated_at
//     (nested collections such as cms.pages become uh_cms__pages)
//   * every other value (settings, counters, ...) is a row in  uh_kv
//   * uh_meta holds a version number that is bumped by every committed change
//   * uh_sessions holds login sessions (token hashes only)
// Only rows that actually changed are written, inside one MySQL transaction.
import { createHash } from "node:crypto";
import mysql, { type Pool, type PoolConnection, type RowDataPacket } from "mysql2/promise";
import type { MockDBShape } from "../src/api/mock/model";

const GAP = 1 << 20;
const NAME_RE = /^[A-Za-z0-9_]{1,40}$/;
const REGISTRY_KEY = "$registry";

interface Registry { arrays: string[]; objects: string[] }
interface RowState { seq: number; json: string }
type TableState = Map<string, RowState>;

export interface Shadow {
  tables: Map<string, TableState>;
  kv: Map<string, string>;
  version: number;
}

interface FlatTable { name: string; table: string; pks: string[]; jsons: string[] }
interface Flat { tables: FlatTable[]; kv: Map<string, string> }

const tableName = (collection: string) => `uh_${collection.replace(".", "__")}`;
const q = (ident: string) => "`" + ident.replace(/`/g, "") + "`";
const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 32);

function planPks(rows: unknown[], jsons: string[]): string[] {
  const ids = rows.map((r) => (r && typeof r === "object" ? (r as { id?: unknown }).id : undefined));
  const idMode = rows.length > 0 && ids.every((i) => typeof i === "string" && i.length > 0 && i.length <= 150) && new Set(ids as string[]).size === ids.length;
  if (idMode) return ids as string[];
  const seen = new Map<string, number>();
  return jsons.map((j) => {
    const h = hash(j);
    const n = seen.get(h) ?? 0;
    seen.set(h, n + 1);
    return n ? `${h}~${n}` : h;
  });
}

export function flattenDb(db: MockDBShape): { flat: Flat; registry: Registry } {
  const registry: Registry = { arrays: [], objects: [] };
  const tables: FlatTable[] = [];
  const kv = new Map<string, string>();
  const addArray = (collection: string, rows: unknown[]) => {
    const jsons = rows.map((r) => JSON.stringify(r) ?? "null");
    registry.arrays.push(collection);
    tables.push({ name: collection, table: tableName(collection), pks: planPks(rows, jsons), jsons });
  };
  for (const [key, value] of Object.entries(db)) {
    if (value === undefined) continue;
    const nameOk = NAME_RE.test(key);
    if (Array.isArray(value) && nameOk) addArray(key, value);
    else if (value && typeof value === "object" && !Array.isArray(value) && nameOk) {
      registry.objects.push(key);
      for (const [sub, subValue] of Object.entries(value as Record<string, unknown>)) {
        if (subValue === undefined) continue;
        if (Array.isArray(subValue) && NAME_RE.test(sub)) addArray(`${key}.${sub}`, subValue);
        else kv.set(`o:${key}:${sub}`, JSON.stringify(subValue));
      }
    } else kv.set(`v:${key}`, JSON.stringify(value));
  }
  kv.set(REGISTRY_KEY, JSON.stringify(registry));
  return { flat: { tables, kv }, registry };
}

/** Keep the old sequence number of every unchanged row; give new or moved rows a number between their neighbours. */
export function assignSeq(pks: string[], old: TableState | undefined): { seqs: number[]; renumbered: boolean } {
  const n = pks.length;
  const seqs = new Array<number>(n).fill(0);
  const kept = new Array<boolean>(n).fill(false);
  let last = -Infinity;
  for (let i = 0; i < n; i++) {
    const o = old?.get(pks[i]!);
    if (o && o.seq > last) { kept[i] = true; seqs[i] = o.seq; last = o.seq; }
  }
  let i = 0;
  while (i < n) {
    if (kept[i]) { i++; continue; }
    let j = i;
    while (j < n && !kept[j]) j++;
    const len = j - i;
    const lo = i > 0 ? seqs[i - 1]! : null;
    const hi = j < n ? seqs[j]! : null;
    if (lo === null && hi === null) for (let k = 0; k < len; k++) seqs[i + k] = (k + 1) * GAP;
    else if (lo === null) for (let k = 0; k < len; k++) seqs[i + k] = hi! - (len - k) * GAP;
    else if (hi === null) for (let k = 0; k < len; k++) seqs[i + k] = lo + (k + 1) * GAP;
    else {
      const step = Math.floor((hi - lo) / (len + 1));
      if (step < 1) return { seqs: pks.map((_, k) => (k + 1) * GAP), renumbered: true };
      for (let k = 0; k < len; k++) seqs[i + k] = lo + (k + 1) * step;
    }
    i = j;
  }
  return { seqs, renumbered: false };
}

export class MysqlStore {
  pool: Pool;
  private knownTables = new Set<string>();

  constructor(opts: { host: string; port: number; user: string; password: string; database: string }) {
    this.pool = mysql.createPool({
      host: opts.host, port: opts.port, user: opts.user, password: opts.password, database: opts.database,
      connectionLimit: 6, waitForConnections: true, charset: "utf8mb4", timezone: "Z", dateStrings: true,
      enableKeepAlive: true, keepAliveInitialDelay: 10000,
    });
  }

  async close() { await this.pool.end(); }

  async ping() { await this.pool.query("SELECT 1"); }

  /** Creates the fixed tables. Safe to run on every start. */
  async ensureSchema() {
    const ddl = [
      "CREATE TABLE IF NOT EXISTS uh_meta (k VARCHAR(64) NOT NULL PRIMARY KEY, v VARCHAR(255) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      "CREATE TABLE IF NOT EXISTS uh_kv (k VARCHAR(190) NOT NULL PRIMARY KEY, v LONGTEXT NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
      `CREATE TABLE IF NOT EXISTS uh_sessions (
         token_hash CHAR(64) NOT NULL PRIMARY KEY, user_id VARCHAR(150) NOT NULL, remember TINYINT(1) NOT NULL DEFAULT 0,
         created_at DATETIME NOT NULL, expires_at DATETIME NOT NULL, last_seen DATETIME NOT NULL,
         ip VARCHAR(64) NULL, user_agent VARCHAR(255) NULL, KEY idx_user (user_id), KEY idx_exp (expires_at)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ];
    for (const sql of ddl) await this.pool.query(sql);
    await this.pool.query("INSERT IGNORE INTO uh_meta (k, v) VALUES ('version', '0')");
  }

  async isInstalled(): Promise<boolean> {
    const [rows] = await this.pool.query<RowDataPacket[]>("SELECT 1 FROM uh_kv WHERE k = ?", [REGISTRY_KEY]);
    return rows.length > 0;
  }

  async currentVersion(): Promise<number> {
    const [rows] = await this.pool.query<RowDataPacket[]>("SELECT v FROM uh_meta WHERE k = 'version'");
    return Number(rows[0]?.["v"] ?? 0);
  }

  /** Reads the whole database in one consistent snapshot. */
  async load(): Promise<{ db: MockDBShape; shadow: Shadow }> {
    const conn = await this.pool.getConnection();
    try {
      await conn.query("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");
      const [verRows] = await conn.query<RowDataPacket[]>("SELECT v FROM uh_meta WHERE k = 'version'");
      const version = Number(verRows[0]?.["v"] ?? 0);
      const [kvRows] = await conn.query<RowDataPacket[]>("SELECT k, v FROM uh_kv");
      const kv = new Map<string, string>(kvRows.map((r) => [String(r["k"]), String(r["v"])]));
      const registry: Registry = JSON.parse(kv.get(REGISTRY_KEY) ?? '{"arrays":[],"objects":[]}');
      const db: Record<string, unknown> = {};
      const tables = new Map<string, TableState>();
      for (const obj of registry.objects) db[obj] = {};
      for (const [k, v] of kv) {
        if (k === REGISTRY_KEY) continue;
        if (k.startsWith("v:")) db[k.slice(2)] = JSON.parse(v);
        else if (k.startsWith("o:")) {
          const rest = k.slice(2);
          const i = rest.indexOf(":");
          const obj = rest.slice(0, i), sub = rest.slice(i + 1);
          ((db[obj] ??= {}) as Record<string, unknown>)[sub] = JSON.parse(v);
        }
      }
      for (const name of registry.arrays) {
        const table = tableName(name);
        const rows: unknown[] = [];
        const state: TableState = new Map();
        try {
          const [res] = await conn.query<RowDataPacket[]>(`SELECT pk, seq, data FROM ${q(table)} ORDER BY seq`);
          for (const r of res) {
            const json = String(r["data"]);
            rows.push(JSON.parse(json));
            state.set(String(r["pk"]), { seq: Number(r["seq"]), json });
          }
          this.knownTables.add(table);
        } catch (e) {
          if ((e as { errno?: number }).errno !== 1146) throw e; // table missing: treat as empty
        }
        tables.set(name, state);
        if (name.includes(".")) {
          const [obj, sub] = name.split(".") as [string, string];
          ((db[obj] ??= {}) as Record<string, unknown>)[sub] = rows;
        } else db[name] = rows;
      }
      await conn.query("COMMIT");
      return { db: db as unknown as MockDBShape, shadow: { tables, kv, version } };
    } catch (e) {
      try { await conn.query("ROLLBACK"); } catch { /* ignore */ }
      throw e;
    } finally {
      conn.release();
    }
  }

  private async ensureTable(conn: PoolConnection, table: string) {
    if (this.knownTables.has(table)) return;
    await conn.query(
      `CREATE TABLE IF NOT EXISTS ${q(table)} (pk VARCHAR(190) NOT NULL PRIMARY KEY, seq BIGINT NOT NULL, data LONGTEXT NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, KEY idx_seq (seq)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    );
    this.knownTables.add(table);
  }

  /**
   * Writes every change between `shadow` and `db` in one transaction and returns the new shadow.
   * `conn` should already hold the write lock; the stored version must still equal shadow.version.
   */
  async persist(conn: PoolConnection, db: MockDBShape, shadow: Shadow): Promise<Shadow> {
    const { flat } = flattenDb(db);
    type Upsert = { table: string; pk: string; seq: number; json: string };
    const upserts: Upsert[] = [];
    const deletes: { table: string; pks: string[] }[] = [];
    const nextTables = new Map<string, TableState>();

    for (const t of flat.tables) {
      const old = shadow.tables.get(t.name);
      const { seqs, renumbered } = assignSeq(t.pks, old);
      const next: TableState = new Map();
      t.pks.forEach((pk, i) => {
        const o = old?.get(pk);
        const seq = seqs[i]!;
        next.set(pk, { seq, json: t.jsons[i]! });
        if (renumbered || !o || o.seq !== seq || o.json !== t.jsons[i]) upserts.push({ table: t.table, pk, seq, json: t.jsons[i]! });
      });
      const gone = old ? [...old.keys()].filter((pk) => !next.has(pk)) : [];
      if (gone.length) deletes.push({ table: t.table, pks: gone });
      nextTables.set(t.name, next);
    }
    for (const [name, old] of shadow.tables) {
      if (nextTables.has(name) || old.size === 0) continue;
      deletes.push({ table: tableName(name), pks: [...old.keys()] });
    }
    const kvUpserts: [string, string][] = [];
    for (const [k, v] of flat.kv) if (shadow.kv.get(k) !== v) kvUpserts.push([k, v]);
    const kvDeletes = [...shadow.kv.keys()].filter((k) => !flat.kv.has(k));

    if (!upserts.length && !deletes.length && !kvUpserts.length && !kvDeletes.length) return shadow;

    for (const t of flat.tables) await this.ensureTable(conn, t.table); // DDL commits implicitly, so do it first

    await conn.query("START TRANSACTION");
    try {
      const [verRows] = await conn.query<RowDataPacket[]>("SELECT v FROM uh_meta WHERE k = 'version' FOR UPDATE");
      const stored = Number(verRows[0]?.["v"] ?? 0);
      if (stored !== shadow.version) throw new StaleError();

      for (const d of deletes) {
        for (let i = 0; i < d.pks.length; i += 500) {
          const chunk = d.pks.slice(i, i + 500);
          await conn.query(`DELETE FROM ${q(d.table)} WHERE pk IN (${chunk.map(() => "?").join(",")})`, chunk);
        }
      }
      const byTable = new Map<string, Upsert[]>();
      for (const u of upserts) (byTable.get(u.table) ?? byTable.set(u.table, []).get(u.table)!).push(u);
      for (const [table, rows] of byTable) {
        let batch: Upsert[] = [], bytes = 0;
        const flush = async () => {
          if (!batch.length) return;
          const sql = `INSERT INTO ${q(table)} (pk, seq, data) VALUES ${batch.map(() => "(?,?,?)").join(",")} ON DUPLICATE KEY UPDATE seq = VALUES(seq), data = VALUES(data)`;
          await conn.query(sql, batch.flatMap((r) => [r.pk, r.seq, r.json]));
          batch = []; bytes = 0;
        };
        for (const r of rows) {
          if (batch.length && (batch.length >= 200 || bytes + r.json.length > 1_000_000)) await flush();
          batch.push(r); bytes += r.json.length;
        }
        await flush();
      }
      for (let i = 0; i < kvUpserts.length; i += 100) {
        const chunk = kvUpserts.slice(i, i + 100);
        await conn.query(`INSERT INTO uh_kv (k, v) VALUES ${chunk.map(() => "(?,?)").join(",")} ON DUPLICATE KEY UPDATE v = VALUES(v)`, chunk.flat());
      }
      for (let i = 0; i < kvDeletes.length; i += 500) {
        const chunk = kvDeletes.slice(i, i + 500);
        await conn.query(`DELETE FROM uh_kv WHERE k IN (${chunk.map(() => "?").join(",")})`, chunk);
      }
      await conn.query("UPDATE uh_meta SET v = v + 1 WHERE k = 'version'");
      await conn.query("COMMIT");
    } catch (e) {
      try { await conn.query("ROLLBACK"); } catch { /* ignore */ }
      throw e;
    }
    return { tables: nextTables, kv: flat.kv, version: shadow.version + 1 };
  }

  // ---- sessions (kept outside the data model on purpose) ----
  async createSession(tokenHash: string, userId: string, remember: boolean, days: number, ip?: string, ua?: string) {
    const ttlHours = remember ? days * 24 : 12;
    await this.pool.query(
      "INSERT INTO uh_sessions (token_hash, user_id, remember, created_at, expires_at, last_seen, ip, user_agent) VALUES (?, ?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR), UTC_TIMESTAMP(), ?, ?)",
      [tokenHash, userId, remember ? 1 : 0, ttlHours, ip?.slice(0, 64) ?? null, ua?.slice(0, 255) ?? null],
    );
  }

  async findSession(tokenHash: string): Promise<{ user_id: string; remember: boolean } | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>("SELECT user_id, remember, last_seen < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE) AS stale FROM uh_sessions WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()", [tokenHash]);
    const r = rows[0];
    if (!r) return null;
    if (Number(r["stale"])) await this.pool.query("UPDATE uh_sessions SET last_seen = UTC_TIMESTAMP() WHERE token_hash = ?", [tokenHash]);
    return { user_id: String(r["user_id"]), remember: Number(r["remember"]) === 1 };
  }

  async deleteSession(tokenHash: string) {
    await this.pool.query("DELETE FROM uh_sessions WHERE token_hash = ?", [tokenHash]);
  }

  async purgeExpiredSessions() {
    await this.pool.query("DELETE FROM uh_sessions WHERE expires_at < UTC_TIMESTAMP()");
  }

  /** Ends every session of a user, optionally keeping one (the one making the request). */
  async deleteUserSessions(userId: string, keepTokenHash?: string) {
    if (keepTokenHash) await this.pool.query("DELETE FROM uh_sessions WHERE user_id = ? AND token_hash <> ?", [userId, keepTokenHash]);
    else await this.pool.query("DELETE FROM uh_sessions WHERE user_id = ?", [userId]);
  }
}

export class StaleError extends Error {
  constructor() { super("The database changed while this request was running. Please try again."); this.name = "StaleError"; }
}

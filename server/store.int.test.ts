// @vitest-environment node
// Needs a real MySQL/MariaDB. Skipped unless these are set (use an empty throw-away database):
//   UH_TEST_DB_NAME=uhtest UH_TEST_DB_USER=uhuser UH_TEST_DB_PASS=uhpass UH_TEST_DB_HOST=127.0.0.1 UH_TEST_DB_PORT=3307 npx vitest run server/store.int.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSeed } from "../src/api/mock/db";
import { buildCmsSeed } from "../src/api/mock/cms";
import type { MockDBShape } from "../src/api/mock/model";
import { MysqlStore } from "./mysql-store";

const env = process.env;
const enabled = !!env["UH_TEST_DB_NAME"];

describe.skipIf(!enabled)("MySQL store round trip", () => {
  let store: MysqlStore;
  beforeAll(async () => {
    store = new MysqlStore({ host: env["UH_TEST_DB_HOST"] ?? "127.0.0.1", port: Number(env["UH_TEST_DB_PORT"] ?? 3306), user: env["UH_TEST_DB_USER"]!, password: env["UH_TEST_DB_PASS"] ?? "", database: env["UH_TEST_DB_NAME"]! });
    // start from nothing: drop every uh_ table
    const [rows] = await store.pool.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE 'uh\\_%'");
    for (const r of rows as { t: string }[]) await store.pool.query(`DROP TABLE \`${r.t}\``);
    await store.ensureSchema();
  });
  afterAll(async () => { await store.close(); });

  const norm = (v: unknown) => JSON.parse(JSON.stringify(v));

  it("saves a whole database and reads back exactly the same thing", async () => {
    const db = { ...buildSeed(), cms: buildCmsSeed() } as MockDBShape;
    const conn = await store.pool.getConnection();
    const loaded0 = await store.load();
    await store.persist(conn, db, loaded0.shadow);
    conn.release();
    const back = await store.load();
    expect(norm(back.db)).toEqual(norm(db));
  });

  it("writes only what changed and keeps row order", async () => {
    const first = await store.load();
    const db = first.db as MockDBShape & Record<string, unknown[]>;
    db.audit_log.unshift({ id: "al-new", action: "test", entity: "x", summary: "newest first", created_at: "2026-01-01" } as never);
    db.users[0]!.full_name = "Renamed";
    const [removed] = db.notifications.splice(1, 1);
    const conn = await store.pool.getConnection();
    const shadow = await store.persist(conn, db, first.shadow);
    conn.release();
    expect(shadow.version).toBe(first.shadow.version + 1);
    const back = await store.load();
    expect(back.db.audit_log[0]!.id).toBe("al-new");
    expect(back.db.users[0]!.full_name).toBe("Renamed");
    expect(back.db.notifications.some((n) => n.id === (removed as { id: string }).id)).toBe(false);
    expect(norm(back.db)).toEqual(norm(db));
  });

  it("refuses to overwrite a newer version written by someone else", async () => {
    const a = await store.load();
    const b = await store.load();
    const conn = await store.pool.getConnection();
    (a.db.users[0] as { full_name: string }).full_name = "First writer";
    await store.persist(conn, a.db, a.shadow);
    (b.db.users[0] as { full_name: string }).full_name = "Second writer";
    await expect(store.persist(conn, b.db, b.shadow)).rejects.toThrow(/changed while/);
    conn.release();
  });
});

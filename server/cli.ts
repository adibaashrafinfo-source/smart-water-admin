// Maintenance commands, run from the cPanel Terminal (or "Run JS script") in the app folder:
//   node app.js --reset-password someone@example.com "NewPassword123"
//   node app.js --check            (tests the database connection and prints row counts)
import { getServerCache } from "../src/api/mock/db";
import { config, missingDbConfig } from "./config";
import { DbRuntime } from "./db-runtime";
import { MysqlStore } from "./mysql-store";
import { hashPassword } from "./passwords";

function connect(): MysqlStore {
  const missing = missingDbConfig();
  if (missing.length) throw new Error(`Missing settings: ${missing.join(", ")}`);
  return new MysqlStore({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.pass, database: config.db.name });
}

export async function runCli(args: string[]): Promise<boolean> {
  const cmd = args[0];
  if (cmd !== "--reset-password" && cmd !== "--check") return false;
  const store = connect();
  try {
    await store.ping();
    if (cmd === "--check") {
      const [rows] = await store.pool.query("SELECT table_name AS t, table_rows AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE 'uh\\_%' ORDER BY table_name");
      console.log("Database connection OK. Tables:");
      for (const r of rows as { t: string; n: number }[]) console.log(`  ${r.t}  ~${r.n} rows`);
      return true;
    }
    const [email, password] = [args[1], args[2]];
    if (!email || !password || password.length < 8) throw new Error('Usage: node app.js --reset-password email@example.com "NewPassword (8+ characters)"');
    const runtime = new DbRuntime(store);
    await runtime.start();
    const hashed = await hashPassword(password);
    await runtime.run({ lock: true }, async () => {
      const db = getServerCache();
      const user = db?.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (!user) throw new Error(`No user with email ${email}`);
      user.password = hashed;
      user.is_active = true;
      // touching the cache through save() marks it dirty
      const { save } = await import("../src/api/mock/db");
      save(db!);
    });
    await store.pool.query("DELETE FROM uh_sessions");
    console.log(`Password updated for ${email}. All sessions were signed out.`);
  } catch (e) {
    console.error(`Error: ${(e as Error).message}`);
    process.exitCode = 1;
  } finally {
    await store.close();
  }
  return true;
}

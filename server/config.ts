// Configuration comes from environment variables (set them in cPanel > Setup Node.js App) or a `.env` file
// placed next to app.js. Nothing secret lives in the repository.
import fs from "node:fs";
import path from "node:path";

function loadDotEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

export const APP_ROOT = process.env["APP_ROOT"] ? path.resolve(process.env["APP_ROOT"]) : path.resolve(__dirname);
loadDotEnv(path.join(APP_ROOT, ".env"));

const env = (k: string, d = "") => (process.env[k] ?? d).trim();

export const config = {
  appRoot: APP_ROOT,
  port: Number(env("PORT", "3000")),
  host: env("HOST", "0.0.0.0"),
  db: {
    host: env("DB_HOST", "localhost"),
    port: Number(env("DB_PORT", "3306")),
    name: env("DB_NAME"),
    user: env("DB_USER"),
    pass: process.env["DB_PASS"] ?? "",
  },
  /** Public website address, used in sitemap.xml. Example: https://www.smartwater.example */
  publicUrl: env("PUBLIC_URL").replace(/\/+$/, ""),
  admin: { email: env("ADMIN_EMAIL"), password: process.env["ADMIN_PASSWORD"] ?? "", name: env("ADMIN_NAME", "Administrator") },
  /** clean = real company, empty business data. demo = the full demo data set (for a trial site). */
  seedMode: (env("SEED_MODE", "clean") === "demo" ? "demo" : "clean") as "clean" | "demo",
  staticDir: path.resolve(APP_ROOT, env("STATIC_DIR", "public")),
  uploadDir: path.resolve(APP_ROOT, env("UPLOAD_DIR", "storage/uploads")),
  maxUploadBytes: Number(env("MAX_UPLOAD_MB", "12")) * 1024 * 1024,
  /** Set COOKIE_SECURE=false only for a plain-http test. */
  cookieSecure: env("COOKIE_SECURE", "auto"),
  sessionDays: Number(env("SESSION_DAYS", "30")),
};

export function missingDbConfig(): string[] {
  return (["DB_NAME", "DB_USER"] as const).filter((k) => !env(k));
}

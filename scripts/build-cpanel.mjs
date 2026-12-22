// One command that produces everything to upload to cPanel:  npm run build:cpanel
//   release/app.js          the server (API, MySQL, uploads) as a single file
//   release/public/         the website and admin app (built for the real server)
//   release/.env.example    the settings to copy into cPanel
//   smart-water-cpanel.zip   the same folder, zipped
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const release = path.join(root, "release");
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });

fs.rmSync(release, { recursive: true, force: true });
fs.rmSync(path.join(root, "dist"), { recursive: true, force: true });

console.log("\n1/4  Building the website and admin app (real-server mode)...");
run("node", ["scripts/sitemap.mjs"]);
run(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build", "-c", "vite.cpanel.config.ts"], { VITE_API_MODE: "http" });

console.log("\n2/4  Building the server...");
run("node", ["scripts/build-server.mjs"]);

console.log("\n3/4  Assembling release/ ...");
const pub = path.join(release, "public");
fs.cpSync(path.join(root, "dist", "client"), pub, { recursive: true });
// The server answers these itself (sitemap from the live database, robots.txt with your domain).
for (const f of ["sitemap.xml", "robots.txt", "uh-sitemap-worker.js"]) fs.rmSync(path.join(pub, f), { force: true });
if (!fs.existsSync(path.join(pub, "index.html"))) throw new Error("dist/client/index.html is missing: the single-page build failed.");

// Pre-compress text files once so the server never spends CPU on it.
const COMPRESS = /\.(html|js|mjs|css|json|svg|txt|xml|map|webmanifest)$/;
let compressed = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (COMPRESS.test(e.name)) {
      const data = fs.readFileSync(p);
      if (data.length < 1024) continue;
      fs.writeFileSync(`${p}.br`, zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }));
      fs.writeFileSync(`${p}.gz`, zlib.gzipSync(data, { level: 9 }));
      compressed++;
    }
  }
})(pub);
console.log(`     compressed ${compressed} files`);

fs.writeFileSync(path.join(release, ".env.example"), `# Copy this file to ".env" in the same folder as app.js (or add each line in cPanel > Setup Node.js App > Environment variables).

# --- MySQL database (cPanel > MySQL Databases). cPanel adds your account prefix, e.g. cpuser_uhdb ---
DB_HOST=localhost
DB_NAME=cpuser_uhdb
DB_USER=cpuser_uhuser
DB_PASS=your-database-password

# --- First start only: the administrator account that is created ---
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=choose-a-long-password
ADMIN_NAME=Your Name

# --- Your website address, used in sitemap.xml and robots.txt ---
PUBLIC_URL=https://www.example.com

# clean = your own empty business data (recommended). demo = sample customers, products and sales for a trial.
SEED_MODE=clean
`);
fs.writeFileSync(path.join(release, "storage-readme.txt"), "Uploaded images and documents are stored in the 'storage/uploads' folder next to app.js. It is created automatically. Include it in your backups.\n");

console.log("\n4/4  Creating the zip...");
const zip = path.join(root, "smart-water-cpanel.zip");
fs.rmSync(zip, { force: true });
try {
  execFileSync("zip", ["-qr", zip, "."], { cwd: release, stdio: "inherit" });
  console.log(`     ${path.relative(root, zip)} (${(fs.statSync(zip).size / 1048576).toFixed(1)} MB)`);
} catch {
  console.log("     'zip' is not installed here. Zip the release/ folder yourself.");
}
console.log("\nDone. Upload the zip to your cPanel app folder and extract it. See docs/10-CPANEL-DEPLOY.md.");

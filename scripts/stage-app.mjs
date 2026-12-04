// Lays out the packaged app in dist-app/stage for electron-builder, with the same folder shape as the
// source tree so every relative path the server uses (ui, templates, voice scripts, sidecar) still works.
// The server is bundled with its dependencies, so the installed app needs no node_modules beyond it.
//   npm run build && node scripts/stage-app.mjs
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stage = path.join(root, "dist-app", "stage");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const from = (...p) => path.join(root, ...p);
const to = (...p) => path.join(stage, ...p);
const copy = (a, b) => cpSync(a, b, { recursive: true, filter: (f) => !/[\\/](test|__pycache__)([\\/]|$)|\.tsbuildinfo$|\.map$/.test(f) });

for (const need of ["packages/desktop/dist/main.js", "packages/server/dist/main.js", "packages/ui/dist/index.html"]) {
  if (!existsSync(from(need))) throw new Error(`Build first (npm run build): ${need} is missing`);
}
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

// The Electron app: the desktop package, unbundled (it only imports electron and the server's connect module,
// which is pointed at the bundled server below). electron-builder drops node_modules it did not install, so
// nothing lives there: the packages keep their source-tree places.
writeFileSync(to("package.json"), JSON.stringify({
  name: "sous-chef", productName: "Sous Chef", version: pkg.version, description: pkg.description,
  license: "MIT", author: { name: "Tonbi Studio", url: "https://github.com/tonbistudio" }, homepage: "https://souschefcooks.com",
  type: "module", main: "packages/desktop/dist/main.js",
}, null, 2));
copy(from("packages/desktop/dist"), to("packages/desktop/dist"));
copy(from("packages/desktop/assets"), to("packages/desktop/assets"));
cpSync(from("packages/desktop/preload.cjs"), to("packages/desktop/preload.cjs"));
const desktopMain = to("packages/desktop/dist/main.js");
const src = readFileSync(desktopMain, "utf8");
if (!src.includes('"@sous-chef/server/connect"')) throw new Error("desktop main.js no longer imports @sous-chef/server/connect");
writeFileSync(desktopMain, src.replace('"@sous-chef/server/connect"', '"../../server/dist/connect.js"'));

// The edit server, bundled with its dependencies.
const server = to("packages", "server");
await build({
  entryPoints: { main: from("packages/server/dist/main.js"), connect: from("packages/server/dist/connect.js") },
  outdir: path.join(server, "dist"),
  bundle: true, splitting: true, format: "esm", platform: "node", target: "node22",
  external: ["electron", "bufferutil", "utf-8-validate"],
  // Bundled CommonJS dependencies still call require().
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  logLevel: "warning",
});
writeFileSync(path.join(server, "package.json"), JSON.stringify({ name: "@sous-chef/server", version: pkg.version, type: "module" }, null, 2));
copy(from("packages/server/templates"), path.join(server, "templates"));
copy(from("packages/server/voice"), path.join(server, "voice"));
copy(from("sidecar"), to("sidecar"));
// The editor's web page, which the server serves from ../../ui/dist.
copy(from("packages/ui/dist"), to("packages", "ui", "dist"));
cpSync(from("LICENSE"), to("LICENSE"));
console.log(`Staged ${stage}`);

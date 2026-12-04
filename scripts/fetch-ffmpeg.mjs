// Downloads a static ffmpeg + ffprobe for this platform into dist-app/ffmpeg, to ship inside the
// installer. Builds come from BtbN/FFmpeg-Builds (GPL, x64); the licence goes along with them.
//   node scripts/fetch-ffmpeg.mjs
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist-app", "ffmpeg");
const work = path.join(root, "dist-app", "ffmpeg-download");
const os = { win32: "win64", linux: "linux64" }[process.platform];
if (!os) throw new Error(`No bundled ffmpeg for ${process.platform}`);
const exe = process.platform === "win32" ? ".exe" : "";
if (existsSync(path.join(out, `ffmpeg${exe}`)) && existsSync(path.join(out, `ffprobe${exe}`))) {
  console.log(`ffmpeg already in ${out}`);
  process.exit(0);
}

const headers = { "user-agent": "sous-chef-build", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
const rel = await (await fetch("https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/tags/latest", { headers })).json();
// The newest numbered release branch, not master: e.g. ffmpeg-n8.0-latest-win64-gpl-8.0.zip
const re = new RegExp(`^ffmpeg-n([\\d.]+)-latest-${os}-gpl-[\\d.]+\\.(zip|tar\\.xz)$`);
const ver = (v) => v.split(".").map(Number).reduce((a, n, i) => a + n * 1000 ** (2 - i), 0);
const asset = (rel.assets ?? []).filter((a) => re.test(a.name)).sort((a, b) => ver(b.name.match(re)[1]) - ver(a.name.match(re)[1]))[0];
if (!asset) throw new Error("No matching ffmpeg build found on BtbN/FFmpeg-Builds");
console.log(`Downloading ${asset.name}`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const file = path.join(work, asset.name);
writeFileSync(file, Buffer.from(await (await fetch(asset.browser_download_url)).arrayBuffer()));
// Windows' own tar (bsdtar) opens zips; a Git Bash tar earlier on PATH would not. Relative names avoid "D:" read as a host.
const tar = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
execFileSync(tar, ["-xf", asset.name], { cwd: work, stdio: "inherit" });
const dir = readdirSync(work).map((d) => path.join(work, d)).find((d) => existsSync(path.join(d, "bin", `ffmpeg${exe}`)));
if (!dir) throw new Error("The ffmpeg download has no bin/ffmpeg");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of [`ffmpeg${exe}`, `ffprobe${exe}`]) cpSync(path.join(dir, "bin", f), path.join(out, f));
cpSync(path.join(dir, "LICENSE.txt"), path.join(out, "LICENSE.txt"));
writeFileSync(path.join(out, "README.txt"), `ffmpeg and ffprobe from ${asset.name}\nhttps://github.com/BtbN/FFmpeg-Builds (GPL v3; source: https://ffmpeg.org/download.html)\nSous Chef runs them as separate programs. If ffmpeg is installed on your system, Sous Chef uses that one instead.\n`);
rmSync(work, { recursive: true, force: true });
console.log(`ffmpeg in ${out}`);

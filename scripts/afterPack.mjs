import fs from "node:fs";
import path from "node:path";
import { rcedit } from "rcedit";

function packageDir(projectDir, name) {
  const dir = path.join(projectDir, "node_modules", ...name.split("/"));
  return fs.existsSync(path.join(dir, "package.json")) ? dir : "";
}

function collectRuntimePackages(projectDir) {
  const queue = ["@cursor/sdk", "zod"];
  const optional = new Set();
  const seen = new Set();
  const packages = [];

  const sdkDir = packageDir(projectDir, "@cursor/sdk");
  if (sdkDir) {
    const sdkPkg = JSON.parse(
      fs.readFileSync(path.join(sdkDir, "package.json"), "utf8"),
    );
    for (const name of Object.keys(sdkPkg.optionalDependencies ?? {})) {
      if (name.includes(process.platform) || name.includes("win32")) {
        queue.push(name);
        optional.add(name);
      }
    }
  }

  while (queue.length > 0) {
    const name = queue.shift();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const dir = packageDir(projectDir, name);
    if (!dir) {
      if (optional.has(name)) continue;
      throw new Error(`打包 Cursor 运行时缺少依赖 ${name}`);
    }
    packages.push({ name, dir });
    const pkg = JSON.parse(
      fs.readFileSync(path.join(dir, "package.json"), "utf8"),
    );
    for (const dep of [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
    ]) {
      queue.push(dep);
    }
    for (const dep of Object.keys(pkg.optionalDependencies ?? {})) {
      optional.add(dep);
      if (dep.includes(process.platform)) queue.push(dep);
    }
  }

  return packages;
}

function stageCursorAiRuntime(context) {
  const projectDir = context.packager.projectDir;
  const destRoot = path.join(context.appOutDir, "resources", "cursor-ai");
  const workerSrc = path.join(projectDir, "scripts", "cursor-ai-worker.mjs");
  fs.mkdirSync(destRoot, { recursive: true });
  fs.copyFileSync(workerSrc, path.join(destRoot, "cursor-ai-worker.mjs"));

  const nodeModules = path.join(destRoot, "node_modules");
  fs.rmSync(nodeModules, { recursive: true, force: true });
  for (const pkg of collectRuntimePackages(projectDir)) {
    const dest = path.join(nodeModules, ...pkg.name.split("/"));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(pkg.dir, dest, { recursive: true, dereference: true });
  }
}

/** @param {import('electron-builder').AfterPackContext} context */
export default async function afterPack(context) {
  stageCursorAiRuntime(context);
  if (context.electronPlatformName !== "win32") return;

  const exePath = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.exe`,
  );
  const iconPath = path.join(
    context.packager.projectDir,
    "resources",
    "icon.ico",
  );

  await rcedit(exePath, {
    icon: iconPath,
    "version-string": {
      CompanyName: "BiliLoft",
      FileDescription: "BiliLoft",
      ProductName: "BiliLoft",
    },
  });
}

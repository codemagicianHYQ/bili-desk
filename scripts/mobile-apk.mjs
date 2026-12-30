import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const win = process.platform === "win32";
const env = { ...process.env };
if (
  !env.ANDROID_HOME &&
  !env.ANDROID_SDK_ROOT &&
  !fs.existsSync("android/local.properties")
) {
  const guess = win
    ? path.join(env.LOCALAPPDATA ?? "", "Android", "Sdk")
    : path.join(
        os.homedir(),
        process.platform === "darwin" ? "Library/Android/sdk" : "Android/Sdk",
      );
  if (fs.existsSync(guess)) env.ANDROID_HOME = guess;
}

const run = (cmd, args, cwd = ".") => {
  const r = spawnSync(cmd, args, { cwd, env, stdio: "inherit", shell: win });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run("npm", ["run", "mobile:sync"]);
run(win ? "gradlew.bat" : "./gradlew", ["assembleDebug"], "android");

const { version } = JSON.parse(fs.readFileSync("package.json", "utf8"));
fs.mkdirSync("release", { recursive: true });
const out = path.resolve("release", `BiliLoft-${version}-android.apk`);
fs.copyFileSync("android/app/build/outputs/apk/debug/app-debug.apk", out);
console.log(`APK: ${out}`);

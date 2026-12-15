/**
 * 浏览器登录 Cursor，把 SDK 凭据写到 ~/.cursor/sdk/auth.json
 * 之后 bili-desk「Cursor」提供方可留空 API Key。
 *
 *   node ./scripts/cursor-ai-login.mjs
 */
import { Cursor } from "@cursor/sdk";

const status = await Cursor.auth.status();
if (status.status === "logged-in") {
  console.log("已登录 Cursor SDK：", status.email || "(无邮箱字段)");
  console.log("可直接在 BiliLoft 设置里选「Cursor」并保存（Key 可留空）。");
  process.exit(0);
}

console.log("即将打开浏览器登录 Cursor…");
const result = await Cursor.auth.login({
  apiKeyName: "bili-desk-local",
});
console.log("登录成功：", result.email || "(ok)");
console.log("凭据已写入本机 SDK auth；重启 BiliLoft 后选「Cursor」即可试跑。");

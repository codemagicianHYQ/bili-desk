// @ts-ignore 运行时由 vite.mobile.config.ts 映射到 src/mobile-runtime
import { startMobileApp } from "@mobile-runtime";

startMobileApp(async () => {
  const shell = await import("./shell");
  return { ...shell, mount: () => import("../main") };
});

// @ts-ignore 运行时由 vite.web.config.ts 映射到 src/mobile-runtime
import { startWebApp } from "@mobile-runtime";

startWebApp(() => import("../main"));

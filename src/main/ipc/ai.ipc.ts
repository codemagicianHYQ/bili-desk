import { ipcMain } from "electron";
import { IPC } from "@shared/ipc-channels";
import { aiService } from "../services/ai-service";
import { buildCommentAiPortrait } from "../services/comment-ai-portrait";
import { listCursorModels } from "../services/cursor-ai";
import { classifyEngine } from "../services/classify-engine";
import { taxonomyRepo } from "../db/repositories/taxonomy";
import type { AiConfig, UpClassifyMode } from "@shared/types";

export function registerAiIpc(): void {
  ipcMain.handle(IPC.AI_CONFIG_GET, () => aiService.getConfig());
  ipcMain.handle(IPC.AI_CONFIG_SET, (_e, config: Partial<AiConfig>) =>
    aiService.setConfig(config),
  );
  ipcMain.handle(IPC.AI_TEST, () => aiService.testConnection());
  ipcMain.handle(IPC.AI_RUN_UP_CLASSIFY, (_e, mode?: UpClassifyMode) => {
    const taskId = classifyEngine.startUpClassification(
      mode === "deep" ? "deep" : "shallow",
    );
    return { taskId };
  });
  ipcMain.handle(IPC.AI_UP_CLASSIFY_INFO, () =>
    classifyEngine.getUpClassifyInfo(),
  );
  ipcMain.handle(IPC.AI_TASK_STATUS, (_e, taskId: number) =>
    taxonomyRepo.getTask(taskId),
  );
  ipcMain.handle(
    IPC.AI_COMMENT_PORTRAIT,
    (_e, input: { oid: string | number; type?: number; title?: string }) =>
      buildCommentAiPortrait(input ?? { oid: 0 }),
  );
  ipcMain.handle(IPC.AI_CURSOR_MODELS, (_e, apiKey?: string) => {
    const config = aiService.getConfig();
    const key = String(apiKey ?? config.apiKey ?? "").trim();
    return listCursorModels(key || undefined);
  });
}

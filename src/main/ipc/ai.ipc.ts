import { ipcMain } from "electron";
import { IPC } from "@shared/ipc-channels";
import { aiService } from "../services/ai-service";
import { buildCommentAiPortrait } from "../services/comment-ai-portrait";
import { listCursorModels, toPlainCursorError } from "../services/cursor-ai";
import { classifyEngine } from "../services/classify-engine";
import { taxonomyRepo } from "../db/repositories/taxonomy";
import type { AiConfig, UpClassifyMode } from "@shared/types";

function wrapIpc<T>(fn: () => Promise<T> | T): Promise<T> {
  return Promise.resolve()
    .then(() => fn())
    .catch((err) => {
      // 禁止把 SDK 的 ConfigurationError 原样丢进 IPC（structured clone 可能打崩主进程）
      throw toPlainCursorError(err);
    });
}

export function registerAiIpc(): void {
  ipcMain.handle(IPC.AI_CONFIG_GET, () => aiService.getConfig());
  ipcMain.handle(IPC.AI_CONFIG_SET, (_e, config: Partial<AiConfig>) =>
    aiService.setConfig(config),
  );
  ipcMain.handle(IPC.AI_TEST, () =>
    wrapIpc(async () => {
      try {
        return await aiService.testConnection();
      } catch (err) {
        return {
          ok: false as const,
          message: toPlainCursorError(err).message,
        };
      }
    }),
  );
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
    (
      event,
      input: {
        oid: string | number;
        type?: number;
        title?: string;
        sample?: { pages?: number; maxLines?: number };
      },
    ) =>
      wrapIpc(() =>
        buildCommentAiPortrait(input ?? { oid: 0 }, (progress) => {
          try {
            if (!event.sender.isDestroyed()) {
              event.sender.send(IPC.AI_COMMENT_PORTRAIT_PROGRESS, progress);
            }
          } catch {
            // sender 已销毁时忽略
          }
        }),
      ),
  );
  ipcMain.handle(IPC.AI_CURSOR_MODELS, (_e, apiKey?: string) =>
    wrapIpc(async () => {
      try {
        const config = aiService.getConfig();
        const key = String(apiKey ?? config.apiKey ?? "").trim();
        return await listCursorModels(key || undefined);
      } catch (err) {
        // 模型列表失败时不要打崩应用：回空列表，错误交给渲染进程用 modelsError 展示
        // 但 IPC 仍需要知道失败——改成抛普通 Error（可序列化）
        throw toPlainCursorError(err, "拉取 Cursor 模型失败");
      }
    }),
  );
}

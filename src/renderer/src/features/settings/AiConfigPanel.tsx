import { IS_MOBILE, IS_WEB } from "@/lib/platform";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDisplayedError } from "@/lib/ipc-error";
import type { AiConfig, AiProviderId, CursorModelOption } from "@shared/types";
import {
  AI_PROVIDER_PRESETS,
  getAiProviderPreset,
  isCursorProvider,
  normalizeAiProviderId,
} from "@shared/ai-providers";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Check, ExternalLink, Eye, EyeOff, RefreshCw } from "lucide-react";

function emptyAi(): AiConfig {
  if (IS_MOBILE || IS_WEB)
    return {
      provider: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      apiKey: "",
      apiKeys: {},
      model: "deepseek-chat",
    };
  return {
    provider: "cursor",
    baseUrl: "cursor://sdk",
    apiKey: "",
    apiKeys: {},
    model: "composer-2.5",
  };
}

/** 把输入框里的 Key 记回当前平台，保存时整份带上 */
function withCurrentKey(config: AiConfig, provider: AiProviderId): AiConfig {
  const apiKey = config.apiKey.trim();
  return {
    ...config,
    provider,
    apiKey,
    apiKeys: { ...config.apiKeys, [provider]: apiKey },
  };
}

export function AiConfigPanel() {
  const [ai, setAi] = useState<AiConfig>(emptyAi);
  const [configReady, setConfigReady] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [customModel, setCustomModel] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMessage, setTestMessage] = useState("");
  const [cursorModels, setCursorModels] = useState<CursorModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState("");

  useEffect(() => {
    void window.biliDesk.ai.getConfig().then((config) => {
      const provider = normalizeAiProviderId(config.provider, config.baseUrl);
      const preset = getAiProviderPreset(provider);
      setAi({ ...config, provider });
      setCustomModel(
        Boolean(config.model) &&
          !preset.models.includes(config.model) &&
          provider !== "cursor",
      );
      setConfigReady(true);
    });
  }, []);

  const providerId = normalizeAiProviderId(ai.provider, ai.baseUrl);
  const preset = useMemo(() => getAiProviderPreset(providerId), [providerId]);
  const usingCursor = isCursorProvider(providerId, ai.baseUrl);

  const refreshCursorModels = useCallback(
    async (keyOverride?: string) => {
      if (!usingCursor) return;
      setLoadingModels(true);
      setModelsError("");
      try {
        // 只传 Key 给 list，绝不在刷新时写回空配置（否则会把已保存 Key 冲掉）
        const key = (keyOverride ?? ai.apiKey).trim() || undefined;
        const list = await window.biliDesk.ai.listCursorModels(key);
        setCursorModels(list);
        if (list.length === 0) {
          setModelsError("账号下暂无可用模型目录，可手动填写模型 ID");
        }
      } catch (err) {
        setCursorModels([]);
        setModelsError(
          formatDisplayedError(err, undefined, "拉取 Cursor 模型列表失败"),
        );
      } finally {
        setLoadingModels(false);
      }
    },
    [ai.apiKey, usingCursor],
  );

  useEffect(() => {
    if (!configReady || !usingCursor) {
      if (!usingCursor) {
        setCursorModels([]);
        setModelsError("");
      }
      return;
    }
    void refreshCursorModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configReady, usingCursor]);

  const modelOptions = useMemo(() => {
    if (usingCursor && cursorModels.length > 0) {
      return cursorModels.map((item) => ({
        id: item.id,
        label: item.displayName || item.id,
        title: item.description || item.id,
      }));
    }
    return preset.models.map((id) => ({
      id,
      label: id,
      title: id,
    }));
  }, [usingCursor, cursorModels, preset.models]);

  const selectProvider = (id: AiProviderId) => {
    if (id === providerId) return;
    const next = getAiProviderPreset(id);
    setAi((prev) => {
      const stashed = withCurrentKey(prev, providerId);
      const customBaseUrl =
        providerId === "custom" ? prev.baseUrl.trim() : prev.customBaseUrl;
      return {
        ...stashed,
        provider: id,
        customBaseUrl,
        baseUrl: id === "custom" ? (customBaseUrl ?? "") : next.baseUrl,
        model:
          id === "custom"
            ? providerId === "cursor"
              ? ""
              : prev.model
            : next.models.includes(prev.model)
              ? prev.model
              : (next.models[0] ?? prev.model),
        apiKey: stashed.apiKeys?.[id] ?? "",
      };
    });
    setShowKey(false);
    setCustomModel(id === "custom");
    setTestMessage("");
  };

  const saveAi = async () => {
    const next = await window.biliDesk.ai.setConfig({
      ...withCurrentKey(ai, providerId),
      baseUrl: ai.baseUrl.trim(),
      model: ai.model.trim(),
    });
    setAi(next);
    setSaved(true);
    setTestMessage("");
    window.setTimeout(() => setSaved(false), 2000);
  };

  const testAi = async () => {
    setTesting(true);
    setTestMessage("");
    try {
      await window.biliDesk.ai.setConfig({
        ...withCurrentKey(ai, providerId),
        baseUrl: ai.baseUrl.trim(),
        model: ai.model.trim(),
      });
      const result = await window.biliDesk.ai.testConnection();
      if (result.ok) {
        setTestMessage(`连通成功：${result.reply}`);
        setSaved(true);
        window.setTimeout(() => setSaved(false), 2000);
      } else {
        setTestMessage(result.message);
      }
    } catch (err) {
      setTestMessage(formatDisplayedError(err, undefined, "测试失败"));
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {IS_MOBILE || IS_WEB ? (
          "填写 DeepSeek、OpenAI、Claude、Gemini 等平台的 API Key 后即可使用评论画像和智能分组。Key 只保存在本机。未配置时，UP 分组只跑本地规则。"
        ) : (
          <>
            目前可先选「Cursor（试跑）」跑通评论画像等能力。也可以填
            OpenAI、Claude、Gemini、Grok 等平台的 Key。Cursor 的 Key
            可留空（读环境变量 CURSOR_API_KEY，或本机执行 npm run
            ai:cursor-login）。未配置可用模型时，UP 分组仍只跑本地规则。
          </>
        )}
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        {AI_PROVIDER_PRESETS.map((item) => {
          const active = providerId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectProvider(item.id)}
              className={cn(
                "rounded-xl border px-3 py-3 text-left transition-colors",
                active
                  ? "border-primary bg-primary/10"
                  : "border-border bg-card/60 hover:border-primary/40 hover:bg-secondary/40",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{item.label}</span>
                {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </button>
          );
        })}
      </div>

      <div className="space-y-4 rounded-xl border border-border bg-card/60 p-5">
        <label className="block space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">API Base URL</span>
            {preset.docsUrl && (
              <a
                href={preset.docsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
              >
                获取 Key
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <input
            className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-primary/50"
            value={ai.baseUrl}
            onChange={(e) =>
              setAi({
                ...ai,
                provider: providerId === "custom" ? "custom" : providerId,
                baseUrl: e.target.value,
              })
            }
            placeholder={preset.baseUrl || "https://api.example.com/v1"}
            disabled={
              providerId === "cursor" ||
              (providerId !== "custom" && Boolean(preset.baseUrl))
            }
          />
          {providerId === "cursor" ? (
            <p className="text-[11px] text-muted-foreground">
              Cursor 不走 OpenAI 兼容 HTTP，由主进程调用 @cursor/sdk（tools
              关闭，只返回文本）。
            </p>
          ) : providerId !== "custom" && preset.baseUrl ? (
            <p className="text-[11px] text-muted-foreground">
              当前为 {preset.label} 官方地址。若要用中转，请选「自定义」。
            </p>
          ) : null}
        </label>

        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">
            API Key{preset.local ? "（可选）" : ""}
          </span>
          <div className="relative">
            <input
              type={showKey ? "text" : "password"}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 pr-10 font-mono text-sm outline-none focus:border-primary/50"
              value={ai.apiKey}
              onChange={(e) => setAi({ ...ai, apiKey: e.target.value })}
              placeholder={preset.placeholderKey ?? "sk-..."}
              autoComplete="off"
            />
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? "隐藏 Key" : "显示 Key"}
            >
              {showKey ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </label>

        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">模型</span>
            <div className="flex items-center gap-2">
              {usingCursor && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline disabled:opacity-50"
                  disabled={loadingModels}
                  onClick={() => void refreshCursorModels()}
                >
                  <RefreshCw
                    className={cn("h-3 w-3", loadingModels && "animate-spin")}
                  />
                  {loadingModels ? "拉取中…" : "刷新模型目录"}
                </button>
              )}
              {modelOptions.length > 0 && (
                <button
                  type="button"
                  className="text-xs text-primary hover:underline"
                  onClick={() => setCustomModel((v) => !v)}
                >
                  {customModel ? "选列表模型" : "手动填写"}
                </button>
              )}
            </div>
          </div>
          {!customModel && modelOptions.length > 0 ? (
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {modelOptions.map((model) => {
                const active = ai.model === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    title={model.title}
                    onClick={() => setAi({ ...ai, model: model.id })}
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                      usingCursor ? "" : "font-mono",
                      active
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    {model.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-primary/50"
              value={ai.model}
              onChange={(e) => setAi({ ...ai, model: e.target.value })}
              placeholder="model-name"
            />
          )}
          {usingCursor && (
            <p className="text-[11px] text-muted-foreground">
              列表来自 Cursor.models.list()，与账号套餐一致；保存 Key
              后点「刷新模型目录」即可同步。也可用手动填写 IDE 里看到的模型 ID。
            </p>
          )}
          {modelsError && (
            <p className="text-[11px] text-amber-500">{modelsError}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {testMessage && (
            <p className="mr-auto max-w-md text-xs text-muted-foreground">
              {testMessage}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={testing}
            onClick={() => void testAi()}
          >
            {testing ? "测试中..." : "测试连通"}
          </Button>
          <Button type="button" onClick={() => void saveAi()}>
            {saved ? "已保存" : "保存 AI 配置"}
          </Button>
        </div>
      </div>
    </section>
  );
}

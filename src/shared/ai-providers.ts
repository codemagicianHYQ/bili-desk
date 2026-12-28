/** OpenAI 兼容接口的主流平台预设（设置页 + 主进程共用） */

export type AiProviderId =
  | "cursor"
  | "openai"
  | "claude"
  | "gemini"
  | "grok"
  | "deepseek"
  | "qwen"
  | "zhipu"
  | "moonshot"
  | "ollama"
  | "custom";

export interface AiProviderPreset {
  id: AiProviderId;
  label: string;
  description: string;
  baseUrl: string;
  /** 推荐模型，第一项为默认 */
  models: string[];
  /** 申请 Key / 文档 */
  docsUrl?: string;
  /** 本地部署，Key 可留空 */
  local?: boolean;
  placeholderKey?: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "cursor",
    label: "Cursor（试跑）",
    description:
      "走本机 Cursor SDK，先跑通评论画像等；Key 可留空（读 CURSOR_API_KEY / SDK 登录）",
    baseUrl: "cursor://sdk",
    // 静态兜底；设置页会再调 Cursor.models.list() 拉账号真实目录
    models: [
      "auto",
      "composer-2.5",
      "claude-4.6-sonnet",
      "claude-4.6-opus",
      "gpt-5.2",
      "gemini-3.1-pro",
      "grok-4.20",
    ],
    docsUrl: "https://cursor.com/dashboard/integrations",
    local: true,
    placeholderKey: "cursor_... 或留空",
  },
  {
    id: "openai",
    label: "OpenAI",
    description: "官方 GPT，需可访问 api.openai.com",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-5.6-terra", "gpt-5.6-sol", "gpt-5.6-luna", "gpt-5.4-mini"],
    docsUrl: "https://platform.openai.com/api-keys",
    placeholderKey: "sk-...",
  },
  {
    id: "claude",
    label: "Claude",
    description: "Anthropic 官方接口，适合长文本和归纳",
    baseUrl: "https://api.anthropic.com",
    models: [
      "claude-sonnet-5-6",
      "claude-opus-5-6",
      "claude-haiku-5-5",
      "claude-fable-5-2",
    ],
    docsUrl: "https://console.anthropic.com/settings/keys",
    placeholderKey: "sk-ant-...",
  },
  {
    id: "gemini",
    label: "Gemini",
    description: "Google AI Studio 的 OpenAI 兼容接口",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    models: [
      "gemini-4-neon",
      "gemini-4-hydrogen",
      "gemini-4-carbon",
      "gemini-helium",
    ],
    docsUrl: "https://aistudio.google.com/apikey",
    placeholderKey: "AIza...",
  },
  {
    id: "grok",
    label: "Grok",
    description: "xAI 官方接口，需选 Grok API 的 Key",
    baseUrl: "https://api.x.ai/v1",
    models: ["grok-4.7", "grok-4.6", "grok-4.5"],
    docsUrl: "https://console.x.ai/",
    placeholderKey: "xai-...",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    description: "性价比高，适合分组与长文本",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
    docsUrl: "https://platform.deepseek.com/api_keys",
    placeholderKey: "sk-...",
  },
  {
    id: "qwen",
    label: "通义千问",
    description: "阿里云 DashScope 兼容模式",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: ["qwen-plus", "qwen-turbo", "qwen-max", "qwen-long"],
    docsUrl: "https://bailian.console.aliyun.com/",
    placeholderKey: "sk-...",
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    description: "智谱开放平台 OpenAI 兼容接口",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-4-flash", "glm-4-air", "glm-4-plus", "glm-4.5-flash"],
    docsUrl: "https://open.bigmodel.cn/usercenter/apikeys",
    placeholderKey: "...",
  },
  {
    id: "moonshot",
    label: "Moonshot / Kimi",
    description: "月之暗面，长上下文表现好",
    baseUrl: "https://api.moonshot.cn/v1",
    models: [
      "kimi-latest",
      "moonshot-v1-8k",
      "moonshot-v1-32k",
      "moonshot-v1-128k",
    ],
    docsUrl: "https://platform.moonshot.cn/console/api-keys",
    placeholderKey: "sk-...",
  },
  {
    id: "ollama",
    label: "Ollama（本地）",
    description: "本机 Ollama，无需 Key",
    baseUrl: "http://127.0.0.1:11434/v1",
    models: ["llama3.2", "qwen2.5", "deepseek-r1"],
    docsUrl: "https://ollama.com/",
    local: true,
    placeholderKey: "可留空",
  },
  {
    id: "custom",
    label: "自定义",
    description: "任意 OpenAI 兼容网关 / 中转",
    baseUrl: "",
    models: [],
    placeholderKey: "sk-...",
  },
];

export function getAiProviderPreset(
  id: AiProviderId | string | undefined,
): AiProviderPreset {
  return (
    AI_PROVIDER_PRESETS.find((item) => item.id === id) ??
    AI_PROVIDER_PRESETS.find((item) => item.id === "custom")!
  );
}

/** 根据已保存的 baseUrl 反推平台（旧配置无 provider 时用） */
export function inferAiProviderId(baseUrl: string): AiProviderId {
  const url = baseUrl.trim().toLowerCase();
  if (!url) return "custom";
  if (url.startsWith("cursor://") || url.includes("cursor.sh")) return "cursor";
  if (url.includes("deepseek.com")) return "deepseek";
  if (url.includes("api.openai.com")) return "openai";
  if (url.includes("anthropic.com")) return "claude";
  if (url.includes("generativelanguage.googleapis.com")) return "gemini";
  if (url.includes("api.x.ai") || url.includes("api.grok.com")) return "grok";
  if (url.includes("dashscope.aliyuncs.com")) return "qwen";
  if (url.includes("bigmodel.cn")) return "zhipu";
  if (url.includes("moonshot.cn")) return "moonshot";
  if (url.includes("11434") || url.includes("ollama")) return "ollama";
  return "custom";
}

/** 旧配置里的豆包 / 硅基流动已下架，改走自定义并保留原地址 */
export function normalizeAiProviderId(
  provider: string | undefined,
  baseUrl: string,
): AiProviderId {
  if (provider === "doubao" || provider === "siliconflow") return "custom";
  if (AI_PROVIDER_PRESETS.some((item) => item.id === provider)) {
    return provider as AiProviderId;
  }
  return inferAiProviderId(baseUrl);
}

export function isClaudeProvider(
  provider: AiProviderId | string | undefined,
  baseUrl?: string,
): boolean {
  if (provider === "claude") return true;
  return (baseUrl ?? "").toLowerCase().includes("anthropic.com");
}

/** 是否走 Cursor SDK（非 OpenAI 兼容 HTTP） */
export function isCursorProvider(
  provider: AiProviderId | string | undefined,
  baseUrl?: string,
): boolean {
  if (provider === "cursor") return true;
  const url = (baseUrl ?? "").trim().toLowerCase();
  return url.startsWith("cursor://");
}

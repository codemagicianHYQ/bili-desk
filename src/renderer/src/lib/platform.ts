/** 安卓入口在加载界面前写入该标记；桌面端恒为 false */
export const IS_MOBILE: boolean =
  typeof document !== "undefined" &&
  document.documentElement.classList.contains("bili-mobile");

/** 网页入口写入该标记；桌面端和安卓端为 false */
export const IS_WEB: boolean =
  typeof document !== "undefined" &&
  document.documentElement.classList.contains("bili-web");

export interface MobileBridge {
  isNative: boolean;
  sdk: number;
  openExternal(o: {
    url: string;
    package?: string;
  }): Promise<{ opened: boolean }>;
  share(o: { text: string }): Promise<void>;
  copy(o: { text: string }): Promise<void>;
  toast(o: { text: string }): Promise<void>;
  setChrome(o: { color: string; light: boolean }): Promise<void>;
  setKeepAwake(o: { on: boolean }): Promise<void>;
  enterPip(o: { width: number; height: number }): Promise<{ ok: boolean }>;
  level(o: {
    kind: "volume" | "brightness";
    value?: number;
  }): Promise<{ value: number }>;
  takeLink(): Promise<{ link: string }>;
  moveToBack(): Promise<void>;
  saveFile(o: {
    name: string;
    mime?: string;
    base64?: string;
    url?: string;
  }): Promise<{ path: string }>;
  addListener(
    event: string,
    cb: (data: any) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  resolveSharedLink(text: string): Promise<string | null>;
  flush(): void;
}

export function mobile(): MobileBridge {
  return (window as unknown as { biliMobile: MobileBridge }).biliMobile;
}

export function mobileToast(text: string): void {
  if (IS_MOBILE) void mobile().toast({ text });
}

export function canGoBack(): boolean {
  if (!IS_MOBILE) return window.history.length > 1;
  return ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
}

export function isPhoneWidth(): boolean {
  return IS_MOBILE && Math.min(window.innerWidth, window.innerHeight) < 600;
}

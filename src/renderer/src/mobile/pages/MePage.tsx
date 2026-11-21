import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import QRCode from "qrcode";
import { Clock, History, LogOut, Settings, Users } from "lucide-react";
import {
  createLoginQr,
  currentUserId,
  getNavFace,
  getNavName,
  isLoggedIn,
  logout,
  pollLogin,
} from "../api";

const ENTRIES = [
  { to: "/history", label: "历史", desc: "最近看过的视频", icon: History },
  { to: "/watch-later", label: "稍后再看", desc: "待看清单", icon: Clock },
  { to: "/following", label: "关注", desc: "关注的 UP", icon: Users },
  { to: "/settings", label: "设置", desc: "基础说明", icon: Settings },
];

export function MePage() {
  const navigate = useNavigate();
  const [logged, setLogged] = useState(isLoggedIn());
  const [name, setName] = useState("");
  const [face, setFace] = useState("");
  const [qr, setQr] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!logged) {
      setName("");
      setFace("");
      return;
    }
    void getNavName()
      .then(setName)
      .catch(() => setName(""));
    void getNavFace()
      .then(setFace)
      .catch(() => setFace(""));
  }, [logged]);

  const start = async () => {
    setStatus("正在获取二维码...");
    setQr("");
    try {
      const login = await createLoginQr();
      setQr(await QRCode.toDataURL(login.url, { margin: 1, width: 240 }));
      setStatus("请用另一台手机的 B 站 App 扫码");
      for (let i = 0; i < 45; i += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        const state = await pollLogin(login.key, login.mode);
        if (state === "scanned") setStatus("已扫码，请在 B 站 App 里确认");
        if (state === "ok") {
          setLogged(true);
          setQr("");
          setStatus("登录成功");
          return;
        }
        if (state === "expired") {
          setStatus("二维码过期了，点下面再试一次");
          return;
        }
      }
      setStatus("等待超时，再试一次");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "登录失败");
    }
  };

  return (
    <section className="h-full overflow-y-auto pb-6">
      <div className="relative overflow-hidden px-4 pb-8 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(0,174,236,0.28),transparent_55%),radial-gradient(circle_at_90%_10%,rgba(251,114,153,0.18),transparent_40%)]" />
        <div className="relative">
          <h1 className="mb-4 text-xl font-semibold tracking-tight">我的</h1>
          {logged ? (
            <div className="flex items-center gap-3 rounded-3xl border border-white/5 bg-card/80 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.25)] backdrop-blur">
              {face ? (
                <img
                  src={face}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-full object-cover ring-2 ring-primary/40"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-lg font-semibold">
                  {(name || "U").slice(0, 1)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-semibold">
                  {name || `UID ${currentUserId()}`}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  UID {currentUserId()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout();
                  setLogged(false);
                  setStatus("已退出");
                }}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-2 text-xs text-muted-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                退出
              </button>
            </div>
          ) : (
            <div className="rounded-3xl border border-white/5 bg-card/80 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.25)] backdrop-blur">
              <p className="text-base font-medium">登录 B 站账号</p>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                登录后可看动态、收藏、历史、稍后再看和消息通知。
              </p>
              <button
                type="button"
                onClick={() => void start()}
                className="mt-4 w-full rounded-2xl bg-primary py-3 text-sm font-medium text-primary-foreground"
              >
                扫码登录
              </button>
              {qr && (
                <div className="mt-4 flex flex-col items-center">
                  <img
                    src={qr}
                    alt="登录二维码"
                    className="w-52 rounded-2xl bg-white p-3"
                  />
                  <p className="mt-2 text-xs text-muted-foreground">
                    用另一台设备打开 B 站扫一扫
                  </p>
                </div>
              )}
            </div>
          )}
          {status && (
            <p className="mt-3 text-sm leading-5 text-muted-foreground">
              {status}
            </p>
          )}
        </div>
      </div>

      <div className="px-4">
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">
          常用功能
        </h2>
        <p className="mb-3 text-xs leading-5 text-muted-foreground">
          收藏在底栏 · 消息在首页右上角 · 推荐/直播/热门在首页顶栏
        </p>
        <div className="grid grid-cols-2 gap-3">
          {ENTRIES.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className="rounded-3xl border border-white/5 bg-card p-4 text-left transition active:scale-[0.98]"
              >
                <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="block text-sm font-semibold">
                  {item.label}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {item.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

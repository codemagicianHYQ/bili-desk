import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Activity, Bookmark, Clock, Flame, History, Home, Layers, LayoutGrid, LogIn, MessageCircle, Radio, Settings, ShieldAlert, UserCircle2, Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { startDynamicsUpdatePolling, useDynamicsUpdateStore } from "@/stores/dynamics-update-store";
import { BiliImage } from "@/components/ui/bili-image";
import { APP_OVERLAY_ZCLASS, OverlayPortal } from "@/components/ui/overlay-portal";
import { CLOSE_NAV_EVENT, ROOT_TABS } from "./shell";

const TABS = [
  { to: "/", icon: Home, label: "首页" },
  { to: "/dynamics", icon: Radio, label: "动态" },
  { to: "/messages", icon: MessageCircle, label: "消息" },
  { to: "/me", icon: UserCircle2, label: "我的" },
];

const MORE = [
  { to: "/popular", icon: Flame, label: "热门" },
  { to: "/favorites", icon: Bookmark, label: "收藏" },
  { to: "/history", icon: History, label: "历史记录" },
  { to: "/watch-later", icon: Clock, label: "稍后再看" },
  { to: "/following", icon: Users, label: "关注" },
  { to: "/collections", icon: Layers, label: "合集" },
  { to: "/integrity", icon: ShieldAlert, label: "失效检测" },
  { to: "/up-activity", icon: Activity, label: "UP活跃" },
  { to: "/settings", icon: Settings, label: "设置" },
];

export function MobileNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const dynamicsUpdate = useDynamicsUpdateStore((s) => s.count);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const mid = user?.isLogin ? user.mid : 0;

  useEffect(() => {
    if (!mid) {
      setUnread(0);
      return;
    }
    let stop = false;
    const load = () => {
      if (document.hidden) return;
      window.biliDesk.bili
        .getMessageUnread()
        .then((d) => !stop && setUnread(d.reply + d.at + d.like + d.sys + d.chat + d.group + d.dustbin))
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener("bilidesk:msg-unread", load);
    document.addEventListener("visibilitychange", load);
    const stopPolling = startDynamicsUpdatePolling();
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener("bilidesk:msg-unread", load);
      document.removeEventListener("visibilitychange", load);
      stopPolling?.();
    };
  }, [mid]);

  useEffect(() => {
    document.documentElement.classList.toggle("m-nav-open", open);
    const close = () => setOpen(false);
    window.addEventListener(CLOSE_NAV_EVENT, close);
    return () => {
      window.removeEventListener(CLOSE_NAV_EVENT, close);
      document.documentElement.classList.remove("m-nav-open");
    };
  }, [open]);

  const isRoot = ROOT_TABS.includes(pathname);
  const inMore = MORE.some((m) => m.to === pathname);

  const go = (to: string) => {
    setOpen(false);
    if (to === pathname) {
      document.querySelectorAll<HTMLElement>(".bili-page-layer.is-active *").forEach((el) => {
        if (el.scrollTop > 0) el.scrollTo({ top: 0, behavior: "smooth" });
      });
      return;
    }
    // 底栏之间切换不堆叠历史
    navigate(to, { replace: ROOT_TABS.includes(to) && isRoot });
  };

  const badge = (n: number) => (n > 0 ? <span className="m-badge">{n > 99 ? "99+" : n}</span> : null);

  return (
    <>
      <nav data-app-chrome data-mobile-nav className={cn(!isRoot && !inMore && "m-nav-hidden")}>
        {TABS.slice(0, 2).map(renderTab)}
        <button type="button" className={cn("m-tab", (inMore || open) && "active")} onClick={() => setOpen((v) => !v)}>
          <LayoutGrid className="h-5 w-5" />
          <span>发现</span>
        </button>
        {TABS.slice(2).map(renderTab)}
      </nav>
      {open && (
        <OverlayPortal>
          <div className={cn("m-sheet-scrim fixed inset-0", APP_OVERLAY_ZCLASS)} onClick={() => setOpen(false)}>
            <div className="m-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="m-sheet-grip" />
              <button type="button" className="m-sheet-user" onClick={() => go(user?.isLogin ? "/me" : "/login")}>
                {user?.isLogin && user.face ? (
                  <BiliImage src={user.face} alt="" className="h-10 w-10 rounded-full object-cover" />
                ) : (
                  <span className="m-sheet-icon !mb-0"><LogIn className="h-5 w-5" /></span>
                )}
                <span className="min-w-0 flex-1 truncate text-left font-medium">{user?.isLogin ? user.name : "登录 B 站账号"}</span>
                <span className="text-sm font-semibold">Bili<span className="text-primary">Loft</span></span>
              </button>
              <div className="m-sheet-grid">
                {MORE.map(({ to, icon: Icon, label }) => (
                  <button key={to} type="button" className={cn("m-sheet-item", pathname === to && "active")} onClick={() => go(to)}>
                    <span className="m-sheet-icon"><Icon className="h-5 w-5" /></span>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );

  function renderTab({ to, icon: Icon, label }: (typeof TABS)[number]) {
    return (
      <button key={to} type="button" className={cn("m-tab", pathname === to && "active")} onClick={() => go(to)}>
        <span className="relative">
          <Icon className="h-5 w-5" />
          {to === "/dynamics" && badge(dynamicsUpdate)}
          {to === "/messages" && badge(unread)}
        </span>
        <span>{label}</span>
      </button>
    );
  }
}

import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Bookmark, Home, Radio, UserRound } from "lucide-react";
import { DynamicsPage } from "./pages/DynamicsPage";
import { FavoritesPage } from "./pages/FavoritesPage";
import { FollowingPage } from "./pages/FollowingPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { LivePage } from "./pages/LivePage";
import { MePage } from "./pages/MePage";
import { MessagesPage } from "./pages/MessagesPage";
import { SettingsPage } from "./pages/SettingsPage";
import { UpPage } from "./pages/UpPage";
import { VideoPage } from "./pages/VideoPage";
import { WatchLaterPage } from "./pages/WatchLaterPage";

const TABS = [
  { to: "/", label: "首页", icon: Home, end: true },
  { to: "/dynamics", label: "动态", icon: Radio },
  { to: "/favorites", label: "收藏", icon: Bookmark },
  { to: "/me", label: "我的", icon: UserRound },
] as const;

const HIDE_TAB_PREFIXES = [
  "/video/",
  "/up/",
  "/live/",
  "/history",
  "/watch-later",
  "/following",
  "/messages",
  "/settings",
];

function MobileShell() {
  const location = useLocation();
  const hideTab = HIDE_TAB_PREFIXES.some((prefix) =>
    location.pathname.startsWith(prefix),
  );

  return (
    <div className="flex h-full flex-col bg-background">
      <main className="min-h-0 flex-1 overflow-hidden">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/dynamics" element={<DynamicsPage />} />
          <Route path="/favorites" element={<FavoritesPage tab />} />
          <Route path="/me" element={<MePage />} />
          <Route path="/video/:bvid" element={<VideoPage />} />
          <Route path="/up/:mid" element={<UpPage />} />
          <Route path="/live/:roomId" element={<LivePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/watch-later" element={<WatchLaterPage />} />
          <Route path="/following" element={<FollowingPage />} />
          <Route path="/messages" element={<MessagesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </main>
      {!hideTab && (
        <nav className="grid grid-cols-4 border-t border-border/80 bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={"end" in tab ? tab.end : false}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-0.5 py-2 text-[11px] ${
                    isActive ? "text-primary" : "text-muted-foreground"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-5 w-5 ${isActive ? "stroke-[2.4]" : ""}`}
                    />
                    <span>{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export function MobileApp() {
  return <MobileShell />;
}

import { IS_MOBILE, canGoBack, mobile, mobileToast } from "@/lib/platform";
import { Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ArrowLeft, Eye, EyeOff, RefreshCw, UserCircle2 } from "lucide-react";
import { REFRESH_DONE_EVENT } from "@/lib/page-refresh";
import { Button } from "@/components/ui/button";
import { BiliImage } from "@/components/ui/bili-image";
import { HomeGridLayoutPicker } from "@/components/layout/HomeGridLayoutPicker";
import { ThemeCustomizer } from "@/components/layout/ThemeCustomizer";
import { SlidingTrack } from "@/components/ui/sliding-track";
import { useAppStore } from "@/stores/app-store";
import { useFavoritesStore } from "@/stores/favorites-store";
import { useFollowingStore } from "@/stores/following-store";
import { useHomeFeedStore } from "@/stores/home-feed-store";
import { useHomeLiveStore } from "@/stores/home-live-store";
import { useHomeSearchStore } from "@/stores/home-search-store";
import { useHomeTabStore } from "@/stores/home-tab-store";
import { useWatchLaterStore } from "@/stores/watch-later-store";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

interface TopBarProps {
  title: string;
  subtitle?: string;
}

export function TopBar({ title, subtitle }: TopBarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAppStore((state) => state.user);
  const incognitoMode = useAppStore((state) => state.incognitoMode);
  const setIncognitoMode = useAppStore((state) => state.setIncognitoMode);
  const homeRefresh = useHomeFeedStore((state) => state.refresh);
  const homeRefreshing = useHomeFeedStore((state) => state.refreshing);
  const homeLiveRefresh = useHomeLiveStore((state) => state.refresh);
  const homeLiveRefreshing = useHomeLiveStore((state) => state.refreshing);
  const homeTab = useHomeTabStore((state) => state.tab);
  const setHomeTab = useHomeTabStore((state) => state.setTab);
  const searchQuery = useHomeSearchStore((state) => state.query);
  const searchOrder = useHomeSearchStore((state) => state.order);
  const followingRefresh = useFollowingStore((state) => state.refresh);
  const followingRefreshing = useFollowingStore((state) => state.refreshing);
  const favoritesRefresh = useFavoritesStore((state) => state.refresh);
  const favoritesRefreshing = useFavoritesStore((state) => state.refreshing);
  const watchLaterRefresh = useWatchLaterStore((state) => state.refresh);
  const watchLaterRefreshing = useWatchLaterStore((state) => state.refreshing);
  const [eventRefreshPath, setEventRefreshPath] = useState<string | null>(null);

  const isHome = location.pathname === "/";
  const isHomeLive = isHome && homeTab === "live";
  const isHomeBangumi = isHome && homeTab === "bangumi";
  const isHomeRegion = isHome && homeTab === "region";
  const isSearching = isHome && homeTab === "video" && searchQuery.length > 0;
  const isFollowing = location.pathname === "/following";
  const isFavorites = location.pathname === "/favorites";
  const isWatchLater = location.pathname === "/watch-later";
  const isDynamics = location.pathname === "/dynamics";
  const isHistory = location.pathname === "/history";
  const isPopular = location.pathname === "/popular";
  const isCollections = location.pathname === "/collections";
  const isMessages = location.pathname === "/messages";
  const isUpSpace = location.pathname.startsWith("/up/");
  const isVideo = location.pathname.startsWith("/video/");
  const isLive = location.pathname.startsWith("/live/");
  const showBack = IS_MOBILE
    ? !["/", "/dynamics", "/messages", "/me"].includes(location.pathname) &&
      !isVideo &&
      !isLive
    : isVideo || isLive;
  const shareUrl = !IS_MOBILE
    ? ""
    : isLive
        ? `https://live.bilibili.com/${location.pathname.slice(6)}`
        : isUpSpace
          ? `https://space.bilibili.com/${location.pathname.slice(4)}`
          : location.pathname.startsWith("/dynamic/")
            ? `https://t.bilibili.com/${location.pathname.slice(9)}`
            : "";
  const showRefresh =
    isHome ||
    isFollowing ||
    isFavorites ||
    isWatchLater ||
    isDynamics ||
    isHistory ||
    isPopular ||
    isCollections ||
    isMessages ||
    isVideo ||
    isLive;
  const showGridPicker =
    !IS_MOBILE && ((isHome && !isHomeBangumi) || isWatchLater || isUpSpace);
  const homeTabs = [
    { id: "video" as const, label: "视频" },
    { id: "region" as const, label: "分区" },
    { id: "live" as const, label: "直播" },
    { id: "bangumi" as const, label: "番剧" },
  ];

  const refreshing =
    isHomeBangumi || isHomeRegion
      ? eventRefreshPath === location.pathname
      : isHome
        ? isHomeLive
          ? homeLiveRefreshing
          : homeRefreshing
        : isFollowing
          ? followingRefreshing
          : isFavorites
            ? favoritesRefreshing
            : isWatchLater
              ? watchLaterRefreshing
              : eventRefreshPath === location.pathname;

  useEffect(() => {
    if (!eventRefreshPath) return;
    const done = () => setEventRefreshPath(null);
    const timer = window.setTimeout(done, 30_000);
    window.addEventListener(REFRESH_DONE_EVENT, done);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(REFRESH_DONE_EVENT, done);
    };
  }, [eventRefreshPath]);

  const dispatchPageRefresh = (name: string) => {
    setEventRefreshPath(location.pathname);
    window.dispatchEvent(new CustomEvent(name));
  };

  const handleRefresh = () => {
    if (isSearching) {
      setEventRefreshPath(location.pathname);
      window.dispatchEvent(
        new CustomEvent("bilidesk:refresh-search", {
          detail: { query: searchQuery, order: searchOrder },
        }),
      );
      return;
    }
    if (isHomeRegion) dispatchPageRefresh("bilidesk:refresh-region");
    else if (isHomeBangumi) dispatchPageRefresh("bilidesk:refresh-bangumi");
    else if (isHomeLive) void homeLiveRefresh();
    else if (isHome) void homeRefresh();
    else if (isFollowing) void followingRefresh();
    else if (isFavorites) void favoritesRefresh();
    else if (isWatchLater) void watchLaterRefresh();
    else if (isDynamics) {
      dispatchPageRefresh("bilidesk:refresh-dynamics");
    } else if (isHistory) {
      dispatchPageRefresh("bilidesk:refresh-history");
    } else if (isPopular) {
      dispatchPageRefresh("bilidesk:refresh-popular");
    } else if (isCollections) {
      dispatchPageRefresh("bilidesk:refresh-collections");
    } else if (isMessages) {
      dispatchPageRefresh("bilidesk:refresh-messages");
    } else if (isVideo) {
      dispatchPageRefresh("bilidesk:refresh-video");
    } else if (isLive) {
      dispatchPageRefresh("bilidesk:refresh-live");
    }
  };

  const handleBack = () => {
    if (canGoBack()) {
      navigate(-1);
      return;
    }
    navigate("/");
  };

  const refreshLabel = isHomeRegion
    ? "刷新分区"
    : isHomeBangumi
      ? "刷新番剧"
      : isSearching
        ? "刷新搜索结果"
        : isHomeLive
          ? "刷新直播"
          : isHome
            ? "刷新推荐"
            : isFollowing
              ? "刷新关注"
              : isFavorites
                ? "刷新收藏"
                : isDynamics
                  ? "刷新动态"
                  : isHistory
                    ? "刷新历史"
                    : isPopular
                      ? "刷新热门"
                      : isCollections
                        ? "刷新合集"
                        : isMessages
                          ? "刷新消息"
                          : isVideo
                            ? "刷新播放器"
                            : isLive
                              ? "刷新直播"
                              : "刷新稍后再看";

  if (IS_MOBILE && (isVideo || isLive)) return null;

  return (
    <header
      data-app-chrome
      data-app-topbar
      className="bili-glass flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-6"
    >
      <div className="flex min-w-0 items-center gap-3">
        {showBack && (
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 gap-1.5"
            onClick={handleBack}
            aria-label={IS_MOBILE ? "返回" : undefined}
          >
            <ArrowLeft className="h-4 w-4" />
            {!IS_MOBILE && "返回"}
          </Button>
        )}
        {isHome && (
          <SlidingTrack
            activeId={homeTab}
            indicator="segment"
            className="flex shrink-0 items-center gap-0.5 rounded-full bg-secondary/50 p-0.5"
          >
            {homeTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-slide-id={tab.id}
                onClick={() => setHomeTab(tab.id)}
                className={cn(
                  "relative z-[1] rounded-full px-3.5 py-1 text-sm font-medium transition-colors duration-200",
                  homeTab === tab.id
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </SlidingTrack>
        )}
        <div className="flex min-w-0 items-center gap-2">
          {!isHome && (
            <div className="min-w-0">
              <h2 className="text-base font-semibold">{title}</h2>
              {subtitle && !IS_MOBILE && (
                <p className="text-xs text-muted-foreground">{subtitle}</p>
              )}
            </div>
          )}
          {showRefresh && (
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0"
              disabled={refreshing}
              onClick={handleRefresh}
              data-refresh-button
              aria-label={refreshLabel}
              title={refreshLabel}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {shareUrl && (
          <Button variant="ghost" size="icon" aria-label="分享" onClick={() => void mobile().share({ text: shareUrl })}>
            <Share2 className="h-4 w-4" />
          </Button>
        )}
        {!IS_MOBILE && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            "gap-1.5",
            incognitoMode
              ? "text-primary hover:text-primary"
              : "text-muted-foreground",
          )}
          onClick={() => {
            setIncognitoMode(!incognitoMode);
            mobileToast(incognitoMode ? "无痕模式已关闭" : "无痕模式已开启，观看不写入历史");
          }}
          aria-label={incognitoMode ? "关闭无痕模式" : "开启无痕模式"}
          title={
            incognitoMode
              ? "无痕模式开启中：观看不会写入 B 站历史"
              : "开启无痕模式：本机观看不同步到 B 站历史"
          }
        >
          {incognitoMode ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">
            {incognitoMode ? "无痕中" : "无痕"}
          </span>
        </Button>
        )}

        {showGridPicker && <HomeGridLayoutPicker />}
        {isFavorites && !IS_MOBILE && <HomeGridLayoutPicker target="favorites" />}
        {(!IS_MOBILE || location.pathname === "/me") && <ThemeCustomizer />}

        {IS_MOBILE && user?.isLogin ? null : user?.isLogin ? (
          <Link to="/me">
            <Button variant="ghost" size="sm" className="gap-2">
              {user.face ? (
                <BiliImage
                  src={user.face}
                  alt=""
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <UserCircle2 className="h-5 w-5" />
              )}
              <span className="max-w-24 truncate">{user.name}</span>
            </Button>
          </Link>
        ) : (
          <Link to="/login">
            <Button variant="ghost" size="sm" className="gap-2">
              <UserCircle2 className="h-5 w-5" />
              <span className="m-hide">未登录</span>
            </Button>
          </Link>
        )}
      </div>
    </header>
  );
}

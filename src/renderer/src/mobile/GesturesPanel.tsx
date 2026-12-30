const GESTURES: Array<[string, string]> = [
  ["列表下拉", "在列表顶部下拉刷新当前页面"],
  ["再次点底栏", "回到当前页面顶部"],
  ["双击画面", "播放 / 暂停"],
  ["长按画面", "临时 2 倍速播放"],
  ["画面左右滑动", "调整播放进度"],
  ["全屏左侧上下滑", "调整屏幕亮度"],
  ["全屏右侧上下滑", "调整媒体音量"],
  ["长按点赞", "一键三连"],
  ["长按私信会话", "打开会话菜单"],
  ["长按分组后拖动", "调整关注分组、收藏夹的顺序或归属"],
  ["长按用户头像", "查看用户名片"],
  ["看图时", "左右滑切换、双指或双击缩放、下滑关闭"],
  ["从其他 App 分享", "把 B 站链接分享给 BiliLoft 即可直接打开"],
];

export function GesturesPanel() {
  return (
    <section className="rounded-xl border border-border bg-card/60 px-4">
      {GESTURES.map(([k, v]) => (
        <div key={k} className="flex items-start justify-between gap-4 border-b border-border/70 py-3.5 text-sm last:border-b-0">
          <span className="shrink-0 font-medium">{k}</span>
          <span className="text-right text-xs leading-5 text-muted-foreground">{v}</span>
        </div>
      ))}
    </section>
  );
}

import { PageHeader } from "../components/PageHeader";

export function SettingsPage() {
  return (
    <div>
      <PageHeader title="设置" />
      <div className="space-y-3 px-4 py-4">
        <div className="rounded-2xl bg-card p-4 text-sm text-muted-foreground">
          第一批只保留基础说明。主题、弹幕、AI、黑名单等会在后续批次补齐。
        </div>
        <div className="rounded-2xl bg-card p-4 text-sm">
          <p>当前版本：手机端第一批</p>
          <p className="mt-2 text-muted-foreground">
            播放依赖本机补 Referer；登录状态保存在本机 Cookie 罐。
          </p>
        </div>
      </div>
    </div>
  );
}

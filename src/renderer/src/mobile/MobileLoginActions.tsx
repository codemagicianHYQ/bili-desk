import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { mobile, mobileToast } from "@/lib/platform";

export function MobileLoginActions({ url }: { url: string }) {
  const openInApp = async () => {
    const link = `bilibili://browser/?url=${encodeURIComponent(url)}`;
    const { opened } = await mobile().openExternal({ url: link, package: "tv.danmaku.bili" });
    if (!opened) mobileToast("未找到哔哩哔哩 App，可保存二维码或用其他设备扫码");
  };
  const save = async () => {
    try {
      const data = await QRCode.toDataURL(url, { width: 600, margin: 4 });
      await mobile().saveFile({ name: `bililoft-login-${Date.now()}.png`, mime: "image/png", base64: data.split(",")[1] });
      mobileToast("已存到相册，在 B 站扫一扫里从相册选择");
    } catch (err) {
      mobileToast(err instanceof Error ? err.message : "保存失败");
    }
  };
  return (
    <div className="space-y-2">
      <Button className="h-11 w-full" onClick={() => void openInApp()}>在本机 B 站 App 中确认</Button>
      <Button variant="secondary" className="h-11 w-full" onClick={() => void save()}>保存二维码到相册</Button>
      <p className="text-xs leading-5 text-muted-foreground">确认后返回 BiliLoft 会自动登录；也可以用另一台设备直接扫码。</p>
    </div>
  );
}

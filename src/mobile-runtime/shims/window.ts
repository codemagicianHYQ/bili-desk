import { IPC } from "@shared/ipc-channels";
import { native } from "../native";
import { emit } from "./electron";

let fullscreen = false;

export const applyWindowGlassEffect = () => false;
export const isWindowFullscreen = () => fullscreen;
export const getWindowState = () => ({ maximized: false, fullscreen });
export const toggleWindowMaximize = getWindowState;

export async function setWindowFullscreen(_win: unknown, on: boolean): Promise<boolean> {
  const video = document.querySelector<HTMLVideoElement>(".bili-page-layer.is-active video") ?? document.querySelector("video");
  const portrait = Boolean(video && video.videoHeight > video.videoWidth);
  fullscreen = on;
  await native.setFullscreen({ on, landscape: !portrait });
  emit(IPC.APP_FULLSCREEN_CHANGED, on);
  return on;
}

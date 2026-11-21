export interface MobileVideo {
  bvid: string;
  aid: number;
  title: string;
  cover: string;
  duration: number;
  play: number;
  author: string;
  mid: number;
  cid: number;
  progress?: number;
}

export interface MobilePlay {
  bvid: string;
  aid: number;
  cid: number;
  title: string;
  desc: string;
  author: string;
  mid: number;
  face: string;
  cover: string;
  url: string;
  quality: number;
  like: number;
  coin: number;
  favorite: number;
  reply: number;
  duration: number;
  chargeExclusive: boolean;
  chargePreview: boolean;
  chargeSubtitle: string;
}

export interface MobileRelation {
  liked: boolean;
  coined: boolean;
  favorited: boolean;
  coins: number;
}

export interface MobileComment {
  rpid: number;
  mid: number;
  name: string;
  face: string;
  content: string;
  like: number;
  ctime: number;
  replies: number;
}

export interface MobileDynamic {
  id: string;
  mid: number;
  name: string;
  face: string;
  text: string;
  time: number;
  bvid?: string;
  cover?: string;
  title?: string;
  liveRoomId?: number;
}

export interface MobileUser {
  mid: number;
  name: string;
  face: string;
  sign: string;
  fans: number;
  videos: number;
  isLive: boolean;
  roomId?: number;
}

export interface MobileUpProfile {
  mid: number;
  name: string;
  face: string;
  sign: string;
  fans: number;
  following: number;
  videos: number;
  isLive: boolean;
  roomId?: number;
  followed: boolean;
}

export interface MobileFavFolder {
  id: number;
  title: string;
  count: number;
  cover: string;
}

export interface MobileNotice {
  id: string;
  kind: "reply" | "at" | "like";
  title: string;
  content: string;
  time: number;
  bvid?: string;
  aid?: number;
  subjectId?: string;
}

export interface MobileLiveRoom {
  roomId: number;
  title: string;
  cover: string;
  uname: string;
  online: number;
  liveStatus: number;
  url: string;
}

/** 首页直播 Tab 列表项（未拉播放地址） */
export interface MobileLiveCard {
  roomId: number;
  title: string;
  cover: string;
  uname: string;
  face: string;
  online: number;
  areaName: string;
}

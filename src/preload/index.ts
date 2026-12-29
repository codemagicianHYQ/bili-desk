import { contextBridge, ipcRenderer } from "electron";
import { IPC } from "@shared/ipc-channels";
import type {
  AiConfig,
  BangumiIndexQuery,
  SearchArticleOrder,
  SearchOrder,
  SearchUserOrder,
  SearchUserTypeFilter,
  SearchMediaKind,
  SearchLiveOrder,
  AddCoinPayload,
  RecommendDislikePayload,
  DanmakuCloudConfig,
  SendDanmakuPayload,
  PostCommandGradePayload,
  PostCommandVotePayload,
  WatchHeartbeatPayload,
  Theme,
  DynamicFeedType,
  HistoryCursor,
  HistoryFeedType,
  HistoryFilters,
  IntegrityScanProgress,
  CollectionClassifyProgress,
  CollectionClassifyMode,
  IntegrityScanScope,
  UpActivityArchive,
  UpActivityScanProgress,
  UpGroupSelection,
  UpGroupTreeNode,
  UpVideosOrder,
  VideoItem,
  MessageFeedKind,
  MessageSessionFilter,
  FollowingOrder,
  UpClassifyMode,
  MessageSettings,
  BinaryImageFile,
  ChatShareCard,
  DanmakuFilterKind,
  DynamicPublishOptions,
  WindowState,
  FootprintListQuery,
  FootprintSyncKinds,
  FootprintSyncProgress,
  UpPortraitProgress,
  CommentAiPortraitProgress,
} from "@shared/types";

const fullscreenChangeCallbacks = new Set<(on: boolean) => void>();
let fullscreenIpcBound = false;
const navigateCallbacks = new Set<(path: string) => void>();
let navigateIpcBound = false;
const integrityProgressCallbacks = new Set<
  (progress: IntegrityScanProgress) => void
>();
let integrityProgressIpcBound = false;
const upActivityProgressCallbacks = new Set<
  (progress: UpActivityScanProgress) => void
>();
let upActivityProgressIpcBound = false;
const footprintProgressCallbacks = new Set<
  (progress: FootprintSyncProgress) => void
>();
let footprintProgressIpcBound = false;
const upPortraitProgressCallbacks = new Set<
  (progress: UpPortraitProgress) => void
>();
let upPortraitProgressIpcBound = false;

function subscribeFullscreenChange(callback: (on: boolean) => void) {
  if (!fullscreenIpcBound) {
    fullscreenIpcBound = true;
    ipcRenderer.on(IPC.APP_FULLSCREEN_CHANGED, (_event, on: boolean) => {
      const value = Boolean(on);
      for (const cb of fullscreenChangeCallbacks) {
        cb(value);
      }
    });
  }
  fullscreenChangeCallbacks.add(callback);
  return () => {
    fullscreenChangeCallbacks.delete(callback);
  };
}

const windowStateCallbacks = new Set<(state: WindowState) => void>();
let windowStateIpcBound = false;

function subscribeWindowState(callback: (state: WindowState) => void) {
  if (!windowStateIpcBound) {
    windowStateIpcBound = true;
    ipcRenderer.on(
      IPC.APP_WINDOW_STATE_CHANGED,
      (_event, state: WindowState) => {
        for (const cb of windowStateCallbacks) cb(state);
      },
    );
  }
  windowStateCallbacks.add(callback);
  return () => {
    windowStateCallbacks.delete(callback);
  };
}

function subscribeNavigate(callback: (path: string) => void) {
  if (!navigateIpcBound) {
    navigateIpcBound = true;
    ipcRenderer.on(IPC.APP_NAVIGATE, (_event, path: string) => {
      const next = String(path ?? "").trim();
      if (!next.startsWith("/")) return;
      for (const cb of navigateCallbacks) {
        cb(next);
      }
    });
  }
  navigateCallbacks.add(callback);
  return () => {
    navigateCallbacks.delete(callback);
  };
}

function subscribeIntegrityProgress(
  callback: (progress: IntegrityScanProgress) => void,
) {
  if (!integrityProgressIpcBound) {
    integrityProgressIpcBound = true;
    ipcRenderer.on(
      IPC.BILI_INTEGRITY_PROGRESS,
      (_event, progress: IntegrityScanProgress) => {
        for (const cb of integrityProgressCallbacks) {
          cb(progress);
        }
      },
    );
  }
  integrityProgressCallbacks.add(callback);
  return () => {
    integrityProgressCallbacks.delete(callback);
  };
}

function subscribeUpActivityProgress(
  callback: (progress: UpActivityScanProgress) => void,
) {
  if (!upActivityProgressIpcBound) {
    upActivityProgressIpcBound = true;
    ipcRenderer.on(
      IPC.BILI_UP_ACTIVITY_PROGRESS,
      (_event, progress: UpActivityScanProgress) => {
        for (const cb of upActivityProgressCallbacks) {
          cb(progress);
        }
      },
    );
  }
  upActivityProgressCallbacks.add(callback);
  return () => {
    upActivityProgressCallbacks.delete(callback);
  };
}

function subscribeFootprintProgress(
  callback: (progress: FootprintSyncProgress) => void,
) {
  if (!footprintProgressIpcBound) {
    footprintProgressIpcBound = true;
    ipcRenderer.on(
      IPC.BILI_FOOTPRINT_PROGRESS,
      (_event, progress: FootprintSyncProgress) => {
        for (const cb of footprintProgressCallbacks) {
          cb(progress);
        }
      },
    );
  }
  footprintProgressCallbacks.add(callback);
  return () => {
    footprintProgressCallbacks.delete(callback);
  };
}

function subscribeUpPortraitProgress(
  callback: (progress: UpPortraitProgress) => void,
) {
  if (!upPortraitProgressIpcBound) {
    upPortraitProgressIpcBound = true;
    ipcRenderer.on(
      IPC.TAXONOMY_UP_PORTRAIT_PROGRESS,
      (_event, progress: UpPortraitProgress) => {
        for (const cb of upPortraitProgressCallbacks) {
          cb(progress);
        }
      },
    );
  }
  upPortraitProgressCallbacks.add(callback);
  return () => {
    upPortraitProgressCallbacks.delete(callback);
  };
}

const api = {
  auth: {
    getQrCode: () => ipcRenderer.invoke(IPC.AUTH_GET_QR),
    pollLogin: (qrcodeKey: string) =>
      ipcRenderer.invoke(IPC.AUTH_POLL, qrcodeKey),
    logout: () => ipcRenderer.invoke(IPC.AUTH_LOGOUT),
    getStatus: () => ipcRenderer.invoke(IPC.AUTH_STATUS),
  },
  bili: {
    getRecommend: (options?: {
      freshIdx?: number;
      freshIdx1h?: number;
      ps?: number;
    }) =>
      options
        ? ipcRenderer.invoke(IPC.BILI_RECOMMEND, options)
        : ipcRenderer.invoke(IPC.BILI_RECOMMEND),
    getPopularVideos: (page?: number) =>
      ipcRenderer.invoke(IPC.BILI_POPULAR, page ?? 1),
    getAllPopularVideos: () => ipcRenderer.invoke(IPC.BILI_POPULAR_ALL),
    getWeeklySeriesList: () => ipcRenderer.invoke(IPC.BILI_WEEKLY_SERIES_LIST),
    getWeeklySeries: (number: number) =>
      ipcRenderer.invoke(IPC.BILI_WEEKLY_SERIES, number),
    getPreciousVideos: () => ipcRenderer.invoke(IPC.BILI_PRECIOUS),
    getRankingVideos: (rid?: number) =>
      ipcRenderer.invoke(IPC.BILI_RANKING, rid ?? 0),
    getMusicRankPeriods: () => ipcRenderer.invoke(IPC.BILI_MUSIC_RANK_PERIODS),
    getMusicRankList: (listId: number) =>
      ipcRenderer.invoke(IPC.BILI_MUSIC_RANK_LIST, listId),
    getLiveRecommend: (page?: number) =>
      page == null
        ? ipcRenderer.invoke(IPC.BILI_LIVE_RECOMMEND)
        : ipcRenderer.invoke(IPC.BILI_LIVE_RECOMMEND, page),
    getLiveAreas: () => ipcRenderer.invoke(IPC.BILI_LIVE_AREAS),
    getLiveAreaRooms: (parentAreaId: number, areaId: number, page: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_AREA_ROOMS, parentAreaId, areaId, page),
    getLiveSuperChats: (roomId: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_SUPER_CHATS, roomId),
    getBangumiTimeline: (type: 1 | 4) =>
      ipcRenderer.invoke(IPC.BILI_BANGUMI_TIMELINE, type),
    getBangumiIndexCondition: (seasonType: number) =>
      ipcRenderer.invoke(IPC.BILI_BANGUMI_INDEX_CONDITION, seasonType),
    getBangumiIndex: (query: BangumiIndexQuery) =>
      ipcRenderer.invoke(IPC.BILI_BANGUMI_INDEX, query),
    getFollowingLives: () => ipcRenderer.invoke(IPC.BILI_LIVE_FOLLOWING),
    getLiveRoom: (roomId: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_ROOM, roomId),
    getLivePlayUrl: (roomId: number, qn?: number) =>
      qn == null
        ? ipcRenderer.invoke(IPC.BILI_LIVE_PLAY_URL, roomId)
        : ipcRenderer.invoke(IPC.BILI_LIVE_PLAY_URL, roomId, qn),
    getLiveDanmuInfo: (roomId: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_DANMU_INFO, roomId),
    getLiveDanmuHistory: (roomId: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_DANMU_HISTORY, roomId),
    getLiveEmotes: (roomId: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_EMOTES, roomId),
    sendLiveDanmu: (roomId: number, message: string, color?: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_DANMU_SEND, roomId, message, color),
    extra: (method: string, ...args: unknown[]) =>
      ipcRenderer.invoke(IPC.BILI_EXTRA, method, ...args),
    getLiveRoomViewers: (roomId: number, uid?: number) =>
      ipcRenderer.invoke(IPC.BILI_LIVE_ROOM_VIEWERS, roomId, uid),
    getVideo: (bvid: string) => ipcRenderer.invoke(IPC.BILI_VIDEO, bvid),
    getRelatedVideos: (bvid: string) =>
      ipcRenderer.invoke(IPC.BILI_RELATED_VIDEOS, bvid),
    getVideoOnlineTotal: (aid: number, cid: number, bvid?: string) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_ONLINE, aid, cid, bvid),
    getVideoSubtitles: (bvid: string, cid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_SUBTITLES, bvid, cid),
    getPlayUrl: (
      bvid: string,
      cid: number,
      qn?: number,
      options?: { preferMp4?: boolean },
    ) => ipcRenderer.invoke(IPC.BILI_PLAY_URL, bvid, cid, qn, options),
    fetchMediaRange: (
      url: string,
      range: string | undefined,
      referer: string,
    ) => ipcRenderer.invoke(IPC.BILI_MEDIA_RANGE, url, range, referer),
    getVideoRelation: (bvid: string, aid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_RELATION, bvid, aid),
    tripleVideo: (aid: number, bvid: string) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_TRIPLE, aid, bvid),
    getVideoAiSummary: (bvid: string, cid: number, upMid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_AI_SUMMARY, bvid, cid, upMid),
    dislikeRecommend: (payload: RecommendDislikePayload) =>
      ipcRenderer.invoke(IPC.BILI_RECOMMEND_DISLIKE, payload),
    getMentionSuggest: (keyword: string) =>
      ipcRenderer.invoke(IPC.BILI_MENTION_SUGGEST, keyword),
    getDanmakuHistoryDates: (cid: number, month: string) =>
      ipcRenderer.invoke(IPC.BILI_DM_HISTORY_DATES, cid, month),
    getDanmakuHistory: (cid: number, date: string) =>
      ipcRenderer.invoke(IPC.BILI_DM_HISTORY, cid, date),
    syncDanmakuConfig: (config: DanmakuCloudConfig) =>
      ipcRenderer.invoke(IPC.BILI_DM_CLOUD_CONFIG, config),
    getVideoSnapshot: (bvid: string, cid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_SNAPSHOT, bvid, cid),
    getVipCenter: () => ipcRenderer.invoke(IPC.BILI_VIP_CENTER),
    claimVipExperience: () => ipcRenderer.invoke(IPC.BILI_VIP_EXPERIENCE),
    getVipPrivileges: () => ipcRenderer.invoke(IPC.BILI_VIP_PRIVILEGES),
    receiveVipPrivilege: (type: number) =>
      ipcRenderer.invoke(IPC.BILI_VIP_PRIVILEGE_RECEIVE, type),
    getExpReward: () => ipcRenderer.invoke(IPC.BILI_EXP_REWARD),
    getCoinLog: () => ipcRenderer.invoke(IPC.BILI_COIN_LOG),
    getExpLog: () => ipcRenderer.invoke(IPC.BILI_EXP_LOG),
    getFansMedals: (page?: number) =>
      ipcRenderer.invoke(IPC.BILI_FANS_MEDALS, page ?? 1),
    wearFansMedal: (medalId: number | null) =>
      ipcRenderer.invoke(IPC.BILI_FANS_MEDAL_WEAR, medalId),
    likeVideo: (aid: number, like: boolean) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_LIKE, aid, like),
    dislikeVideo: (aid: number, dislike: boolean) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_DISLIKE, aid, dislike),
    addCoin: (payload: AddCoinPayload) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_COIN, payload),
    shareVideo: (aid: number, bvid: string) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_SHARE, aid, bvid),
    reportWatchHeartbeat: (payload: WatchHeartbeatPayload) =>
      ipcRenderer.invoke(IPC.BILI_WATCH_HEARTBEAT, payload),
    getDanmakuList: (cid: number) =>
      ipcRenderer.invoke(IPC.BILI_DANMAKU_LIST, cid),
    sendDanmaku: (payload: SendDanmakuPayload) =>
      ipcRenderer.invoke(IPC.BILI_DANMAKU_SEND, payload),
    getCommandDanmakuList: (aid: number, cid: number) =>
      ipcRenderer.invoke(IPC.BILI_COMMAND_DANMAKU_LIST, aid, cid),
    postCommandGrade: (payload: PostCommandGradePayload) =>
      ipcRenderer.invoke(IPC.BILI_COMMAND_GRADE_POST, payload),
    postCommandVote: (payload: PostCommandVotePayload) =>
      ipcRenderer.invoke(IPC.BILI_COMMAND_VOTE_POST, payload),
    getDanmakuFilters: () => ipcRenderer.invoke(IPC.BILI_DM_FILTERS),
    addDanmakuFilter: (text: string, kind?: DanmakuFilterKind) =>
      ipcRenderer.invoke(IPC.BILI_DM_FILTER_ADD, text, kind ?? "text"),
    recallDanmaku: (cid: number, dmid: string) =>
      ipcRenderer.invoke(IPC.BILI_DM_RECALL, cid, dmid),
    removeDanmakuFilter: (id: number) =>
      ipcRenderer.invoke(IPC.BILI_DM_FILTER_DEL, id),
    likeDanmaku: (cid: number, dmid: string, like: boolean) =>
      ipcRenderer.invoke(IPC.BILI_DM_LIKE, cid, dmid, like),
    reportDanmaku: (cid: number, dmid: string, reason?: number) =>
      ipcRenderer.invoke(IPC.BILI_DM_REPORT, cid, dmid, reason ?? 11),
    getVideoChapters: (bvid: string, cid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_CHAPTERS, bvid, cid),
    getVideoHeatmap: (bvid: string, cid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_HEATMAP, bvid, cid),
    getArchiveNotes: (aid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_NOTES, aid),
    addArchiveNote: (aid: number, title: string, text: string) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_NOTE_ADD, aid, title, text),
    deleteArchiveNote: (aid: number, noteId: string) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_NOTE_DELETE, aid, noteId),
    downloadVideo: (bvid: string, cid: number, qn?: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_DOWNLOAD, bvid, cid, qn),
    getSeason: (kind: "bangumi" | "cheese", id: number, by?: "season" | "ep") =>
      ipcRenderer.invoke(IPC.BILI_SEASON, kind, id, by ?? "season"),
    getSeasonPlayUrl: (
      kind: "bangumi" | "cheese",
      epId: number,
      cid: number,
      qn?: number,
    ) => ipcRenderer.invoke(IPC.BILI_SEASON_PLAY, kind, epId, cid, qn),
    setSeasonFollow: (
      kind: "bangumi" | "cheese",
      seasonId: number,
      follow: boolean,
    ) => ipcRenderer.invoke(IPC.BILI_SEASON_FOLLOW, kind, seasonId, follow),
    getChannelVideos: (channelId: number, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_CHANNEL_VIDEOS, channelId, page ?? 1),
    getAudioSong: (sid: number) => ipcRenderer.invoke(IPC.BILI_AUDIO_SONG, sid),
    updateMyProfile: (input: { name?: string; sign?: string }) =>
      ipcRenderer.invoke(IPC.BILI_PROFILE_UPDATE, input),
    updateMyFace: (file: BinaryImageFile) =>
      ipcRenderer.invoke(IPC.BILI_PROFILE_FACE, file),
    getWallet: () => ipcRenderer.invoke(IPC.BILI_WALLET),
    classifyTitles: (
      items: Array<{ key: string; title: string; upper?: string }>,
    ) => ipcRenderer.invoke(IPC.BILI_CLASSIFY_TITLES, items),
    getComments: (
      aid: number,
      page?: number,
      sort?: 0 | 1 | 2,
      offset?: string,
      seekRpid?: number,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_COMMENT_LIST,
        aid,
        page ?? 1,
        sort ?? 0,
        offset ?? "",
        seekRpid ?? 0,
      ),
    getCommentReplies: (aid: number, root: number, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_COMMENT_REPLIES, aid, root, page ?? 1),
    addComment: (
      aid: number,
      message: string,
      root?: number,
      parent?: number,
      images?: BinaryImageFile[],
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_COMMENT_ADD,
        aid,
        message,
        root ?? 0,
        parent ?? 0,
        images ?? [],
      ),
    likeComment: (aid: number, rpid: number, like: boolean) =>
      ipcRenderer.invoke(IPC.BILI_COMMENT_LIKE, aid, rpid, like),
    hateComment: (
      oid: string,
      type: number,
      rpid: number | string,
      hate: boolean,
    ) => ipcRenderer.invoke(IPC.BILI_COMMENT_HATE, oid, type, rpid, hate),
    pinComment: (oid: string, type: number, rpid: number, pin: boolean) =>
      ipcRenderer.invoke(IPC.BILI_COMMENT_PIN, oid, type, rpid, pin),
    deleteComment: (oid: string, type: number, rpid: number | string) =>
      ipcRenderer.invoke(IPC.BILI_COMMENT_DELETE, oid, type, rpid),
    reportComment: (
      oid: string,
      type: number,
      rpid: number | string,
      reason: number,
    ) => ipcRenderer.invoke(IPC.BILI_COMMENT_REPORT, oid, type, rpid, reason),
    translateComment: (oid: string, type: number, rpid: number | string) =>
      ipcRenderer.invoke(IPC.BILI_COMMENT_TRANSLATE, oid, type, rpid),
    getReplyEmotes: () => ipcRenderer.invoke(IPC.BILI_REPLY_EMOTES),
    getFavFolders: () => ipcRenderer.invoke(IPC.BILI_FAV_FOLDERS),
    createFavFolder: (payload: {
      title: string;
      intro?: string;
      privacy?: 0 | 1;
    }) => ipcRenderer.invoke(IPC.BILI_FAV_FOLDER_CREATE, payload),
    getFavFolderInfo: (mediaId: number) =>
      ipcRenderer.invoke(IPC.BILI_FAV_FOLDER_INFO, mediaId),
    editFavFolder: (payload: {
      mediaId: number;
      title: string;
      intro?: string;
      privacy?: 0 | 1;
    }) => ipcRenderer.invoke(IPC.BILI_FAV_FOLDER_EDIT, payload),
    deleteFavFolder: (mediaId: number) =>
      ipcRenderer.invoke(IPC.BILI_FAV_FOLDER_DELETE, mediaId),
    sortFavFolders: (mediaIds: number[]) =>
      ipcRenderer.invoke(IPC.BILI_FAV_FOLDER_SORT, mediaIds),
    getVideoFavFolders: (aid: number) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_FAV_FOLDERS, aid),
    suggestFavFolder: (payload: {
      aid?: number;
      title: string;
      intro?: string;
      ownerName?: string;
      folderTitles: string[];
    }) => ipcRenderer.invoke(IPC.BILI_FAV_FOLDER_SUGGEST, payload),
    setVideoFavFolders: (
      aid: number,
      addMediaIds: number[],
      delMediaIds: number[],
    ) =>
      ipcRenderer.invoke(IPC.BILI_VIDEO_FAV_SET, aid, addMediaIds, delMediaIds),
    getFavResources: (
      mediaId: number,
      page?: number,
      riskRetry?: "short" | "long",
      expectedCount?: number,
      keyword?: string,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_FAV_RESOURCES,
        mediaId,
        page,
        riskRetry,
        expectedCount,
        keyword,
      ),
    getAllFavResourcesInFolder: (mediaId: number, keyword?: string) =>
      ipcRenderer.invoke(IPC.BILI_FAV_RESOURCES_ALL, mediaId, keyword ?? ""),
    pullFavFolderResources: (
      mediaId: number,
      options?: {
        keyword?: string;
        expectedCount?: number;
        soft?: boolean;
        seed?: import("@shared/types").FavResource[];
      },
    ) =>
      ipcRenderer.invoke(IPC.BILI_FAV_RESOURCES_PULL, mediaId, options ?? {}),
    removeFavResources: (mediaId: number, aids: number[]) =>
      ipcRenderer.invoke(IPC.BILI_FAV_RESOURCES_REMOVE, mediaId, aids),
    moveFavResources: (
      srcMediaId: number,
      tarMediaId: number,
      aids: number[],
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_FAV_RESOURCES_MOVE,
        srcMediaId,
        tarMediaId,
        aids,
      ),
    cleanFavResources: (mediaId: number) =>
      ipcRenderer.invoke(IPC.BILI_FAV_RESOURCES_CLEAN, mediaId),
    getFollowings: (page?: number, order?: FollowingOrder) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOWINGS, page ?? 1, order ?? "recent"),
    getFollowTags: () => ipcRenderer.invoke(IPC.BILI_FOLLOW_TAGS),
    createFollowTag: (name: string) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_TAG_CREATE, name),
    renameFollowTag: (tagId: number, name: string) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_TAG_RENAME, tagId, name),
    deleteFollowTag: (tagId: number) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_TAG_DELETE, tagId),
    previewFollowTagSync: (followedMids: number[]) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_TAG_SYNC_PREVIEW, followedMids),
    startFollowTagSync: (planId: string) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_TAG_SYNC_START, planId),
    getFollowTagSyncStatus: () =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_TAG_SYNC_STATUS),
    cancelFollowTagSync: () =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_TAG_SYNC_CANCEL),
    getFollowingsInTag: (
      tagId: number,
      page?: number,
      order?: FollowingOrder,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_FOLLOW_TAG_MEMBERS,
        tagId,
        page ?? 1,
        order ?? "recent",
      ),
    getUserRelationList: (
      mid: number,
      type: "followings" | "followers",
      page?: number,
    ) => ipcRenderer.invoke(IPC.BILI_USER_RELATION_LIST, mid, type, page ?? 1),
    getUserFollowTags: (mid: number) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_USER_TAGS, mid),
    setUserFollowTags: (mid: number, tagIds: number[]) =>
      ipcRenderer.invoke(IPC.BILI_FOLLOW_USER_TAGS_SET, mid, tagIds),
    getUpProfile: (mid: number) => ipcRenderer.invoke(IPC.BILI_UP_PROFILE, mid),
    getUpRelation: (mid: number) =>
      ipcRenderer.invoke(IPC.BILI_UP_RELATION, mid),
    modifyFollow: (mid: number, follow: boolean) =>
      ipcRenderer.invoke(IPC.BILI_UP_MODIFY_FOLLOW, mid, follow),
    modifySpecialFollow: (mid: number, special: boolean) =>
      ipcRenderer.invoke(IPC.BILI_UP_MODIFY_SPECIAL, mid, special),
    getBlacklist: (page?: number) =>
      ipcRenderer.invoke(IPC.BILI_BLACKLIST, page ?? 1),
    modifyBlock: (mid: number, block: boolean) =>
      ipcRenderer.invoke(IPC.BILI_UP_MODIFY_BLOCK, mid, block),
    getUpVideos: (
      mid: number,
      page?: number,
      order?: UpVideosOrder,
      keyword?: string,
      specialType?: string,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_UP_VIDEOS,
        mid,
        page ?? 1,
        order ?? "pubdate",
        keyword ?? "",
        specialType ?? "",
      ),
    getUpCourses: (mid: number, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_UP_COURSES, mid, page ?? 1),
    searchVideos: (
      keyword: string,
      page?: number,
      order?: SearchOrder,
      apiStartPage?: number,
      pageSize?: number,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_SEARCH,
        keyword,
        page ?? 1,
        order,
        apiStartPage ?? 1,
        pageSize ?? 30,
      ),
    lookupChargeBadges: (bvids: string[]) =>
      ipcRenderer.invoke(IPC.BILI_CHARGE_BADGES, bvids),
    searchUsers: (
      keyword: string,
      page?: number,
      order?: SearchUserOrder,
      userType?: SearchUserTypeFilter,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_SEARCH_USERS,
        keyword,
        page ?? 1,
        order,
        userType ?? 0,
      ),
    searchArticles: (
      keyword: string,
      page?: number,
      order?: SearchArticleOrder,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_SEARCH_ARTICLES,
        keyword,
        page ?? 1,
        order ?? "totalrank",
      ),
    searchMedia: (keyword: string, kind: SearchMediaKind, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_SEARCH_MEDIA, keyword, kind, page ?? 1),
    searchLiveRooms: (
      keyword: string,
      page?: number,
      order?: SearchLiveOrder,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_SEARCH_LIVE,
        keyword,
        page ?? 1,
        order ?? "online",
      ),
    getSearchSuggest: (term: string) =>
      ipcRenderer.invoke(IPC.BILI_SEARCH_SUGGEST, term),
    getSearchTypeCounts: (keyword: string) =>
      ipcRenderer.invoke(IPC.BILI_SEARCH_TYPE_COUNTS, keyword),
    getToViewList: () => ipcRenderer.invoke(IPC.BILI_TOVIEW_LIST),
    addToView: (
      aid: number,
      bvid: string,
      video?: VideoItem,
      forceLocal?: boolean,
    ) => ipcRenderer.invoke(IPC.BILI_TOVIEW_ADD, aid, bvid, video, forceLocal),
    removeFromToView: (aid: number) =>
      ipcRenderer.invoke(IPC.BILI_TOVIEW_REMOVE, aid),
    clearToView: () => ipcRenderer.invoke(IPC.BILI_TOVIEW_CLEAR),
    getLocalToViewList: () => ipcRenderer.invoke(IPC.BILI_TOVIEW_LOCAL_LIST),
    removeFromLocalToView: (bvid: string) =>
      ipcRenderer.invoke(IPC.BILI_TOVIEW_LOCAL_REMOVE, bvid),
    removeManyFromLocalToView: (bvids: string[]) =>
      ipcRenderer.invoke(IPC.BILI_TOVIEW_LOCAL_REMOVE, bvids),
    scanIntegrity: (scope?: IntegrityScanScope) =>
      ipcRenderer.invoke(IPC.BILI_INTEGRITY_SCAN, scope ?? "favorites"),
    getIntegrityArchive: () => ipcRenderer.invoke(IPC.BILI_INTEGRITY_ARCHIVE),
    dismissInvalidVideo: (id: string) =>
      ipcRenderer.invoke(IPC.BILI_INTEGRITY_DISMISS_VIDEO, id),
    dismissAbnormalFollowing: (mid: number) =>
      ipcRenderer.invoke(IPC.BILI_INTEGRITY_DISMISS_FOLLOWING, mid),
    clearIntegrityArchive: (scope?: IntegrityScanScope) =>
      ipcRenderer.invoke(IPC.BILI_INTEGRITY_CLEAR, scope),
    onIntegrityProgress: (
      callback: (progress: IntegrityScanProgress) => void,
    ) => subscribeIntegrityProgress(callback),
    scanUpActivity: () => ipcRenderer.invoke(IPC.BILI_UP_ACTIVITY_SCAN),
    getUpActivityArchive: () =>
      ipcRenderer.invoke(IPC.BILI_UP_ACTIVITY_ARCHIVE),
    clearUpActivityArchive: () =>
      ipcRenderer.invoke(IPC.BILI_UP_ACTIVITY_CLEAR),
    removeUpActivityRecords: (mids: number[]) =>
      ipcRenderer.invoke(IPC.BILI_UP_ACTIVITY_REMOVE, mids),
    onUpActivityProgress: (
      callback: (progress: UpActivityScanProgress) => void,
    ) => subscribeUpActivityProgress(callback),
    getSpaceDynamics: (mid: number, offset?: string) =>
      ipcRenderer.invoke(IPC.BILI_SPACE_DYNAMICS, mid, offset ?? ""),
    getSpaceOpus: (mid: number, offset?: string) =>
      ipcRenderer.invoke(IPC.BILI_SPACE_OPUS, mid, offset ?? ""),
    getSpaceShowcase: (mid: number) =>
      ipcRenderer.invoke(IPC.BILI_SPACE_SHOWCASE, mid),
    getFollowDynamics: (
      offset?: string,
      type?: DynamicFeedType,
      hostMid?: number,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_FOLLOW_DYNAMICS,
        offset ?? "",
        type ?? "all",
        hostMid ?? 0,
      ),
    getDynamicsUpList: () => ipcRenderer.invoke(IPC.BILI_DYNAMICS_UP_LIST),
    getDynamicsUpdateNum: (baseline?: string) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMICS_UPDATE_NUM, baseline ?? ""),
    getDynamicDetail: (id: string) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_DETAIL, id),
    doDynamicVote: (voteId: string, optionIdxs: number[]) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_VOTE, voteId, optionIdxs),
    likeDynamic: (id: string, like: boolean) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_LIKE, id, like),
    favoriteDynamic: (id: string, favorite: boolean) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_FAV, id, favorite),
    setDynamicTop: (id: string, top: boolean) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_TOP, id, top),
    removeDynamic: (id: string) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_REMOVE, id),
    reportDynamic: (id: string, accusedUid: number, reasonType: number) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_REPORT, id, accusedUid, reasonType),
    equipDynamicCard: (itemId: number) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_EQUIP_CARD, itemId),
    createDynamic: (
      text: string,
      images?: BinaryImageFile[],
      options?: DynamicPublishOptions,
    ) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_CREATE, text, images ?? [], options),
    editDynamic: (
      id: string,
      text: string,
      images?: BinaryImageFile[],
      options?: DynamicPublishOptions,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_DYNAMIC_EDIT,
        id,
        text,
        images ?? [],
        options,
      ),
    setDynamicPrivate: (id: string, privatePub: boolean) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_PRIVATE, id, privatePub),
    searchTopics: (keyword: string) =>
      ipcRenderer.invoke(IPC.BILI_TOPIC_SEARCH, keyword),
    getTopicHead: (topicId: number) =>
      ipcRenderer.invoke(IPC.BILI_TOPIC_HEAD, topicId),
    favoriteTopic: (topicId: number, favorite: boolean) =>
      ipcRenderer.invoke(IPC.BILI_TOPIC_FAV, topicId, favorite),
    repostDynamic: (id: string, text?: string) =>
      ipcRenderer.invoke(IPC.BILI_DYNAMIC_REPOST, id, text ?? ""),
    getHotSearch: () => ipcRenderer.invoke(IPC.BILI_HOT_SEARCH),
    getTopicDynamics: (topicId: number, offset?: string) =>
      ipcRenderer.invoke(IPC.BILI_TOPIC_FEED, topicId, offset ?? ""),
    getArticle: (id: number) => ipcRenderer.invoke(IPC.BILI_ARTICLE_VIEW, id),
    likeArticle: (id: number, like: boolean) =>
      ipcRenderer.invoke(IPC.BILI_ARTICLE_LIKE, id, like),
    coinArticle: (id: number, upMid: number, multiply?: 1 | 2) =>
      ipcRenderer.invoke(IPC.BILI_ARTICLE_COIN, id, upMid, multiply ?? 1),
    favoriteArticle: (id: number, favorite: boolean) =>
      ipcRenderer.invoke(IPC.BILI_ARTICLE_FAV, id, favorite),
    getTargetComments: (
      oid: string,
      type: number,
      page?: number,
      sort?: 0 | 1 | 2,
      offset?: string,
      seekRpid?: number,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_TARGET_COMMENT_LIST,
        oid,
        type,
        page ?? 1,
        sort ?? 0,
        offset ?? "",
        seekRpid ?? 0,
      ),
    getTargetCommentReplies: (
      oid: string,
      type: number,
      root: number,
      page?: number,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_TARGET_COMMENT_REPLIES,
        oid,
        type,
        root,
        page ?? 1,
      ),
    addTargetComment: (
      oid: string,
      type: number,
      message: string,
      root?: number,
      parent?: number,
      images?: BinaryImageFile[],
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_TARGET_COMMENT_ADD,
        oid,
        type,
        message,
        root ?? 0,
        parent ?? 0,
        images ?? [],
      ),
    likeTargetComment: (
      oid: string,
      type: number,
      rpid: number,
      like: boolean,
    ) =>
      ipcRenderer.invoke(IPC.BILI_TARGET_COMMENT_LIKE, oid, type, rpid, like),
    getWatchHistory: (
      type?: HistoryFeedType,
      cursor?: HistoryCursor,
      filters?: HistoryFilters,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_WATCH_HISTORY,
        type ?? "all",
        cursor,
        filters,
      ),
    deleteWatchHistory: (item: {
      business: string;
      oid: number;
      kid?: number;
    }) => ipcRenderer.invoke(IPC.BILI_WATCH_HISTORY_DELETE, item),
    clearWatchHistory: () => ipcRenderer.invoke(IPC.BILI_WATCH_HISTORY_CLEAR),
    getHistoryShadow: () => ipcRenderer.invoke(IPC.BILI_HISTORY_SHADOW_GET),
    setHistoryShadow: (record: boolean) =>
      ipcRenderer.invoke(IPC.BILI_HISTORY_SHADOW_SET, record),
    getUserCollections: (mid: number, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_USER_COLLECTIONS, mid, page ?? 1),
    getSeasonArchives: (mid: number, seasonId: number, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_SEASON_ARCHIVES, mid, seasonId, page ?? 1),
    getSeriesArchives: (mid: number, seriesId: number, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_SERIES_ARCHIVES, mid, seriesId, page ?? 1),
    getBangumiFollowList: (mid: number, type?: 1 | 2, page?: number) =>
      ipcRenderer.invoke(IPC.BILI_BANGUMI_FOLLOW, mid, type ?? 1, page ?? 1),
    getSubscribedCollections: (page?: number) =>
      ipcRenderer.invoke(IPC.BILI_SUBSCRIBED_COLLECTIONS, page ?? 1),
    scanInvalidCollections: () =>
      ipcRenderer.invoke(IPC.BILI_INVALID_COLLECTIONS_SCAN),
    getInvalidCollections: () =>
      ipcRenderer.invoke(IPC.BILI_INVALID_COLLECTIONS_GET),
    cleanInvalidCollections: (seasonIds?: number[]) =>
      ipcRenderer.invoke(IPC.BILI_INVALID_COLLECTIONS_CLEAN, seasonIds),
    getLocalCollections: () => ipcRenderer.invoke(IPC.BILI_COLLECTIONS_LOCAL),
    getCollectionGroups: () => ipcRenderer.invoke(IPC.BILI_COLLECTION_GROUPS),
    classifyCollections: (mode: CollectionClassifyMode) =>
      ipcRenderer.invoke(IPC.BILI_COLLECTION_CLASSIFY, mode),
    setCollectionGroup: (
      key: string,
      group: { l1: string; l2: string } | null,
    ) => ipcRenderer.invoke(IPC.BILI_COLLECTION_GROUP_SET, key, group),
    renameCollectionGroup: (l1: string, l2: string | null, name: string) =>
      ipcRenderer.invoke(IPC.BILI_COLLECTION_GROUP_RENAME, l1, l2, name),
    onCollectionClassifyProgress: (
      callback: (progress: CollectionClassifyProgress) => void,
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        progress: CollectionClassifyProgress,
      ) => callback(progress);
      ipcRenderer.on(IPC.BILI_COLLECTION_CLASSIFY_PROGRESS, listener);
      return () => {
        ipcRenderer.removeListener(
          IPC.BILI_COLLECTION_CLASSIFY_PROGRESS,
          listener,
        );
      };
    },
    getUgcSeasonSubscribed: (seasonId: number) =>
      ipcRenderer.invoke(IPC.BILI_UGC_SEASON_SUBSCRIBED, seasonId),
    setUgcSeasonSubscribe: (seasonId: number, subscribe: boolean) =>
      ipcRenderer.invoke(
        IPC.BILI_UGC_SEASON_SUBSCRIBE_SET,
        seasonId,
        subscribe,
      ),
    getFavVideoMedias: (page?: number) =>
      ipcRenderer.invoke(IPC.BILI_FAV_VIDEO_MEDIAS, page ?? 1),
    getOpusFavorites: (page?: number) =>
      ipcRenderer.invoke(IPC.BILI_OPUS_FAVORITES, page ?? 1),
    getCheeseFollowList: (page?: number, mid?: number) =>
      ipcRenderer.invoke(IPC.BILI_CHEESE_FOLLOW, page ?? 1, mid),
    getUpowerPaidList: () => ipcRenderer.invoke(IPC.BILI_UPOWER_PAID),
    getMessageUnread: () => ipcRenderer.invoke(IPC.BILI_MSG_UNREAD),
    getNewFans: (page?: number) =>
      ipcRenderer.invoke(IPC.BILI_MSG_NEW_FANS, page ?? 1),
    getMessageSessions: (filter?: MessageSessionFilter, endTs?: number) =>
      ipcRenderer.invoke(IPC.BILI_MSG_SESSIONS, filter ?? "all", endTs ?? 0),
    getChatMessages: (
      talkerId: string,
      sessionType: number,
      endSeqno?: string,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_MSG_CHAT,
        talkerId,
        sessionType,
        endSeqno ?? "",
      ),
    sendChatMessage: (talkerId: string, sessionType: number, text: string) =>
      ipcRenderer.invoke(IPC.BILI_MSG_SEND, talkerId, sessionType, text),
    sendChatImage: (
      talkerId: string,
      sessionType: number,
      file: { name: string; mime: string; data: Uint8Array },
    ) =>
      ipcRenderer.invoke(IPC.BILI_MSG_SEND_IMAGE, talkerId, sessionType, file),
    sendChatShare: (
      talkerId: string,
      sessionType: number,
      card: ChatShareCard,
    ) =>
      ipcRenderer.invoke(IPC.BILI_MSG_SEND_SHARE, talkerId, sessionType, card),
    markChatRead: (talkerId: string, sessionType: number, ackSeqno?: string) =>
      ipcRenderer.invoke(
        IPC.BILI_MSG_READ,
        talkerId,
        sessionType,
        ackSeqno ?? "",
      ),
    setChatPinned: (talkerId: string, sessionType: number, pinned: boolean) =>
      ipcRenderer.invoke(
        IPC.BILI_MSG_SESSION_TOP,
        talkerId,
        sessionType,
        pinned,
      ),
    setChatMuted: (talkerId: string, sessionType: number, muted: boolean) =>
      ipcRenderer.invoke(
        IPC.BILI_MSG_SESSION_DND,
        talkerId,
        sessionType,
        muted,
      ),
    removeChatSession: (talkerId: string, sessionType: number) =>
      ipcRenderer.invoke(IPC.BILI_MSG_SESSION_REMOVE, talkerId, sessionType),
    recallChatMessage: (
      talkerId: string,
      sessionType: number,
      msgKey: string,
    ) => ipcRenderer.invoke(IPC.BILI_MSG_RECALL, talkerId, sessionType, msgKey),
    getMessageFeed: (
      kind: MessageFeedKind,
      cursorId?: number,
      cursorTime?: number,
    ) =>
      ipcRenderer.invoke(
        IPC.BILI_MSG_FEED,
        kind,
        cursorId ?? 0,
        cursorTime ?? 0,
      ),
    deleteMessageFeed: (kind: MessageFeedKind, id: string) =>
      ipcRenderer.invoke(IPC.BILI_MSG_FEED_DELETE, kind, id),
    getMyReplies: (cursorId?: number, cursorTime?: number, keyword?: string) =>
      ipcRenderer.invoke(
        IPC.BILI_MSG_MY_REPLIES,
        cursorId ?? 0,
        cursorTime ?? 0,
        keyword ?? "",
      ),
    getSystemNotices: (cursor?: string) =>
      ipcRenderer.invoke(IPC.BILI_MSG_NOTICES, cursor ?? ""),
    getMessageSettings: () => ipcRenderer.invoke(IPC.BILI_MSG_SETTINGS_GET),
    setMessageSettings: (
      patch: Partial<
        Pick<
          MessageSettings,
          "msgNotify" | "showUnfollowed" | "foldUnfollowed" | "foldGroup"
        >
      >,
    ) => ipcRenderer.invoke(IPC.BILI_MSG_SETTINGS_SET, patch),
    addMessageBlockWord: (word: string) =>
      ipcRenderer.invoke(IPC.BILI_MSG_BLOCK_ADD, word),
    removeMessageBlockWord: (word: string) =>
      ipcRenderer.invoke(IPC.BILI_MSG_BLOCK_DEL, word),
    listFootprint: (query: FootprintListQuery) =>
      ipcRenderer.invoke(IPC.BILI_FOOTPRINT_LIST, query),
    syncFootprint: (
      kinds?: FootprintSyncKinds,
      options?: { reset?: boolean },
    ) => ipcRenderer.invoke(IPC.BILI_FOOTPRINT_SYNC, kinds ?? "all", options),
    abortFootprintSync: () => ipcRenderer.invoke(IPC.BILI_FOOTPRINT_SYNC_ABORT),
    getFootprintSyncStatus: () =>
      ipcRenderer.invoke(IPC.BILI_FOOTPRINT_SYNC_STATUS),
    onFootprintProgress: (
      callback: (progress: FootprintSyncProgress) => void,
    ) => subscribeFootprintProgress(callback),
  },
  taxonomy: {
    getTree: () => ipcRenderer.invoke(IPC.TAXONOMY_TREE),
    createL1: (name: string, icon?: string) =>
      icon
        ? ipcRenderer.invoke(IPC.TAXONOMY_L1_CREATE, name, icon)
        : ipcRenderer.invoke(IPC.TAXONOMY_L1_CREATE, name),
    createL2: (categoryL1Id: number, name: string) =>
      ipcRenderer.invoke(IPC.TAXONOMY_L2_CREATE, categoryL1Id, name),
    createL3: (categoryL2Id: number, name: string) =>
      ipcRenderer.invoke(IPC.TAXONOMY_L3_CREATE, categoryL2Id, name),
    updateCategoryName: (level: "l1" | "l2" | "l3", id: number, name: string) =>
      ipcRenderer.invoke(IPC.TAXONOMY_CATEGORY_UPDATE, level, id, name),
    getFavoriteAssignments: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_ASSIGNMENTS),
    removeFavoriteAssignments: (mediaIds: number[]) =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_ASSIGNMENTS_REMOVE, mediaIds),
    reassignFavoriteCategories: (
      mediaIds: number[],
      category: {
        categoryL1Id: number;
        categoryL2Id: number | null;
        categoryL3Id: number | null;
      },
    ) =>
      ipcRenderer.invoke(
        IPC.TAXONOMY_FAV_ASSIGNMENTS_REASSIGN,
        mediaIds,
        category,
      ),
    classifyAllFavorites: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_CLASSIFY_ALL),
    classifyUngroupedFavorites: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_CLASSIFY_UNGROUPED),
    getFavClassifyResume: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_CLASSIFY_RESUME),
    classifyFolderFavorites: (mediaId: number) =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_CLASSIFY_FOLDER, mediaId),
    organizeBiliFavorites: (overrides?: Record<string, string>) =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_ORGANIZE_BILI, overrides),
    mergeDumpFavIntoDefault: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_MERGE_DUMP),
    mergeDuplicateTopicFolders: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_MERGE_DUP_TOPICS),
    getFavTaskStatus: (taskId: number) =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_TASK_STATUS, taskId),
    enrichFavoriteCovers: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_FAV_ENRICH_COVERS),
    getUpGroups: () => ipcRenderer.invoke(IPC.TAXONOMY_UP_GROUPS),
    getUpGroupTree: () => ipcRenderer.invoke(IPC.TAXONOMY_UP_GROUP_TREE),
    createUpGroup: (name: string, color?: string) =>
      color
        ? ipcRenderer.invoke(IPC.TAXONOMY_UP_GROUP_CREATE, name, color)
        : ipcRenderer.invoke(IPC.TAXONOMY_UP_GROUP_CREATE, name),
    getUpGroupMemberMids: (selection: UpGroupSelection) =>
      ipcRenderer.invoke(IPC.TAXONOMY_UP_GROUP_MEMBERS, selection),
    getUpAssignmentPaths: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_UP_ASSIGNMENT_PATHS),
    getUpPortraitGraph: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_UP_PORTRAIT_GRAPH),
    rebuildUpPortraits: () =>
      ipcRenderer.invoke(IPC.TAXONOMY_UP_PORTRAIT_REBUILD),
    onUpPortraitProgress: (callback: (progress: UpPortraitProgress) => void) =>
      subscribeUpPortraitProgress(callback),
    renameUpGroup: (id: number, name: string) =>
      ipcRenderer.invoke(IPC.TAXONOMY_UP_GROUP_RENAME, id, name),
    reorderUpGroups: (ids: number[]) =>
      ipcRenderer.invoke(IPC.TAXONOMY_UP_GROUP_REORDER, ids),
  },
  ai: {
    getConfig: () => ipcRenderer.invoke(IPC.AI_CONFIG_GET),
    setConfig: (config: Partial<AiConfig>) =>
      ipcRenderer.invoke(IPC.AI_CONFIG_SET, config),
    testConnection: () => ipcRenderer.invoke(IPC.AI_TEST),
    runUpClassification: (mode?: UpClassifyMode) =>
      ipcRenderer.invoke(IPC.AI_RUN_UP_CLASSIFY, mode ?? "shallow"),
    getUpClassifyInfo: () => ipcRenderer.invoke(IPC.AI_UP_CLASSIFY_INFO),
    getTaskStatus: (taskId: number) =>
      ipcRenderer.invoke(IPC.AI_TASK_STATUS, taskId),
    summarizeComments: (input: {
      oid: string | number;
      type?: number;
      title?: string;
      sample?: { pages?: number; maxLines?: number };
    }) => ipcRenderer.invoke(IPC.AI_COMMENT_PORTRAIT, input),
    onCommentPortraitProgress: (
      callback: (progress: CommentAiPortraitProgress) => void,
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        progress: CommentAiPortraitProgress,
      ) => callback(progress);
      ipcRenderer.on(IPC.AI_COMMENT_PORTRAIT_PROGRESS, listener);
      return () => {
        ipcRenderer.removeListener(IPC.AI_COMMENT_PORTRAIT_PROGRESS, listener);
      };
    },
    listCursorModels: (apiKey?: string) =>
      ipcRenderer.invoke(IPC.AI_CURSOR_MODELS, apiKey),
  },
  app: {
    getTheme: () => ipcRenderer.invoke(IPC.APP_GET_THEME),
    setTheme: (theme: Theme) => ipcRenderer.invoke(IPC.APP_SET_THEME, theme),
    setThemePreset: (preset: string) =>
      ipcRenderer.invoke(IPC.APP_SET_THEME_PRESET, preset),
    setWindowGlass: (enabled: boolean) =>
      ipcRenderer.invoke(IPC.APP_SET_WINDOW_GLASS, enabled),
    setFullscreen: (on: boolean) =>
      ipcRenderer.invoke(IPC.APP_SET_FULLSCREEN, on),
    isFullscreen: () => ipcRenderer.invoke(IPC.APP_GET_FULLSCREEN),
    onFullscreenChange: (callback: (on: boolean) => void) =>
      subscribeFullscreenChange(callback),
    customTitleBar: process.platform === "win32",
    minimizeWindow: () => ipcRenderer.invoke(IPC.APP_WINDOW_MINIMIZE),
    toggleMaximizeWindow: () =>
      ipcRenderer.invoke(IPC.APP_WINDOW_TOGGLE_MAXIMIZE),
    closeWindow: () => ipcRenderer.invoke(IPC.APP_WINDOW_CLOSE),
    getWindowState: () => ipcRenderer.invoke(IPC.APP_WINDOW_GET_STATE),
    onWindowStateChange: (callback: (state: WindowState) => void) =>
      subscribeWindowState(callback),
    onNavigate: (callback: (path: string) => void) =>
      subscribeNavigate(callback),
    openExternal: (url: string) =>
      ipcRenderer.invoke(IPC.APP_OPEN_EXTERNAL, url),
    resolveBiliUrl: (url: string) =>
      ipcRenderer.invoke(IPC.APP_RESOLVE_BILI_URL, url),
    probeShortcut: (accelerator: string) =>
      ipcRenderer.invoke(IPC.APP_PROBE_SHORTCUT, accelerator),
  },
};

contextBridge.exposeInMainWorld("biliDesk", api);

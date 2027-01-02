import React, { Suspense, lazy, useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Tv, Users, Send, Image, Smile, MapPin, BarChart2, MessageSquare,
  LogOut, Copy, Check, Play, CheckCircle2, Clock, Download, FolderOpen,
  RefreshCw, Film, ShieldCheck, ShieldX, Clapperboard, Monitor, Globe,
  Share2, Lock, Unlock, Settings, Trash2, AlertCircle, ArrowLeft, Info, ChevronRight, MapPinOff, HardDrive
} from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { useToast } from '@astryxdesign/core/Toast';
import {
  AlertBanner,
  BrandLogo,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  InputField,
  StatusBadge,
  ThemeToggleButton,
  UserAvatar,
} from '../components/ui';
import RoomWorkspaceErrorBoundary from '../components/room/RoomWorkspaceErrorBoundary';

function retryDynamicImport<T>(
  factory: () => Promise<T>,
  retries = 2,
  delayMs = 300
): Promise<T> {
  return factory().catch((err) => {
    if (retries <= 0) throw err;
    return new Promise<T>((resolve) => setTimeout(resolve, delayMs)).then(() =>
      retryDynamicImport(factory, retries - 1, delayMs * 2)
    );
  });
}

const YouTubeSyncPanel = lazy(() =>
  retryDynamicImport(() => import('../components/room/YouTubeSyncPanel'))
);
const ChromeSyncPanel = lazy(() =>
  retryDynamicImport(() => import('../components/room/ChromeSyncPanel'))
);
const OnlineMoviesPanel = lazy(() =>
  retryDynamicImport(() => import('../components/room/OnlineMoviesPanel'))
);

const YouTubeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

import {
  ROOM_FULL_ACCESS_CAPABILITIES_COPY,
  type RoomMemberItem,
  type RoomParticipantLocation,
  type RoomSnapshotEvent,
  type RoomStatusCounts,
} from '../utils/authValidation.ts';
import {
  formatRoomRoleBadge,
  getParticipantDisplayName,
} from '../utils/roomMapHelpers';
import { api, getUsername } from '../services/api';
import { RoomSocketClient } from '../services/websocket';
import { VideoPlayer } from '../components/VideoPlayer';
import { RoomStatusBar } from '../components/room/RoomStatusBar';
const LiveRoomMap = lazy(() =>
  import('../components/room/LiveRoomMap').then((m) => ({ default: m.LiveRoomMap }))
);
import { ParticipantDetailsSlider } from '../components/room/ParticipantDetailsSlider';
import {
  buildShareRoomUrl,
  classifyRoomJoinError,
  clearRoomJustJoined,
  copyShareRoomLink,
  isRoomJustJoined,
  normalizeRoomCode,
  RoomJoinCoordinator,
} from '../utils/roomAccess.ts';
import {
  consumePendingRoomHandoffGrant,
  peekPendingRoomHandoffGrant,
} from '../lib/desktopBridge';
import { useNetMirrorFullscreen } from '../hooks/useNetMirrorFullscreen';
import {
  shouldAcceptSyncSequence,
  shouldPreserveSelectedLocalVideo,
} from '../utils/playbackSyncHelpers.ts';
import { mergeYouTubeSyncSignal } from '../utils/youtubeSyncHelpers.ts';
import { mergeOnlineMovieSyncSignal } from '../utils/onlineMoviesHelpers.ts';
import {
  isMovbeeDesktopApp,
  mergeNetMirrorSyncSignal,
  type NetMirrorWaitStatus,
} from '../lib/desktopBridge';
import { GoogleDriveBrowser } from '../components/media/GoogleDriveBrowser';
import {
  GoogleDrivePlaybackProvider,
  type ResolvedPlaybackDescriptor,
} from '../services/playbackProviders/GoogleDrivePlaybackProvider';
import {
  formatDriveUserError,
  type DriveOAuthStatus,
  type DriveVideoItem,
} from '../utils/googleDriveHelpers';
import { connectGoogleDriveWithAccountChooser } from '../utils/googleDriveConnect';

const formatDuration = (sec: number) => {
  if (!sec || isNaN(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const formatBytes = (bytes: number, decimals = 2) => {
  if (!bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

type VerificationStatus = 'unselected' | 'verifying' | 'correct' | 'wrong';

interface VerificationDetails {
  nameMatch: boolean;
  sizeMatch: boolean;
  durationMatch: boolean;
  checksumMatch: boolean | null;
  fileName: string;
  fileSize: number;
  fileDuration: number;
  fileMimeType: string;
  fileChecksum: string;
}

export const Room: React.FC = () => {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const roomCode = normalizeRoomCode(code);
  const isDesktop = isMovbeeDesktopApp();
  const { isAnyFullscreen: isDesktopNetMirrorFullscreen } = useNetMirrorFullscreen();
  const hideRoomChromeForFullscreen = isDesktop && isDesktopNetMirrorFullscreen;
  const exitDestination = isDesktop ? '/movies?server=2' : '/dashboard';
  const showToast = useToast();

  const username = getUsername() || '';

  // Refs
  const socketClientRef = useRef<RoomSocketClient | null>(null);
  const roomRootRef = useRef<HTMLDivElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localVideoObjectUrlRef = useRef<string | null>(null);
  const selectedLocalVideoKeyRef = useRef<string | null>(null);
  const lastSentLocRef = useRef<{ lat: number; lng: number; sentAt: number } | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);
  const geoHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const locationSharingRef = useRef(false);

  // Room states
  const [room, setRoom] = useState<any>(null);
  // Room Creator vs authorized ROOM_ADMIN vs ROOM_VIEWER (strictly scoped per room)
  const isCreator = Boolean(
    room?.isCreator ?? (room?.creator?.username && room.creator.username === username)
  );
  const isRoomAdmin = Boolean(
    isCreator ||
      room?.myRoomRole === 'ROOM_ADMIN' ||
      room?.myRoomPermission === 'FULL_ACCESS' ||
      room?.canControlPlayback
  );
  const isAdmin = isCreator;
  const canManageRoomPermissions = isRoomAdmin;
  const hasRoomFullAccess = isRoomAdmin;
  const [participants, setParticipants] = useState<string[]>([]);
  const [roomMembers, setRoomMembers] = useState<RoomMemberItem[]>([]);
  const [permissionNotice, setPermissionNotice] = useState<{
    tone: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [grantDialogMember, setGrantDialogMember] = useState<RoomMemberItem | null>(null);
  const [updatingPermissionUser, setUpdatingPermissionUser] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [typingUsers, setTypingUsers] = useState<Record<string, boolean>>({});
  const [viewerLocations, setViewerLocations] = useState<Record<string, RoomParticipantLocation>>({});
  const [roomStatusCounts, setRoomStatusCounts] = useState<RoomStatusCounts>({
    activeUsers: 0,
    presentInRoom: 0,
    sharingLocation: 0,
  });
  const [selectedParticipantUsername, setSelectedParticipantUsername] = useState<string | null>(null);
  const [mapFocusUsername, setMapFocusUsername] = useState<string | null>(null);
  const [mapFocusNonce, setMapFocusNonce] = useState(0);
  const [removingMemberUsername, setRemovingMemberUsername] = useState<string | null>(null);

  // Real-time synchronization state
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [socketRttMs, setSocketRttMs] = useState<number>(0);
  const [isSocketReconnecting, setIsSocketReconnecting] = useState<boolean>(false);
  const [lastYouTubeSignalAction, setLastYouTubeSignalAction] = useState<string | null>(null);
  const [lastOnlineMovieSignalAction, setLastOnlineMovieSignalAction] = useState<string | null>(null);
  const [onlineMovieWaitStatus, setOnlineMovieWaitStatus] = useState<{
    allReady: boolean;
    waitingUsers: string[];
    wasPlayingBeforeWait?: boolean;
    members?: Array<{ username: string; ready: boolean; state: string; currentTime?: number }>;
  } | null>(null);
  const [lastNetMirrorSignalAction, setLastNetMirrorSignalAction] = useState<string | null>(null);
  const [netmirrorWaitStatus, setNetmirrorWaitStatus] = useState<NetMirrorWaitStatus | null>(null);
  const hasConnectedWsOnceRef = useRef<boolean>(false);
  const [roomEnded, setRoomEnded] = useState<boolean>(false);
  const [syncState, setSyncState] = useState<{
    action:
      | 'PLAY'
      | 'PAUSE'
      | 'SEEK'
      | 'BUFFERING'
      | 'ERROR'
      | 'CHANGE_VIDEO'
      | 'SYNC_STATE'
      | 'TIME_HEARTBEAT'
      | 'VIDEO_SELECTED'
      | 'VIDEO_ENDED';
    playing: boolean;
    currentTime: number;
    playbackRate?: number;
    duration?: number;
    updatedAt: number;
    syncSeq?: number;
    playbackRevision?: number;
    operationId?: string | null;
    scheduledStartAt?: number | null;
    awaitingSeekAck?: boolean;
    willResume?: boolean;
    reason?: string;
    controllerUsername?: string;
    isController?: boolean;
    sender?: string;
    targetUsername?: string;
  } | undefined>(undefined);
  const activeControllerUsername =
    syncState?.controllerUsername || room?.playbackState?.controllerUsername || room?.creator?.username || '';

  // Analytics state
  const [analytics, setAnalytics] = useState<any>({
    activeViewers: 1,
    peakUsers: 1,
    averageLatency: 15.0,
    playbackStatus: 'IDLE',
  });

  // UI state
  const [activeTab, setActiveTab] = useState<'chat' | 'members' | 'analytics' | 'map'>('chat');
  const initialModeParam = new URLSearchParams(location.search).get('mode');
  const [workspaceMode, setWorkspaceMode] = useState<'video' | 'youtube' | 'chrome' | 'movies'>(
    isDesktop
      ? 'movies'
      : initialModeParam === 'youtube' || initialModeParam === 'chrome'
        ? initialModeParam
        : initialModeParam === 'movies' || initialModeParam === 'netmirror'
          ? 'movies'
          : 'video'
  );
  const [workspaceResetNonce, setWorkspaceResetNonce] = useState<number>(0);

  useEffect(() => {
    if (isDesktop && workspaceMode !== 'movies') {
      setWorkspaceMode('movies');
    }
  }, [isDesktop, workspaceMode]);

  useEffect(() => {
    if (isDesktop) return;
    const mode = new URLSearchParams(location.search).get('mode');
    if (mode === 'video' || mode === 'youtube' || mode === 'chrome' || mode === 'movies') {
      setWorkspaceMode(mode);
    } else if (mode === 'netmirror') {
      setWorkspaceMode('movies');
    }
  }, [isDesktop, location.search]);
  const [roomJoined, setRoomJoined] = useState(false);
  const [joinPhase, setJoinPhase] = useState<'loading' | 'password_required' | 'not_found' | 'ended' | 'error' | 'joined'>('loading');
  const [roomPasswordInput, setRoomPasswordInput] = useState('');
  const [roomPasswordError, setRoomPasswordError] = useState('');
  const generatedRoomPassword = (location.state as { generatedRoomPassword?: string } | null)?.generatedRoomPassword;
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [joinErrorMessage, setJoinErrorMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const joinCoordinatorRef = useRef(new RoomJoinCoordinator());
  const activeJoinCodeRef = useRef<string>('');
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsNameInput, setSettingsNameInput] = useState('');
  const [settingsChatLockedInput, setSettingsChatLockedInput] = useState(false);
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);
  const [settingsStatus, setSettingsStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [managePasswordInput, setManagePasswordInput] = useState('');
  const [managePasswordStatus, setManagePasswordStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [showEndSessionConfirm, setShowEndSessionConfirm] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [videoLibrary, setVideoLibrary] = useState<any[]>([]);
  const [isEmojiOpen, setIsEmojiOpen] = useState(false);

  const [videoModalView, setVideoModalView] = useState<'options' | 'library' | 'google-drive'>('options');
  const [isProcessingHostFile, setIsProcessingHostFile] = useState(false);
  const hostLocalFileInputRef = useRef<HTMLInputElement>(null);

  // Google Drive direct/adaptive playback state (resolved individually per viewer for privacy)
  const driveProviderRef = useRef<GoogleDrivePlaybackProvider | null>(null);
  if (!driveProviderRef.current) {
    driveProviderRef.current = new GoogleDrivePlaybackProvider();
  }
  const [drivePlayback, setDrivePlayback] = useState<ResolvedPlaybackDescriptor | null>(null);
  const seededDriveFileIdRef = useRef<string | null>(null);
  const seededDriveRetryRef = useRef<number>(0);
  const driveSelectionInFlightFileIdRef = useRef<string | null>(null);
  const activeRoomVideoRef = useRef<{ id: string | null; driveFileId: string | null }>({
    id: null,
    driveFileId: null,
  });
  const lastRoomVideoRefreshAtRef = useRef<number>(0);
  const cachedPublicStreamUrlRef = useRef<{ key: string; url: string } | null>(null);
  const [drivePlaybackLoading, setDrivePlaybackLoading] = useState(false);
  const [drivePlaybackError, setDrivePlaybackError] = useState<string | null>(null);
  const [driveConnectNeeded, setDriveConnectNeeded] = useState(false);
  const [drivePlaybackRetryNonce, setDrivePlaybackRetryNonce] = useState(0);
  const [publicLibraryStreamUrl, setPublicLibraryStreamUrl] = useState<string | null>(null);
  const [publicLibraryLoading, setPublicLibraryLoading] = useState(false);
  const [publicLibraryError, setPublicLibraryError] = useState<string | null>(null);
  const [publicLibraryRetryNonce, setPublicLibraryRetryNonce] = useState(0);
  const [driveOAuthStatus, setDriveOAuthStatus] = useState<DriveOAuthStatus | null>(null);
  const [driveSharingNotice, setDriveSharingNotice] = useState<string | null>(null);
  const [selectingDriveFileId, setSelectingDriveFileId] = useState<string | null>(null);

  useEffect(() => {
    if (!roomJoined) return;
    api
      .getGoogleDriveStatus()
      .then(setDriveOAuthStatus)
      .catch(() => {});
  }, [roomJoined]);

  useEffect(() => {
    if (showVideoModal) {
      setVideoModalView('options');
    }
  }, [showVideoModal]);

  // Local video state (new workflow)
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('unselected');
  const [verificationDetails, setVerificationDetails] = useState<VerificationDetails | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string>('');

  // Viewer readiness state
  const [viewerReadyStatus, setViewerReadyStatus] = useState<{
    readyViewers: number;
    totalViewers: number;
    allReady: boolean;
    viewers: { username: string; bufferedSeconds: number; isReady: boolean }[];
  } | null>(null);
  const [isWaitingForViewers, setIsWaitingForViewers] = useState(false);
  const viewerWaitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset local video state when switching to a genuinely different video
  useEffect(() => {
    const activeVideoKey = room?.currentVideo?.id
      ? String(room.currentVideo.id)
      : room?.currentVideo?.driveFileId
        ? String(room.currentVideo.driveFileId)
        : '';
    if (
      shouldPreserveSelectedLocalVideo(
        selectedLocalVideoKeyRef.current,
        activeVideoKey,
        Boolean(localVideoObjectUrlRef.current)
      )
    ) {
      return;
    }
    selectedLocalVideoKeyRef.current = null;
    setVerificationStatus('unselected');
    setVerificationDetails(null);
    setSelectedFileName('');
    setViewerReadyStatus(null);
    setIsWaitingForViewers(room?.currentVideo?.source === 'local');

    // Revoke previous object URL
    if (localVideoObjectUrlRef.current) {
      URL.revokeObjectURL(localVideoObjectUrlRef.current);
      localVideoObjectUrlRef.current = null;
    }
    setLocalVideoUrl(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.currentVideo?.id, room?.currentVideo?.driveFileId]);

  // Resolve an authorized per-user Google Drive playback session whenever a Drive video is active
  const currentVideoId = room?.currentVideo?.id;
  const currentVideoDriveFileId = room?.currentVideo?.driveFileId;
  const currentVideoSource = room?.currentVideo?.source;
  activeRoomVideoRef.current = {
    id: currentVideoId != null ? String(currentVideoId) : null,
    driveFileId: currentVideoDriveFileId ? String(currentVideoDriveFileId) : null,
  };
  useEffect(() => {
    if (!roomJoined || currentVideoSource !== 'drive' || !currentVideoDriveFileId) {
      seededDriveFileIdRef.current = null;
      setDrivePlayback(null);
      setDrivePlaybackLoading(false);
      setDrivePlaybackError(null);
      setDriveConnectNeeded(false);
      if (currentVideoSource !== 'drive') {
        driveProviderRef.current?.release().catch(() => {});
      }
      return;
    }

    if (
      (seededDriveFileIdRef.current === currentVideoDriveFileId &&
        seededDriveRetryRef.current === drivePlaybackRetryNonce &&
        driveProviderRef.current?.getActiveSessionId()) ||
      driveSelectionInFlightFileIdRef.current === currentVideoDriveFileId
    ) {
      setDrivePlaybackLoading(false);
      setDrivePlaybackError(null);
      setDriveConnectNeeded(false);
      return;
    }
    seededDriveFileIdRef.current = null;

    let cancelled = false;
    setDrivePlaybackLoading(true);
    setDrivePlaybackError(null);
    setDriveConnectNeeded(false);

    driveProviderRef.current
      ?.createSession({
        fileId: currentVideoDriveFileId,
        roomCode,
      })
      .then((descriptor) => {
        if (cancelled) return;
        setDrivePlayback(descriptor);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err || '');
        const lower = msg.toLowerCase();
        const errName = err instanceof Error ? err.name : '';
        const isSupersededBySeed =
          (errName === 'AbortError' || errName === 'CanceledError' || lower.includes('abort')) &&
          seededDriveFileIdRef.current === currentVideoDriveFileId &&
          Boolean(driveProviderRef.current?.getActiveSessionId());
        if (isSupersededBySeed) {
          return;
        }
        if (
          lower.includes('connect') ||
          lower.includes('revoked') ||
          lower.includes('expired') ||
          lower.includes('permission') ||
          lower.includes('unauthorized') ||
          lower.includes('401') ||
          lower.includes('403')
        ) {
          setDriveConnectNeeded(true);
        }
        setDrivePlayback(null);
        setDrivePlaybackError(
          formatDriveUserError(err, 'Unable to initialize Google Drive playback for this video.')
        );
      })
      .finally(() => {
        if (!cancelled) setDrivePlaybackLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    roomJoined,
    roomCode,
    currentVideoId,
    currentVideoDriveFileId,
    currentVideoSource,
    drivePlaybackRetryNonce,
  ]);

  useEffect(() => {
    return () => {
      driveProviderRef.current?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!roomJoined || currentVideoSource !== 'public_library' || !currentVideoId) {
      cachedPublicStreamUrlRef.current = null;
      setPublicLibraryStreamUrl(null);
      setPublicLibraryLoading(false);
      setPublicLibraryError(null);
      return;
    }
    const cacheKey = `${String(currentVideoId)}:${publicLibraryRetryNonce}`;
    if (cachedPublicStreamUrlRef.current?.key === cacheKey) {
      setPublicLibraryStreamUrl(cachedPublicStreamUrlRef.current.url);
      setPublicLibraryLoading(false);
      setPublicLibraryError(null);
      return;
    }
    const existingDownloadUrl = room?.currentVideo?.downloadUrl || '';
    if (existingDownloadUrl && existingDownloadUrl.includes('pb=') && publicLibraryRetryNonce === 0) {
      const apiBase = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '').replace(/\/api$/, '');
      const full = existingDownloadUrl.startsWith('http')
        ? existingDownloadUrl
        : `${apiBase}${existingDownloadUrl}`;
      cachedPublicStreamUrlRef.current = { key: cacheKey, url: full };
      setPublicLibraryStreamUrl(full);
      setPublicLibraryLoading(false);
      setPublicLibraryError(null);
      return;
    }
    let cancelled = false;
    setPublicLibraryLoading(true);
    setPublicLibraryError(null);
    api
      .createPublicLibraryPlaybackSession(String(currentVideoId))
      .then((res) => {
        if (cancelled) return;
        const apiBase = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '').replace(/\/api$/, '');
        const full = res.streamUrl.startsWith('http') ? res.streamUrl : `${apiBase}${res.streamUrl}`;
        cachedPublicStreamUrlRef.current = { key: cacheKey, url: full };
        setPublicLibraryStreamUrl(full);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPublicLibraryStreamUrl(null);
        setPublicLibraryError(
          err instanceof Error ? err.message : 'Unable to stream this public library video right now.'
        );
      })
      .finally(() => {
        if (!cancelled) setPublicLibraryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roomJoined, currentVideoSource, currentVideoId, room?.currentVideo?.downloadUrl, publicLibraryRetryNonce]);

  // Voluntary room-scoped location sharing state
  const [locationSharingEnabled, setLocationSharingEnabled] = useState(false);
  const [locationPermissionState, setLocationPermissionState] = useState<
    'idle' | 'requesting' | 'active' | 'denied' | 'unsupported'
  >('idle');
  const [, setLocationError] = useState<string | null>(null);

  const selectedParticipantMember = selectedParticipantUsername
    ? roomMembers.find((m) => m.username === selectedParticipantUsername) || null
    : null;

  const stopGeolocationTracking = useCallback(() => {
    if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    if (geoHeartbeatRef.current !== null) {
      clearInterval(geoHeartbeatRef.current);
      geoHeartbeatRef.current = null;
    }
    lastSentLocRef.current = null;
  }, []);

  useEffect(() => {
    locationSharingRef.current = locationSharingEnabled;
    if (!locationSharingEnabled) {
      stopGeolocationTracking();
    }
  }, [locationSharingEnabled, stopGeolocationTracking]);

  useEffect(() => {
    return () => {
      stopGeolocationTracking();
    };
  }, [stopGeolocationTracking]);

  const applyRoomSnapshot = useCallback(
    (snapshot: {
      members?: RoomMemberItem[];
      locations?: RoomParticipantLocation[];
      statusCounts?: RoomStatusCounts;
    }) => {
      if (Array.isArray(snapshot.members)) {
        setRoomMembers(snapshot.members);
        const selfItem = snapshot.members.find((m) => m.username === username);
        if (selfItem && !selfItem.locationSharingEnabled && locationSharingRef.current) {
          locationSharingRef.current = false;
          setLocationSharingEnabled(false);
          setLocationPermissionState('idle');
        }
      }
      if (snapshot.statusCounts) {
        setRoomStatusCounts(snapshot.statusCounts);
      } else if (Array.isArray(snapshot.members)) {
        setRoomStatusCounts({
          activeUsers: snapshot.members.filter((m) => m.online).length,
          presentInRoom: snapshot.members.length,
          sharingLocation: snapshot.members.filter((m) => m.locationSharingEnabled).length,
        });
      }
      if (Array.isArray(snapshot.locations)) {
        const nextMap: Record<string, RoomParticipantLocation> = {};
        for (const loc of snapshot.locations) {
          if (loc && loc.enabled !== false && loc.username) {
            nextMap[loc.username] = loc;
          }
        }
        setViewerLocations(nextMap);
      }
    },
    [username]
  );

  const transmitOptedInLocation = useCallback(
    (lat: number, lng: number, force = false) => {
      if (!locationSharingRef.current) return;
      const now = Date.now();
      const last = lastSentLocRef.current;
      const moved =
        !last || Math.abs(lat - last.lat) > 0.0005 || Math.abs(lng - last.lng) > 0.0005;
      const heartbeatDue = !last || now - last.sentAt >= 45000;
      if (!force && !moved && !heartbeatDue) return;
      lastSentLocRef.current = { lat, lng, sentAt: now };

      const sentViaStomp = socketClientRef.current?.sendLocationUpdate(lat, lng);
      if (!sentViaStomp) {
        api.sendRoomLocation(roomCode, lat, lng).catch(() => {});
      }
    },
    [roomCode]
  );

  const startOptedInLocationWatch = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    stopGeolocationTracking();

    geoWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (!locationSharingRef.current) return;
        transmitOptedInLocation(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          locationSharingRef.current = false;
          setLocationSharingEnabled(false);
          setLocationPermissionState('denied');
          setLocationError('Location permission was denied. Your location has been removed.');
          api
            .setLocationSharing(roomCode, false)
            .then((res) => applyRoomSnapshot(res))
            .catch(() => {});
        }
      },
      { enableHighAccuracy: false, maximumAge: 30000, timeout: 12000 }
    );

    geoHeartbeatRef.current = setInterval(() => {
      if (!locationSharingRef.current || !navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => transmitOptedInLocation(pos.coords.latitude, pos.coords.longitude),
        () => {},
        { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 }
      );
    }, 30000);
  }, [applyRoomSnapshot, roomCode, stopGeolocationTracking, transmitOptedInLocation]);

  const handleToggleLocationSharing = async (enable: boolean) => {
    if (!roomJoined || !roomCode) return;

    if (!enable) {
      locationSharingRef.current = false;
      stopGeolocationTracking();
      setLocationSharingEnabled(false);
      setLocationPermissionState('idle');
      setLocationError(null);
      setViewerLocations((prev) => {
        if (!prev[username]) return prev;
        const copy = { ...prev };
        delete copy[username];
        return copy;
      });
      try {
        const res = await api.setLocationSharing(roomCode, false);
        applyRoomSnapshot(res);
      } catch {
        // Ignore transient failure; watch is already stopped locally
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationSharingEnabled(false);
      setLocationPermissionState('unsupported');
      setLocationError('Geolocation is not supported in this browser.');
      return;
    }

    setLocationPermissionState('requesting');
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          locationSharingRef.current = true;
          const res = await api.setLocationSharing(roomCode, true, {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
          setLocationSharingEnabled(true);
          setLocationPermissionState('active');
          setLocationError(null);
          applyRoomSnapshot(res);
          lastSentLocRef.current = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            sentAt: Date.now(),
          };
          startOptedInLocationWatch();
        } catch (err: any) {
          locationSharingRef.current = false;
          setLocationSharingEnabled(false);
          setLocationPermissionState('idle');
          setLocationError(err?.message || 'Unable to enable location sharing for this room.');
        }
      },
      (geoErr) => {
        locationSharingRef.current = false;
        stopGeolocationTracking();
        setLocationSharingEnabled(false);
        setLocationPermissionState(geoErr.code === geoErr.PERMISSION_DENIED ? 'denied' : 'idle');
        setLocationError(
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'Location permission was denied. Location sharing remains off.'
            : 'Unable to determine an approximate location right now.'
        );
        api
          .setLocationSharing(roomCode, false)
          .then((res) => applyRoomSnapshot(res))
          .catch(() => {});
      },
      { enableHighAccuracy: false, maximumAge: 30000, timeout: 12000 }
    );
  };

  // Fetch initial room info and chat logs strictly after HTTP join succeeds
  const loadRoomInfo = async (
    submittedPassword?: string,
    isMountedCheck?: () => boolean,
    options?: { silent?: boolean }
  ) => {
    if (!roomCode) {
      setRoomJoined(false);
      setJoinPhase('not_found');
      setJoinErrorMessage('Room not found.');
      return;
    }

    const silentRefresh = Boolean(options?.silent && roomJoined);
    if (submittedPassword !== undefined) {
      setIsSubmittingPassword(true);
      setRoomPasswordError('');
    } else if (!silentRefresh) {
      setJoinPhase('loading');
      setJoinErrorMessage('');
    }

    try {
      // Ensure MongoDB membership is recorded on backend BEFORE protected queries & WebSockets.
      // Creator bypasses room password via creatorId on POST /join; recent Dashboard form joins verify via GET /rooms/{code}.
      const pendingGrant =
        submittedPassword === undefined ? peekPendingRoomHandoffGrant(roomCode) : null;
      const useRecentJoinCheck =
        submittedPassword === undefined && !pendingGrant && (isRoomJustJoined(roomCode) || silentRefresh);
      const joinedRoom = await joinCoordinatorRef.current.join(
        roomCode,
        submittedPassword,
        (targetCode, pw) => {
          if (useRecentJoinCheck) {
            return api.getRoomDetails(targetCode);
          }
          const grantToUse =
            pw === undefined ? consumePendingRoomHandoffGrant(targetCode) : null;
          return api.joinRoom(targetCode, pw, grantToUse || undefined);
        }
      );
      if (isMountedCheck && !isMountedCheck()) return;
      if (!joinCoordinatorRef.current.canConnectSockets(roomCode)) return;
      clearRoomJustJoined(roomCode);

      setRoom(joinedRoom);
      if (
        !silentRefresh &&
        !initialModeParam &&
        (joinedRoom as any)?.youtubeSync &&
        ((joinedRoom as any).youtubeSync.videoId || (joinedRoom as any).youtubeSync.playlistId) &&
        !(joinedRoom as any)?.currentVideo
      ) {
        setWorkspaceMode('youtube');
      } else if (
        !silentRefresh &&
        !initialModeParam &&
        ((joinedRoom as any)?.onlineMovieSync?.tmdbId || (joinedRoom as any)?.netmirrorSync?.url) &&
        !(joinedRoom as any)?.currentVideo
      ) {
        setWorkspaceMode('movies');
      }
      setRoomEnded(false);
      setRoomPasswordInput('');
      setRoomPasswordError('');
      setJoinErrorMessage('');
      setRoomJoined(true);
      setJoinPhase('joined');

      const [chatResult, participantsResult, membersResult, statsResult] = await Promise.allSettled([
        api.getChatHistory(roomCode),
        api.getParticipants(roomCode),
        api.getRoomMembers(roomCode),
        api.getAnalytics(roomCode),
      ]);
      if (isMountedCheck && !isMountedCheck()) return;

      if (chatResult.status === 'fulfilled') {
        setChatMessages(chatResult.value);
      }
      if (participantsResult.status === 'fulfilled') {
        setParticipants(participantsResult.value);
      }
      if (membersResult.status === 'fulfilled') {
        applyRoomSnapshot(membersResult.value);
      }
      const pbState = (joinedRoom as any)?.playbackState;
      const roomDuration = Number((joinedRoom as any)?.currentVideo?.duration || 0);
      if (pbState && typeof pbState.currentTime === 'number') {
        if (
          typeof pbState.serverTimestamp === 'number' &&
          pbState.serverTimestamp > 0 &&
          !((socketClientRef.current?.getRttMs() ?? 0) > 0)
        ) {
          setClockOffsetMs(Math.round(pbState.serverTimestamp - Date.now()));
        }
        const parsedUpdatedAt =
          typeof pbState.serverTimestamp === 'number'
            ? pbState.serverTimestamp
            : pbState.lastUpdatedAt
              ? Date.parse(pbState.lastUpdatedAt)
              : Date.now();
        setSyncState({
          action: pbState.action || (pbState.playing ? 'PLAY' : 'PAUSE'),
          playing: Boolean(pbState.playing),
          currentTime: Number(pbState.currentTime || 0),
          duration: roomDuration > 0 ? roomDuration : undefined,
          playbackRate: Number(pbState.playbackRate || 1),
          updatedAt: Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : Date.now(),
          syncSeq: typeof pbState.playbackRevision === 'number'
            ? pbState.playbackRevision
            : (typeof pbState.syncSeq === 'number' ? pbState.syncSeq : 0),
          playbackRevision: typeof pbState.playbackRevision === 'number'
            ? pbState.playbackRevision
            : (typeof pbState.syncSeq === 'number' ? pbState.syncSeq : 0),
          operationId: typeof pbState.operationId === 'string' ? pbState.operationId : null,
          scheduledStartAt: typeof pbState.scheduledStartAt === 'number' ? pbState.scheduledStartAt : null,
          controllerUsername:
            typeof pbState.controllerUsername === 'string' ? pbState.controllerUsername : undefined,
        });
      }
      if (statsResult.status === 'fulfilled') {
        const stats = statsResult.value;
        setAnalytics(stats);
        if (!pbState || typeof pbState.currentTime !== 'number') {
          setSyncState({
            action: stats.playbackStatus === 'PLAYING' ? 'PLAY' : 'PAUSE',
            playing: stats.playbackStatus === 'PLAYING',
            currentTime: 0.0,
            duration: roomDuration > 0 ? roomDuration : undefined,
            playbackRate: 1,
            updatedAt: Date.now(),
            syncSeq: 0,
          });
        }
      }
    } catch (err: any) {
      if (isMountedCheck && !isMountedCheck()) return;
      setRoomJoined(false);
      const classified = classifyRoomJoinError(err);
      if (classified.kind === 'password_required') {
        setJoinPhase('password_required');
        setRoomPasswordError('');
      } else if (classified.kind === 'incorrect_password') {
        setJoinPhase('password_required');
        setRoomPasswordError(classified.message);
      } else if (classified.kind === 'not_found') {
        setJoinPhase('not_found');
        setJoinErrorMessage(classified.message);
      } else if (classified.kind === 'ended') {
        setJoinPhase('ended');
        setJoinErrorMessage(classified.message);
      } else if (classified.kind === 'unauthorized') {
        navigate(`/login?redirect=${encodeURIComponent(`/room/${roomCode}`)}`, { replace: true });
      } else {
        setJoinPhase('error');
        setJoinErrorMessage(classified.message);
      }
    } finally {
      if (submittedPassword !== undefined) {
        setIsSubmittingPassword(false);
      }
    }
  };

  const handlePasswordJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomPasswordInput) {
      setRoomPasswordError('Please enter the room password.');
      return;
    }
    await loadRoomInfo(roomPasswordInput);
  };

  const loadVideoLibrary = async () => {
    try {
      const vids = await api.getVideos();
      setVideoLibrary(vids);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    let mounted = true;
    if (activeJoinCodeRef.current !== roomCode) {
      joinCoordinatorRef.current.reset();
      activeJoinCodeRef.current = roomCode;
    }
    setRoom(null);
    setRoomJoined(false);
    setRoomEnded(false);
    setOnlineMovieWaitStatus(null);
    setLastOnlineMovieSignalAction(null);
    setNetmirrorWaitStatus(null);
    setLastNetMirrorSignalAction(null);
    selectedLocalVideoKeyRef.current = null;
    setRoomPasswordInput('');
    setRoomPasswordError('');
    setViewerLocations({});
    setRoomMembers([]);
    setRoomStatusCounts({ activeUsers: 0, presentInRoom: 0, sharingLocation: 0 });
    setSelectedParticipantUsername(null);
    setLocationSharingEnabled(false);
    setLocationPermissionState('idle');
    setLocationError(null);
    stopGeolocationTracking();
    loadRoomInfo(undefined, () => mounted);
    return () => {
      mounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  useEffect(() => {
    if (roomJoined && isRoomAdmin) {
      loadVideoLibrary();
    }
  }, [roomJoined, isRoomAdmin]);

  // Connect WebSockets strictly after room membership is confirmed
  useEffect(() => {
    if (!roomJoined || !joinCoordinatorRef.current.canConnectSockets(roomCode)) return;
    const socketClient = new RoomSocketClient(roomCode);
    socketClientRef.current = socketClient;

    const refreshRoomVideoIfChanged = (force = false) => {
      const nowMs = Date.now();
      if (!force && nowMs - lastRoomVideoRefreshAtRef.current < 1500) {
        return;
      }
      lastRoomVideoRefreshAtRef.current = nowMs;
      api
        .getRoomDetails(roomCode)
        .then((fetched) => {
          setRoom((prev: any) => {
            if (!prev) return fetched;
            const prevId = prev.currentVideo?.id != null ? String(prev.currentVideo.id) : null;
            const prevFile = prev.currentVideo?.driveFileId ? String(prev.currentVideo.driveFileId) : null;
            const nextId = fetched?.currentVideo?.id != null ? String(fetched.currentVideo.id) : null;
            const nextFile = fetched?.currentVideo?.driveFileId ? String(fetched.currentVideo.driveFileId) : null;
            const prevNmRev = prev.netmirror?.revision ?? null;
            const prevNmStatus = prev.netmirror?.status ?? null;
            const nextNmRev = fetched?.netmirror?.revision ?? null;
            const nextNmStatus = fetched?.netmirror?.status ?? null;
            const prevYtRev = prev.youtubeSync?.revision ?? null;
            const prevYtSeq = prev.youtubeSync?.syncSeq ?? null;
            const prevYtPlaying = prev.youtubeSync?.playing ?? null;
            const nextYtRev = fetched?.youtubeSync?.revision ?? null;
            const nextYtSeq = fetched?.youtubeSync?.syncSeq ?? null;
            const nextYtPlaying = fetched?.youtubeSync?.playing ?? null;
            const prevMovieRev = prev.onlineMovieSync?.revision ?? null;
            const prevMovieSeq = prev.onlineMovieSync?.syncSeq ?? null;
            const prevMoviePlaying = prev.onlineMovieSync?.playing ?? null;
            const prevMovieEp = prev.onlineMovieSync?.episodeNumber ?? null;
            const nextMovieRev = fetched?.onlineMovieSync?.revision ?? null;
            const nextMovieSeq = fetched?.onlineMovieSync?.syncSeq ?? null;
            const nextMoviePlaying = fetched?.onlineMovieSync?.playing ?? null;
            const nextMovieEp = fetched?.onlineMovieSync?.episodeNumber ?? null;
            const prevNmSyncRev = prev.netmirrorSync?.revision ?? null;
            const prevNmSyncSeq = prev.netmirrorSync?.syncSeq ?? null;
            const prevNmSyncPlaying = prev.netmirrorSync?.playing ?? null;
            const prevNmSyncUrl = prev.netmirrorSync?.url ?? null;
            const nextNmSyncRev = fetched?.netmirrorSync?.revision ?? null;
            const nextNmSyncSeq = fetched?.netmirrorSync?.syncSeq ?? null;
            const nextNmSyncPlaying = fetched?.netmirrorSync?.playing ?? null;
            const nextNmSyncUrl = fetched?.netmirrorSync?.url ?? null;
            if (
              prevId === nextId &&
              prevFile === nextFile &&
              prevNmRev === nextNmRev &&
              prevNmStatus === nextNmStatus &&
              prevYtRev === nextYtRev &&
              prevYtSeq === nextYtSeq &&
              prevYtPlaying === nextYtPlaying &&
              prevMovieRev === nextMovieRev &&
              prevMovieSeq === nextMovieSeq &&
              prevMoviePlaying === nextMoviePlaying &&
              prevMovieEp === nextMovieEp &&
              prevNmSyncRev === nextNmSyncRev &&
              prevNmSyncSeq === nextNmSyncSeq &&
              prevNmSyncPlaying === nextNmSyncPlaying &&
              prevNmSyncUrl === nextNmSyncUrl
            ) {
              return prev;
            }
            if (nextFile && nextFile !== seededDriveFileIdRef.current) {
              seededDriveFileIdRef.current = null;
            }
            return fetched;
          });
        })
        .catch(() => {});
    };

    socketClient.connect({
      onConnect: () => {
        console.log('WS Connection complete');
        const wasReconnect = hasConnectedWsOnceRef.current;
        hasConnectedWsOnceRef.current = true;
        setIsSocketReconnecting(false);
        setClockOffsetMs(socketClient.getClockOffsetMs());
        setSocketRttMs(socketClient.getRttMs());
        socketClient.sendSyncRequest();
        if (wasReconnect) {
          refreshRoomVideoIfChanged(true);
        }
      },
      onClockOffsetChange: (offsetMs, nextRttMs) => {
        setClockOffsetMs(offsetMs);
        if (typeof nextRttMs === 'number' && Number.isFinite(nextRttMs)) {
          setSocketRttMs(nextRttMs);
        }
      },
      onDisconnect: () => {
        console.log('WS Disconnected');
        if (hasConnectedWsOnceRef.current) {
          setIsSocketReconnecting(true);
        }
      },
      onSync: (msg) => {
        if (msg.type === 'VIEWER_READY_STATUS') {
          setViewerReadyStatus(msg);
          if (msg.allReady) {
            if (viewerWaitTimeoutRef.current) clearTimeout(viewerWaitTimeoutRef.current);
            setIsWaitingForViewers(false);
          }
          return;
        }
        if (msg.type === 'MOVIE_WAIT_STATUS') {
          setOnlineMovieWaitStatus({
            allReady: Boolean(msg.allReady),
            waitingUsers: Array.isArray(msg.waitingUsers) ? msg.waitingUsers.map(String) : [],
            wasPlayingBeforeWait: Boolean(msg.wasPlayingBeforeWait),
            members: Array.isArray(msg.members) ? msg.members : [],
          });
          return;
        }
        if (msg.type === 'NETMIRROR_WAIT_STATUS') {
          setNetmirrorWaitStatus({
            type: 'NETMIRROR_WAIT_STATUS',
            roomCode: String(msg.roomCode || roomCode),
            revision: Number(msg.revision || 1),
            allReady: Boolean(msg.allReady),
            waitingUsers: Array.isArray(msg.waitingUsers) ? msg.waitingUsers.map(String) : [],
            wasPlayingBeforeWait: Boolean(msg.wasPlayingBeforeWait),
            members: Array.isArray(msg.members) ? msg.members : [],
          });
          return;
        }
        if (msg.action === 'CHANGE_VIDEO' || msg.action === 'VIDEO_SELECTED') {
          const incomingFileId =
            typeof (msg.fileId ?? msg.file_id ?? msg.video?.driveFileId) === 'string'
              ? String(msg.fileId ?? msg.file_id ?? msg.video?.driveFileId)
              : null;
          if (
            incomingFileId !== seededDriveFileIdRef.current &&
            incomingFileId !== driveSelectionInFlightFileIdRef.current
          ) {
            seededDriveFileIdRef.current = null;
          }
          if (msg.video && typeof msg.video === 'object') {
            setRoom((prev: any) => (prev ? { ...prev, currentVideo: msg.video } : prev));
          } else {
            refreshRoomVideoIfChanged(true);
          }
          setSyncState({
            action: msg.action,
            playing: false,
            currentTime: Number(msg.currentTime || 0),
            duration: Number(msg.duration || 0) || undefined,
            playbackRate: Number(msg.playbackRate || 1),
            updatedAt: Number(msg.serverTimestamp || Date.now()),
            syncSeq: typeof msg.syncSeq === 'number' ? msg.syncSeq : undefined,
            playbackRevision: typeof msg.playbackRevision === 'number' ? msg.playbackRevision : undefined,
            operationId: typeof msg.operationId === 'string' ? msg.operationId : null,
            scheduledStartAt: null,
            controllerUsername:
              typeof msg.controllerUsername === 'string'
                ? msg.controllerUsername
                : typeof msg.sender === 'string'
                  ? msg.sender
                  : undefined,
          });
          return;
        }
        if (
          msg.action === 'QUALITY_CHANGED' ||
          msg.action === 'CLOCK_PONG' ||
          msg.action === 'PLAYBACK_METRICS' ||
          (msg.action === 'PLAYBACK_ERROR' && msg.isController === false)
        ) {
          return;
        }
        if (msg.action === 'BUFFERING' && msg.isController === false) {
          return;
        }
        // Only the participant who requested SYNC_STATE should apply it; never rewind/interrupt other watchers.
        if (msg.action === 'SYNC_STATE' && msg.targetUsername && username && msg.targetUsername !== username) {
          return;
        }
        if (
          msg.action === 'YT_LOAD' ||
          msg.action === 'YT_CLEAR' ||
          msg.action === 'YT_PLAY' ||
          msg.action === 'YT_PAUSE' ||
          msg.action === 'YT_SEEK' ||
          msg.action === 'YT_RATE' ||
          msg.action === 'YT_HEARTBEAT' ||
          msg.action === 'EXTERNAL_SITE_SYNC'
        ) {
          setLastYouTubeSignalAction(msg.action);
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  youtubeSync: mergeYouTubeSyncSignal(prev.youtubeSync ?? null, msg),
                }
              : prev
          );
          return;
        }
        if (
          msg.action === 'MOVIE_LOAD' ||
          msg.action === 'MOVIE_CLEAR' ||
          msg.action === 'MOVIE_PLAY' ||
          msg.action === 'MOVIE_PAUSE' ||
          msg.action === 'MOVIE_SEEK' ||
          msg.action === 'MOVIE_RATE' ||
          msg.action === 'MOVIE_HEARTBEAT'
        ) {
          if (msg.action === 'MOVIE_LOAD' || msg.action === 'MOVIE_CLEAR') {
            setOnlineMovieWaitStatus(null);
          }
          setLastOnlineMovieSignalAction(msg.action);
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  onlineMovieSync: mergeOnlineMovieSyncSignal(prev.onlineMovieSync ?? null, msg),
                }
              : prev
          );
          if (msg.action === 'MOVIE_LOAD' || msg.action === 'MOVIE_PLAY') {
            setWorkspaceMode('movies');
          }
          return;
        }
        if (
          msg.action === 'NETMIRROR_NAVIGATE' ||
          msg.action === 'NETMIRROR_CLEAR' ||
          msg.action === 'NETMIRROR_PLAY' ||
          msg.action === 'NETMIRROR_PAUSE' ||
          msg.action === 'NETMIRROR_SEEK' ||
          msg.action === 'NETMIRROR_RATE' ||
          msg.action === 'NETMIRROR_HEARTBEAT'
        ) {
          if (msg.action === 'NETMIRROR_NAVIGATE' || msg.action === 'NETMIRROR_CLEAR') {
            setNetmirrorWaitStatus(null);
          }
          setLastNetMirrorSignalAction(msg.action);
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  netmirrorSync: mergeNetMirrorSyncSignal(prev.netmirrorSync ?? null, msg),
                }
              : prev
          );
          if (
            msg.action === 'NETMIRROR_NAVIGATE' ||
            msg.action === 'NETMIRROR_PLAY' ||
            msg.action === 'NETMIRROR_SEEK'
          ) {
            setWorkspaceMode('movies');
          }
          return;
        }
        if (
          msg.action === 'SYNC_STATE' &&
          ('youtubeSync' in msg || 'onlineMovieSync' in msg || 'netmirrorSync' in msg)
        ) {
          if ('youtubeSync' in msg) {
            setLastYouTubeSignalAction('SYNC_STATE');
          }
          if ('onlineMovieSync' in msg) {
            setLastOnlineMovieSignalAction('SYNC_STATE');
            if ('movieWaitStatus' in msg) {
              setOnlineMovieWaitStatus(msg.movieWaitStatus ?? null);
            }
          }
          if ('netmirrorSync' in msg) {
            setLastNetMirrorSignalAction('SYNC_STATE');
            if ('netmirrorWaitStatus' in msg) {
              setNetmirrorWaitStatus(msg.netmirrorWaitStatus ?? null);
            }
            if ((msg.netmirrorSync as { url?: string } | null)?.url) {
              setWorkspaceMode('movies');
            }
          }
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  ...('youtubeSync' in msg
                    ? {
                        youtubeSync: msg.youtubeSync
                          ? mergeYouTubeSyncSignal(prev.youtubeSync ?? null, {
                              action: 'SYNC_STATE',
                              ...msg.youtubeSync,
                            })
                          : null,
                      }
                    : {}),
                  ...('onlineMovieSync' in msg
                    ? {
                        onlineMovieSync: msg.onlineMovieSync
                          ? mergeOnlineMovieSyncSignal(prev.onlineMovieSync ?? null, {
                              action: 'SYNC_STATE',
                              ...msg.onlineMovieSync,
                            })
                          : null,
                      }
                    : {}),
                  ...('netmirrorSync' in msg
                    ? {
                        netmirrorSync: msg.netmirrorSync
                          ? mergeNetMirrorSyncSignal(prev.netmirrorSync ?? null, {
                              action: 'SYNC_STATE',
                              ...msg.netmirrorSync,
                            })
                          : null,
                      }
                    : {}),
                }
              : prev
          );
        }
        if (msg.action === 'SYNC_STATE' || msg.action === 'TIME_HEARTBEAT') {
          const incomingMediaId = msg.mediaId != null ? String(msg.mediaId) : null;
          const incomingFileId =
            typeof (msg.fileId ?? msg.file_id) === 'string' && (msg.fileId ?? msg.file_id)
              ? String(msg.fileId ?? msg.file_id)
              : null;
          const localVid = activeRoomVideoRef.current;
          const mediaMismatch = Boolean(incomingMediaId && incomingMediaId !== localVid.id);
          const fileMismatch = Boolean(incomingFileId && incomingFileId !== localVid.driveFileId);
          if (mediaMismatch || fileMismatch) {
            refreshRoomVideoIfChanged();
          }
        }
        setSyncState((prev) => {
          const incomingSeq =
            typeof msg.playbackRevision === 'number'
              ? msg.playbackRevision
              : (typeof msg.syncSeq === 'number' ? msg.syncSeq : undefined);
          const incomingOpId = typeof msg.operationId === 'string' ? msg.operationId : null;
          if (
            !shouldAcceptSyncSequence(
              prev?.syncSeq,
              incomingSeq,
              msg.action,
              prev?.operationId,
              incomingOpId,
              prev?.action
            )
          ) {
            return prev;
          }
          let playing: boolean;
          if (msg.action === 'BUFFERING') {
            playing = prev?.playing ?? true;
          } else if (msg.action === 'PLAY') {
            playing = true;
          } else if (
            msg.action === 'PAUSE' ||
            msg.action === 'VIDEO_ENDED' ||
            msg.action === 'ERROR' ||
            msg.action === 'PLAYBACK_ERROR'
          ) {
            playing = false;
          } else if (msg.playing !== undefined) {
            playing = Boolean(msg.playing);
          } else {
            playing = prev?.playing ?? false;
          }

          const nextCtrl =
            typeof msg.controllerUsername === 'string'
              ? msg.controllerUsername
              : msg.isController && typeof msg.sender === 'string'
                ? msg.sender
                : prev?.controllerUsername;

          return {
            action: msg.action === 'PLAYBACK_ERROR' ? 'ERROR' : msg.action,
            playing,
            currentTime: typeof msg.currentTime === 'number' ? msg.currentTime : (prev?.currentTime ?? 0),
            duration:
              typeof msg.duration === 'number' && msg.duration > 0
                ? msg.duration
                : prev?.duration,
            playbackRate:
              typeof msg.playbackRate === 'number' ? msg.playbackRate : (prev?.playbackRate ?? 1),
            updatedAt: Number(msg.serverTimestamp || Date.now()),
            syncSeq: incomingSeq ?? prev?.syncSeq,
            playbackRevision: incomingSeq ?? prev?.playbackRevision,
            operationId: incomingOpId ?? prev?.operationId ?? null,
            scheduledStartAt:
              typeof msg.scheduledStartAt === 'number' ? msg.scheduledStartAt : null,
            awaitingSeekAck: Boolean(msg.awaitingSeekAck),
            willResume: Boolean(msg.willResume),
            reason: typeof msg.reason === 'string' ? msg.reason : undefined,
            controllerUsername: nextCtrl,
            isController: typeof msg.isController === 'boolean' ? msg.isController : undefined,
            sender: typeof msg.sender === 'string' ? msg.sender : undefined,
            targetUsername: typeof msg.targetUsername === 'string' ? msg.targetUsername : undefined,
          };
        });
      },
      onChat: (msg) => {
        if (msg?.type === 'CHAT_MESSAGE_DELETED' && msg.messageId) {
          setChatMessages((prev) => prev.filter((m) => String(m.id) !== String(msg.messageId)));
          return;
        }
        setChatMessages((prev) => [...prev, msg]);
      },
      onParticipants: (members) => {
        setParticipants(members);
      },
      onMembers: (members, meta) => {
        applyRoomSnapshot({
          members,
          locations: meta?.locations,
          statusCounts: meta?.statusCounts,
        });
        const meInList = Array.isArray(members)
          ? members.find((m) => m.username === username)
          : undefined;
        if (meInList) {
          const nextRoomRole =
            meInList.roomRole ||
            (meInList.isCreator || meInList.isRoomAdmin || meInList.hasFullAccess
              ? 'ROOM_ADMIN'
              : 'ROOM_VIEWER');
          const meAdmin = nextRoomRole === 'ROOM_ADMIN';
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  myRoomRole: nextRoomRole,
                  myRoomPermission: meInList.isCreator
                    ? 'OWNER'
                    : meAdmin
                    ? 'FULL_ACCESS'
                    : 'STANDARD',
                  canControlPlayback: meAdmin,
                  canManageParticipants: meAdmin,
                  canManageSettings: meAdmin,
                  canModerateChat: meAdmin,
                  myChatMuted: Boolean(!meAdmin && meInList.chatMuted),
                }
              : prev
          );
        }
      },
      onRoomEvent: (evt: RoomSnapshotEvent) => {
        if (evt.statusCounts) {
          setRoomStatusCounts(evt.statusCounts);
        }
        if (evt.type === 'ROOM_SETTINGS_UPDATED') {
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  name: typeof evt.name === 'string' && evt.name ? evt.name : prev.name,
                  chatLocked:
                    typeof evt.chatLocked === 'boolean' ? evt.chatLocked : prev.chatLocked,
                }
              : prev
          );
        }
        if (evt.type === 'ROOM_NETMIRROR_UPDATED') {
          const nextNm = (evt as any).netmirror ?? null;
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  netmirror: nextNm,
                }
              : prev
          );
        }
        if (evt.type === 'ROOM_ONLINE_MOVIE_UPDATED') {
          const nextMs = (evt as any).onlineMovieSync ?? null;
          if (!nextMs?.tmdbId) {
            setOnlineMovieWaitStatus(null);
          }
          setLastOnlineMovieSignalAction(nextMs ? 'MOVIE_LOAD' : 'MOVIE_CLEAR');
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  onlineMovieSync: nextMs,
                }
              : prev
          );
          if (nextMs?.tmdbId) {
            setWorkspaceMode('movies');
          }
        }
        if (evt.type === 'ROOM_NETMIRROR_SYNC_UPDATED') {
          const nextNmSync = (evt as any).netmirrorSync ?? null;
          if (!nextNmSync?.url) {
            setNetmirrorWaitStatus(null);
          }
          setLastNetMirrorSignalAction(nextNmSync ? 'NETMIRROR_NAVIGATE' : 'NETMIRROR_CLEAR');
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  netmirrorSync: nextNmSync,
                }
              : prev
          );
          if (nextNmSync?.url) {
            setWorkspaceMode('movies');
          }
        }
        if (evt.type === 'ROOM_YOUTUBE_UPDATED') {
          const nextYt = (evt as any).youtubeSync ?? null;
          setLastYouTubeSignalAction(nextYt ? 'YT_LOAD' : 'YT_CLEAR');
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  youtubeSync: nextYt,
                }
              : prev
          );
          if (nextYt?.videoId || nextYt?.playlistId) {
            setWorkspaceMode('youtube');
          }
        }
        if (evt.type === 'ROOM_LOCATION_SHARING_DISABLED' || evt.type === 'ROOM_MEMBER_LEFT') {
          if (evt.targetUsername) {
            setViewerLocations((prev) => {
              if (!prev[evt.targetUsername!]) return prev;
              const copy = { ...prev };
              delete copy[evt.targetUsername!];
              return copy;
            });
          }
        }
        if (evt.type === 'ROOM_MEMBER_REMOVED' && evt.targetUsername) {
          setViewerLocations((prev) => {
            if (!prev[evt.targetUsername!]) return prev;
            const copy = { ...prev };
            delete copy[evt.targetUsername!];
            return copy;
          });
          if (evt.targetUsername === username) {
            locationSharingRef.current = false;
            stopGeolocationTracking();
            setLocationSharingEnabled(false);
            socketClientRef.current?.disconnect();
            navigate(exitDestination);
            return;
          }
          if (selectedParticipantUsername === evt.targetUsername) {
            setSelectedParticipantUsername(null);
          }
        }
        if (evt.type === 'ROOM_ENDED') {
          setRoomEnded(true);
          locationSharingRef.current = false;
          stopGeolocationTracking();
          setLocationSharingEnabled(false);
          setViewerLocations({});
          setSyncState((prev) =>
            prev ? { ...prev, action: 'PAUSE', playing: false, updatedAt: Date.now() } : prev
          );
          setPermissionNotice({
            tone: 'info',
            message: evt.message || 'This room session was ended by the host.',
          });
          socketClientRef.current?.disconnect();
        }
      },
      onPermissions: (evt) => {
        if (evt?.targetUsername === username) {
          const isAdminNow =
            evt?.roomRole === 'ROOM_ADMIN' ||
            evt?.isRoomAdmin === true ||
            evt?.permissionLevel === 'FULL_ACCESS';
          setRoom((prev: any) =>
            prev
              ? {
                  ...prev,
                  myRoomRole: isAdminNow ? 'ROOM_ADMIN' : 'ROOM_VIEWER',
                  myRoomPermission: isAdminNow ? 'FULL_ACCESS' : 'STANDARD',
                  canControlPlayback: isAdminNow,
                  canManageParticipants: isAdminNow,
                  canManageSettings: isAdminNow,
                  canModerateChat: isAdminNow,
                }
              : prev
          );
          setPermissionNotice({
            tone: isAdminNow ? 'success' : 'info',
            message:
              evt?.message ||
              (isAdminNow ? 'Room Admin role granted.' : 'Room Admin role revoked.'),
          });
        }
        api
          .getRoomMembers(roomCode)
          .then((res) => applyRoomSnapshot(res))
          .catch(() => {});
      },
      onLocation: (loc) => {
        if (!loc?.username) return;
        if (loc.roomCode && loc.roomCode !== roomCode) return;
        setViewerLocations((prev) => {
          if (loc.removed || loc.enabled === false) {
            if (!prev[loc.username]) return prev;
            const copy = { ...prev };
            delete copy[loc.username];
            return copy;
          }
          const cur = prev[loc.username];
          if (
            cur &&
            cur.latitude === loc.latitude &&
            cur.longitude === loc.longitude &&
            cur.lastUpdated === loc.lastUpdated &&
            cur.online === loc.online
          ) {
            return prev;
          }
          return { ...prev, [loc.username]: loc };
        });
      },
      onTyping: (typer, status) => {
        if (typer === username) return;
        setTypingUsers((prev) => ({ ...prev, [typer]: status === 'typing' }));
      },
      onKicked: () => {
        locationSharingRef.current = false;
        stopGeolocationTracking();
        setLocationSharingEnabled(false);
        socketClientRef.current?.disconnect();
        navigate(exitDestination);
      },
    });

    return () => {
      socketClient.disconnect();
      if (socketClientRef.current === socketClient) {
        socketClientRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, roomJoined]);

  // Poll Analytics strictly after room join succeeds and halt immediately once the room ends
  useEffect(() => {
    if (!roomJoined || roomEnded || joinPhase !== 'joined') return;
    let active = true;
    const fetchStats = async () => {
      if (!active || (typeof document !== 'undefined' && document.hidden)) return;
      try {
        const stats = await api.getAnalytics(roomCode);
        if (!active) return;
        setAnalytics((prev: any) => {
          if (
            prev &&
            prev.activeViewers === stats.activeViewers &&
            prev.peakUsers === stats.peakUsers &&
            prev.playbackStatus === stats.playbackStatus &&
            Math.round(Number(prev.averageLatency || 0) * 10) ===
              Math.round(Number(stats.averageLatency || 0) * 10)
          ) {
            return prev;
          }
          return stats;
        });
      } catch (err: any) {
        if (err?.status === 404 || err?.status === 410) {
          try {
            const roomStatus = await api.getRoomDetails(roomCode);
            if (!active) return;
            if (roomStatus?.active === false) {
              setRoomEnded(true);
            }
          } catch (confirmErr: any) {
            if (active && (confirmErr?.status === 404 || confirmErr?.status === 410)) {
              setRoomEnded(true);
            }
          }
        }
      }
    };
    const interval = setInterval(fetchStats, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [roomCode, roomJoined, roomEnded, joinPhase]);

  // Auto-scroll chat
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const copyRoomCode = () => {
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    showToast({ body: `Room code ${roomCode} copied`, uniqueID: 'room-code-copy' });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareRoomLink = async () => {
    const shareUrl = buildShareRoomUrl(window.location.origin, roomCode);
    const res = await copyShareRoomLink(shareUrl);
    setShareFeedback(res);
    showToast({
      body: res.message,
      type: res.ok ? 'info' : 'error',
      uniqueID: 'room-link-share',
    });
    setTimeout(() => {
      setShareFeedback((prev) => (prev === res ? null : prev));
    }, 2500);
  };

  const handleSaveRoomPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRoomAdmin) return;
    if (!managePasswordInput) {
      setManagePasswordStatus({ ok: false, message: 'Enter a new room password or click Remove Password.' });
      return;
    }
    setIsUpdatingPassword(true);
    setManagePasswordStatus(null);
    try {
      const updated = await api.updateRoomPassword(roomCode, managePasswordInput);
      setRoom(updated);
      setManagePasswordInput('');
      setManagePasswordStatus({ ok: true, message: 'Room password updated.' });
    } catch (err: any) {
      setManagePasswordStatus({ ok: false, message: err.message || 'Failed to update room password.' });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleRemoveRoomPassword = async () => {
    if (!isRoomAdmin) return;
    setIsUpdatingPassword(true);
    setManagePasswordStatus(null);
    try {
      const updated = await api.updateRoomPassword(roomCode, null);
      setRoom(updated);
      setManagePasswordInput('');
      setManagePasswordStatus({ ok: true, message: 'Room password removed.' });
    } catch (err: any) {
      setManagePasswordStatus({ ok: false, message: err.message || 'Failed to remove room password.' });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleSaveRoomSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRoomAdmin) return;
    const cleanName = settingsNameInput.trim();
    if (!cleanName) {
      setSettingsStatus({ ok: false, message: 'Room name cannot be empty.' });
      return;
    }
    setIsUpdatingSettings(true);
    setSettingsStatus(null);
    try {
      const updated = await api.updateRoomSettings(roomCode, {
        name: cleanName,
        chatLocked: settingsChatLockedInput,
      });
      setRoom(updated);
      setSettingsStatus({ ok: true, message: 'Room settings updated.' });
    } catch (err: any) {
      setSettingsStatus({ ok: false, message: err?.message || 'Failed to update room settings.' });
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  const handleToggleChatLock = async () => {
    if (!isRoomAdmin) return;
    const nextLocked = !room?.chatLocked;
    try {
      const updated = await api.updateRoomSettings(roomCode, { chatLocked: nextLocked });
      setRoom(updated);
      setPermissionNotice({
        tone: 'info',
        message: nextLocked ? 'Room chat locked for viewers.' : 'Room chat unlocked for viewers.',
      });
    } catch (err: any) {
      setPermissionNotice({ tone: 'error', message: err?.message || 'Could not update chat lock.' });
    }
  };

  const handleDeleteChatMessage = async (messageId?: string | number) => {
    if (!isRoomAdmin || !messageId) return;
    try {
      await api.deleteRoomChatMessage(roomCode, String(messageId));
      setChatMessages((prev) => prev.filter((m) => String(m.id) !== String(messageId)));
    } catch (err: any) {
      setPermissionNotice({ tone: 'error', message: err?.message || 'Could not delete message.' });
    }
  };

  const handleToggleChatMuteMember = async (member: RoomMemberItem) => {
    if (!isRoomAdmin || !member?.username) return;
    setUpdatingPermissionUser(member.username);
    setPermissionNotice(null);
    try {
      const res = await api.moderateRoomMemberChat(roomCode, member.username, !member.chatMuted);
      applyRoomSnapshot({ members: res.members });
      setPermissionNotice({ tone: 'info', message: res.message });
    } catch (err: any) {
      setPermissionNotice({ tone: 'error', message: err?.message || 'Could not update chat moderation.' });
    } finally {
      setUpdatingPermissionUser(null);
    }
  };

  const handlePlaybackChange = (
    action:
      | 'PLAY'
      | 'PAUSE'
      | 'SEEK'
      | 'BUFFERING'
      | 'TIME_HEARTBEAT'
      | 'ERROR'
      | 'VIDEO_ENDED'
      | 'QUALITY_CHANGED',
    time: number,
    extra?: {
      playbackRate?: number;
      playing?: boolean;
      quality?: string;
      reason?: string;
      duration?: number;
      coordinatedSeek?: boolean;
      wasPlaying?: boolean;
      operationId?: string;
    }
  ) => {
    if (!hasRoomFullAccess && action !== 'BUFFERING' && action !== 'QUALITY_CHANGED') {
      return;
    }
    const vid = room?.currentVideo;
    socketClientRef.current?.sendPlaybackSync(action, time, vid?.id, {
      ...extra,
      provider: vid?.source === 'drive' ? 'google_drive' : vid?.source,
      fileId: vid?.source === 'public_library' ? undefined : vid?.driveFileId,
      mediaId: vid?.id ? String(vid.id) : undefined,
    });
  };

  const handleSelectVideo = async (videoId: number | string) => {
    try {
      const selectedItem = videoLibrary.find((v) => String(v.id) === String(videoId));
      setDriveSharingNotice(null);
      if (selectedItem?.source === 'drive' && selectedItem?.driveFileId) {
        const targetFileId = String(selectedItem.driveFileId);
        let seededHostPlayback = false;
        let selectionSucceeded = false;
        driveSelectionInFlightFileIdRef.current = targetFileId;
        try {
          const res = await api.selectRoomDriveVideo(roomCode, targetFileId, false);
          if (res.hostPlayback && driveProviderRef.current) {
            seededDriveFileIdRef.current = res.hostPlayback.fileId ?? null;
            seededDriveRetryRef.current = drivePlaybackRetryNonce;
            setDrivePlayback(driveProviderRef.current.seedSession(res.hostPlayback));
            setDrivePlaybackError(null);
            setDrivePlaybackLoading(false);
            seededHostPlayback = true;
          }
          setRoom(res.room);
          selectionSucceeded = true;
          setDriveSharingNotice(res.sharingNotice || null);
          setShowVideoModal(false);
        } finally {
          if (driveSelectionInFlightFileIdRef.current === targetFileId) {
            driveSelectionInFlightFileIdRef.current = null;
          }
          if (selectionSucceeded && !seededHostPlayback) {
            setDrivePlaybackRetryNonce((n) => n + 1);
          }
        }
        return;
      }

      const updatedRoom = await api.changeVideo(roomCode, videoId);
      setRoom(updatedRoom);
      setShowVideoModal(false);

      // Automatically trigger local file selection ONLY for local verified files
      if (hasRoomFullAccess && selectedItem?.source === 'local') {
        setTimeout(() => {
          if (videoFileInputRef.current) {
            console.log("[Select Video] Automatically triggering local file selection...");
            videoFileInputRef.current.click();
          }
        }, 300);
      }
    } catch (err: any) {
      alert(formatDriveUserError(err, 'Could not change video.'));
    }
  };

  const handleSelectGoogleDriveVideo = async (
    video: DriveVideoItem,
    options: { preferPublic: boolean }
  ) => {
    setSelectingDriveFileId(video.fileId);
    driveSelectionInFlightFileIdRef.current = video.fileId;
    let seededHostPlayback = false;
    let selectionSucceeded = false;
    try {
      const res = await api.selectRoomDriveVideo(roomCode, video.fileId, options.preferPublic);
      if (res.hostPlayback && driveProviderRef.current) {
        seededDriveFileIdRef.current = res.hostPlayback.fileId ?? null;
        seededDriveRetryRef.current = drivePlaybackRetryNonce;
        setDrivePlayback(driveProviderRef.current.seedSession(res.hostPlayback));
        setDrivePlaybackError(null);
        setDrivePlaybackLoading(false);
        seededHostPlayback = true;
      }
      setRoom(res.room);
      selectionSucceeded = true;
      setDriveSharingNotice(res.sharingNotice || null);
      setShowVideoModal(false);
      setVideoModalView('options');
    } catch (err: unknown) {
      alert(formatDriveUserError(err, 'Could not load that Google Drive video in this room.'));
    } finally {
      if (driveSelectionInFlightFileIdRef.current === video.fileId) {
        driveSelectionInFlightFileIdRef.current = null;
      }
      if (selectionSucceeded && !seededHostPlayback) {
        setDrivePlaybackRetryNonce((n) => n + 1);
      }
      setSelectingDriveFileId(null);
    }
  };

  const handleConnectGoogleDriveFromRoom = async () => {
    try {
      await connectGoogleDriveWithAccountChooser({
        driveStatus: driveOAuthStatus,
        redirectPath: `/room/${roomCode}`,
        onSuccess: async () => {
          const updated = await api.getGoogleDriveStatus().catch(() => null);
          if (updated) setDriveOAuthStatus(updated);
          setDrivePlaybackRetryNonce((n) => n + 1);
        },
      });
    } catch (err: unknown) {
      alert(formatDriveUserError(err, 'Could not start Google Drive connection.'));
    }
  };

  const handleConfirmRemoveMember = async (member: RoomMemberItem) => {
    if (!canManageRoomPermissions || !member?.username) return;
    setRemovingMemberUsername(member.username);
    setPermissionNotice(null);
    try {
      const res = await api.removeRoomMember(roomCode, member.username);
      applyRoomSnapshot({
        members: res.members,
        locations: res.locations,
        statusCounts: res.statusCounts,
      });
      setPermissionNotice({
        tone: 'info',
        message: res.message || `${member.username} was removed from the room.`,
      });
      if (selectedParticipantUsername === member.username) {
        setSelectedParticipantUsername(null);
      }
    } catch (err: any) {
      setPermissionNotice({
        tone: 'error',
        message: err?.message || 'Unable to remove participant from room.',
      });
    } finally {
      setRemovingMemberUsername(null);
    }
  };

  const handleLocateParticipantOnMap = (targetUsername: string) => {
    setSelectedParticipantUsername(targetUsername);
    setActiveTab('map');
    setMapFocusUsername(targetUsername);
    setMapFocusNonce((n) => n + 1);
  };

  const handleConfirmGrantFullAccess = async () => {
    if (!grantDialogMember || !canManageRoomPermissions) return;
    const targetName = grantDialogMember.username;
    setUpdatingPermissionUser(targetName);
    setPermissionNotice(null);
    try {
      const res = await api.updateRoomMemberRole(roomCode, targetName, 'ROOM_ADMIN');
      applyRoomSnapshot({ members: res.members, statusCounts: res.statusCounts });
      setPermissionNotice({
        tone: 'success',
        message: res.message || `${targetName} is now a Room Admin.`,
      });
      setGrantDialogMember(null);
    } catch (err: any) {
      setPermissionNotice({
        tone: 'error',
        message: err?.message || 'Could not grant Room Admin.',
      });
    } finally {
      setUpdatingPermissionUser(null);
    }
  };

  const handleRevokeFullAccess = async (targetName: string) => {
    if (!canManageRoomPermissions) return;
    setUpdatingPermissionUser(targetName);
    setPermissionNotice(null);
    try {
      const res = await api.updateRoomMemberRole(roomCode, targetName, 'ROOM_VIEWER');
      applyRoomSnapshot({ members: res.members, statusCounts: res.statusCounts });
      setPermissionNotice({
        tone: 'info',
        message: res.message || `Room Admin revoked for ${targetName}.`,
      });
    } catch (err: any) {
      setPermissionNotice({
        tone: 'error',
        message: err?.message || 'Could not revoke Room Admin.',
      });
    } finally {
      setUpdatingPermissionUser(null);
    }
  };

  const isChatBlockedForSelf = !isRoomAdmin && Boolean(room?.chatLocked || room?.myChatMuted);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isChatBlockedForSelf) return;
    socketClientRef.current?.sendChatMessage(chatInput.trim(), 'TEXT');
    socketClientRef.current?.sendTypingStatus('stopped');
    setChatInput('');
  };

  const handleChatInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setChatInput(e.target.value);
    socketClientRef.current?.sendTypingStatus('typing');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => { socketClientRef.current?.sendTypingStatus('stopped'); }, 2000);
  };

  const handleEmojiClick = (emoji: string) => {
    setChatInput((prev) => prev + emoji);
    setIsEmojiOpen(false);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { socketClientRef.current?.sendChatMessage(reader.result as string, 'IMAGE'); };
    reader.readAsDataURL(file);
  };

  const handleExitRoom = async () => {
    if (isAdmin) {
      setShowEndSessionConfirm(true);
      return;
    }
    locationSharingRef.current = false;
    stopGeolocationTracking();
    setLocationSharingEnabled(false);
    try {
      await api.leaveRoom(roomCode);
    } catch {
      // Proceed cleanly to dashboard even if backend already closed the session
    }
    socketClientRef.current?.disconnect();
    navigate(exitDestination);
  };

  const handleConfirmEndSession = async () => {
    setEndingSession(true);
    locationSharingRef.current = false;
    stopGeolocationTracking();
    setLocationSharingEnabled(false);
    try {
      await api.endSession(roomCode);
    } catch {
      // Proceed back to dashboard even if session was already terminated
    } finally {
      socketClientRef.current?.disconnect();
      setEndingSession(false);
      setShowEndSessionConfirm(false);
      navigate(exitDestination);
    }
  };

  // ── New workflow: Native Browser Download ──────────────────────────────────
  const handleDownloadVideo = () => {
    const vid = room?.currentVideo;
    if (!vid) return;
    const apiBase = import.meta.env.VITE_API_URL;
    const downloadUrl = vid.downloadUrl
      || (vid.source === 'drive' && vid.driveFileId
          ? `${apiBase}/api/drive/stream/${vid.driveFileId}`
          : `${apiBase}/api/videos/${vid.id}/stream`);
    window.open(downloadUrl, '_blank');
  };

  // ── New workflow: File Verification ────────────────────────────────────────
  const getVideoDuration = (file: File): Promise<number> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.preload = 'metadata';
      const timeout = setTimeout(() => {
        URL.revokeObjectURL(url);
        video.src = '';
        resolve(0);
      }, 3000);
      video.onloadedmetadata = () => {
        clearTimeout(timeout);
        const dur = video.duration;
        URL.revokeObjectURL(url);
        video.src = '';
        resolve(dur);
      };
      video.onerror = () => {
        clearTimeout(timeout);
        URL.revokeObjectURL(url);
        video.src = '';
        resolve(0);
      };
      video.src = url;
    });
  };

  const computeSHA256 = async (file: File): Promise<string> => {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  };

  const getVideoMetadata = (file: File): Promise<{ duration: number; resolution: string }> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.preload = 'metadata';
      const timeout = setTimeout(() => {
        URL.revokeObjectURL(url);
        video.src = '';
        resolve({ duration: 0, resolution: 'Unknown' });
      }, 3000);
      video.onloadedmetadata = () => {
        clearTimeout(timeout);
        const dur = video.duration;
        const res = video.videoWidth && video.videoHeight ? `${video.videoWidth}x${video.videoHeight}` : 'Unknown';
        URL.revokeObjectURL(url);
        video.src = '';
        resolve({ duration: dur, resolution: res });
      };
      video.onerror = () => {
        clearTimeout(timeout);
        URL.revokeObjectURL(url);
        video.src = '';
        resolve({ duration: 0, resolution: 'Unknown' });
      };
      video.src = url;
    });
  };

  const handleHostLocalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'mkv' || ext === 'avi' || ext === 'mov') {
      const proceed = window.confirm(
        `Warning: You selected a .${ext} file ("${file.name}").\n\n` +
        `Web browsers do not natively support playing .${ext} files. Other viewers in this watchroom will likely experience a black screen or playback errors.\n\n` +
        `We strongly recommend converting this file to .mp4 (H.264 video + AAC audio) or .webm format.\n\n` +
        `Do you want to proceed anyway?`
      );
      if (!proceed) {
        if (e.target) e.target.value = "";
        return;
      }
    }

    setIsProcessingHostFile(true);
    try {
      console.log("[Host Local File Selection] Reading file:", file.name);

      // Extract duration and resolution
      const meta = await getVideoMetadata(file);
      console.log("[Host Local File Selection] Extracted metadata:", meta);

      // Calculate checksum in browser
      let checksum = "";
      try {
        checksum = await computeSHA256(file);
        console.log("[Host Local File Selection] Generated Checksum:", checksum);
      } catch (err) {
        console.warn("Checksum calculation failed on host", err);
      }

      // Create video object in database with source: 'local'
      const payload = {
        title: file.name,
        fileName: file.name,
        size: file.size,
        duration: meta.duration || 180.0,
        resolution: meta.resolution,
        checksum: checksum || null
      };

      const localVideo = await api.createLocalVideoMetadata(payload);
      console.log("[Host Local File Selection] Registered local video metadata on server:", localVideo);

      // Change video for the room to this localVideo ID and send CHANGE_VIDEO broadcast
      const updatedRoom = await api.changeVideo(roomCode, localVideo.id);
      selectedLocalVideoKeyRef.current = String(localVideo.id);
      socketClientRef.current?.sendPlaybackSync('CHANGE_VIDEO', 0, localVideo.id);

      // Set host's local video state directly as 'correct' and bypass verification checks
      if (localVideoObjectUrlRef.current) {
        URL.revokeObjectURL(localVideoObjectUrlRef.current);
      }
      const objUrl = URL.createObjectURL(file);
      localVideoObjectUrlRef.current = objUrl;
      setLocalVideoUrl(objUrl);

      setVerificationDetails({
        nameMatch: true,
        sizeMatch: true,
        durationMatch: true,
        checksumMatch: checksum ? true : null,
        fileName: file.name,
        fileSize: file.size,
        fileDuration: meta.duration,
        fileMimeType: file.type || "video/mp4",
        fileChecksum: checksum
      });
      setVerificationStatus('correct');
      setSelectedFileName(file.name);
      setRoom(updatedRoom);

      // Send viewer ready status to unlock start playback
      socketClientRef.current?.sendViewerReady(10.0);

      // Close modal and reset view without unmounting the room or wiping localVideoUrl
      setShowVideoModal(false);
      setVideoModalView('options');
      await loadRoomInfo(undefined, undefined, { silent: true });
    } catch (err: any) {
      console.error("[Host Local File Selection] Error processing host local file:", err);
      alert("Failed to parse local video metadata. Please verify the file is a valid video file.");
    } finally {
      setIsProcessingHostFile(false);
      if (hostLocalFileInputRef.current) {
        hostLocalFileInputRef.current.value = "";
      }
    }
  };

  const handleLocalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      console.log("[Verification Debug] File selection cancelled or no file selected.");
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'mkv' || ext === 'avi' || ext === 'mov') {
      const proceed = window.confirm(
        `Warning: You selected a .${ext} file ("${file.name}").\n\n` +
        `Web browsers do not natively support playing .${ext} files. You will likely experience a black screen or playback errors.\n\n` +
        `We strongly recommend converting this file to .mp4 (H.264 video + AAC audio) or .webm format.\n\n` +
        `Do you want to proceed anyway?`
      );
      if (!proceed) {
        if (e.target) e.target.value = "";
        return;
      }
    }
    const vid = room?.currentVideo;
    if (!vid) {
      console.warn("[Verification Debug] Cannot select file: No current room video metadata found.");
      return;
    }

    console.log("[Verification Debug] =========================================");
    console.log("[Verification Debug] LOCAL MOVIE SELECTION TRIGGERED");
    console.log("[Verification Debug] =========================================");
    console.log("[Verification Debug] Selected file object:", file);
    console.log("[Verification Debug] File name:", file.name);
    console.log("[Verification Debug] File size (bytes):", file.size);
    console.log("[Verification Debug] MIME type:", file.type);
    console.log("[Verification Debug] Expected Movie title:", vid.title);
    console.log("[Verification Debug] Expected size:", vid.size);
    console.log("[Verification Debug] Expected duration:", vid.duration);

    setIsVerifying(true);
    setVerificationStatus('verifying');
    setSelectedFileName(file.name);

    if (localVideoObjectUrlRef.current) {
      URL.revokeObjectURL(localVideoObjectUrlRef.current);
      localVideoObjectUrlRef.current = null;
    }
    setLocalVideoUrl(null);

    // Bypass verification for Room Admin / Host
    if (isRoomAdmin) {
      console.log("[Admin Local File Selection] Skipping verification checks for Admin. Directly selecting video.");
      selectedLocalVideoKeyRef.current = String(vid.id);
      const objUrl = URL.createObjectURL(file);
      localVideoObjectUrlRef.current = objUrl;
      setLocalVideoUrl(objUrl);

      setVerificationDetails({
        nameMatch: true,
        sizeMatch: true,
        durationMatch: true,
        checksumMatch: true,
        fileName: file.name,
        fileSize: file.size,
        fileDuration: vid.duration || 0,
        fileMimeType: file.type || "video/mp4",
        fileChecksum: vid.checksum || "",
      });

      setVerificationStatus('correct');
      socketClientRef.current?.sendViewerReady(10.0);
      setIsVerifying(false);
      if (videoFileInputRef.current) {
        videoFileInputRef.current.value = '';
      }
      return;
    }

    try {
      // 1. Name Match: case-insensitive, extension-stripped, robust space/underscore handling
      const cleanString = (str: string) => str.replace(/\.[^.]+$/, '').toLowerCase().replace(/[-_\s]+/g, ' ').trim();
      const cleanFile = cleanString(file.name);
      const cleanExpected = cleanString(vid.title || '');
      const nameMatch = cleanFile === cleanExpected || cleanFile.includes(cleanExpected) || cleanExpected.includes(cleanFile);

      // 2. Size Match: matches or within 1% tolerance
      const sizeDiff = Math.abs(file.size - (vid.size || 0));
      const sizeTolerance = (vid.size || 0) * 0.01;
      const sizeMatch = (vid.size && vid.size > 0) ? (sizeDiff <= sizeTolerance) : true;

      // 3. Duration Match: matches within ±2 seconds
      const fileDuration = await getVideoDuration(file);
      console.log("[Verification Debug] Extracted duration (seconds):", fileDuration);
      
      const durationDiff = Math.abs(fileDuration - (vid.duration || 0));
      const durationMatch = (vid.duration && vid.duration > 0) 
        ? (fileDuration > 0 && durationDiff <= 2) 
        : true;

      // 4. SHA-256 Checksum: preferred, calculated for files < 150MB to avoid freezing
      let fileChecksum = '';
      let checksumMatch: boolean | null = null;
      if (vid.checksum) {
        if (file.size < 150 * 1024 * 1024) {
          try {
            console.log("[Verification Debug] Calculating SHA-256 checksum...");
            fileChecksum = await computeSHA256(file);
            checksumMatch = fileChecksum === vid.checksum;
            console.log("[Verification Debug] Computed checksum:", fileChecksum);
          } catch (e) {
            console.warn("[Verification Debug] Checksum computation failed:", e);
          }
        } else {
          console.log("[Verification Debug] File size too large (>150MB). Skipping checksum calculation to prevent tab crash.");
        }
      }

      const details: VerificationDetails = {
        nameMatch,
        sizeMatch,
        durationMatch,
        checksumMatch,
        fileName: file.name,
        fileSize: file.size,
        fileDuration,
        fileMimeType: file.type,
        fileChecksum,
      };
      setVerificationDetails(details);

      // Verification decision: all three checks must pass for viewers
      // Room Admins can confirm local files cleanly without viewer blocking
      const verified = isRoomAdmin ? true : (nameMatch && sizeMatch && durationMatch && (checksumMatch !== false));

      console.log("[Verification Debug] Verification checks:", { nameMatch, sizeMatch, durationMatch, checksumMatch });
      console.log("[Verification Debug] Verification result:", verified);
      
      if (!verified) {
        console.log("[Verification Debug] Reason for failure:", {
          nameMismatch: !nameMatch ? `Clean selected name "${cleanFile}" did not match expected "${cleanExpected}"` : null,
          sizeMismatch: !sizeMatch ? `Selected size ${file.size} B is outside 1% tolerance of expected ${vid.size} B` : null,
          durationMismatch: !durationMatch ? `Selected duration ${fileDuration}s is outside 2s tolerance of expected ${vid.duration}s` : null,
          checksumMismatch: checksumMatch === false ? `SHA-256 checksum mismatch` : null
        });
      }

      if (verified) {
        selectedLocalVideoKeyRef.current = String(vid.id);
        const objUrl = URL.createObjectURL(file);
        localVideoObjectUrlRef.current = objUrl;
        setLocalVideoUrl(objUrl);
        setVerificationStatus('correct');
        socketClientRef.current?.sendViewerReady(10.0);
      } else {
        selectedLocalVideoKeyRef.current = null;
        setVerificationStatus('wrong');
        socketClientRef.current?.sendViewerReady(0.0);
      }
    } catch (err) {
      console.error('[Verification Debug] Error in verification workflow:', err);
      setVerificationStatus('wrong');
      setVerificationDetails(null);
      socketClientRef.current?.sendViewerReady(0.0);
    } finally {
      setIsVerifying(false);
      if (videoFileInputRef.current) {
        videoFileInputRef.current.value = '';
      }
    }
  };

  const emojis = ['😀', '😂', '🔥', '🎉', '🍿', '👍', '❤️', '😮', '😮\u200d💨', '👏'];

  // ── Render video area ──────────────────────────────────────────────────────
  const renderVideoArea = () => {
    const vid = room?.currentVideo;

    // ── Phase 0: No movie selected by host yet ──────────────────────────────
    if (!vid) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full rounded-xl overflow-hidden bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)]"
        >
          <div className="flex flex-col items-center justify-center py-16 sm:py-20 px-6 sm:px-8 text-center">
            <div className="mb-5 w-16 h-16 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center">
              <Clapperboard className="w-8 h-8 text-[var(--mb-text-muted)]" aria-hidden="true" />
            </div>

            <h3 className="text-lg font-semibold text-[var(--mb-text-primary)] tracking-tight mb-2">
              {hasRoomFullAccess ? 'Choose a Video to Broadcast' : 'No Video Selected Yet'}
            </h3>
            <p className="text-sm text-[var(--mb-text-muted)] max-w-md leading-relaxed">
              {hasRoomFullAccess
                ? 'Select media from the library, Google Drive, or your device. Everyone in the room watches in sync.'
                : 'The host has not chosen a video yet. Playback will appear here automatically once ready.'}
            </p>

            {hasRoomFullAccess ? (
              <div className="mt-6">
                <Button
                  type="button"
                  variant="brand"
                  size="lg"
                  onClick={() => setShowVideoModal(true)}
                >
                  <Film className="w-4 h-4" aria-hidden="true" />
                  Select Media
                </Button>
              </div>
            ) : (
              <div className="mt-6">
                <StatusBadge tone="info">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Waiting for host to select media...
                </StatusBadge>
              </div>
            )}
          </div>
        </motion.div>
      );
    }

    // ── Phase 1+: Google Drive Direct / Adaptive Streaming ────────────────
    if (vid.source === 'drive') {
      return (
        <div className="space-y-5">
          {driveSharingNotice && hasRoomFullAccess && (
            <AlertBanner tone="info" message={driveSharingNotice} />
          )}

          {drivePlaybackLoading ? (
            <div
              className="w-full rounded-2xl overflow-hidden bg-[#05070b] border border-[#263044] flex flex-col items-center justify-center p-6 text-center gap-3"
              style={{ aspectRatio: '16/9' }}
            >
              <RefreshCw className="w-8 h-8 text-[#8B5CF6] animate-spin" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#f8fafc]">Preparing Google Drive Stream...</p>
              <p className="text-xs text-[#94a3b8] max-w-sm">
                Verifying your Drive access and probing Range headers for instant seeking.
              </p>
            </div>
          ) : drivePlaybackError ? (
            <div
              className="w-full rounded-2xl overflow-hidden bg-[#0b0f18] border border-rose-500/35 flex flex-col items-center justify-center p-6 text-center gap-4"
              style={{ aspectRatio: '16/9' }}
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-rose-400" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1.5">
                <p className="text-sm font-bold text-[#f8fafc]">Google Drive Playback Unavailable</p>
                <p className="text-xs text-[#cbd5e1] leading-relaxed">{drivePlaybackError}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  type="button"
                  variant="brand"
                  size="sm"
                  onClick={() => setDrivePlaybackRetryNonce((n) => n + 1)}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retry
                </Button>
                {driveConnectNeeded && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleConnectGoogleDriveFromRoom}
                  >
                    <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
                    Connect Google Drive
                  </Button>
                )}
              </div>
            </div>
          ) : drivePlayback && (!drivePlayback.mediaUrl || drivePlayback.usesPreviewFallback) && drivePlayback.session.previewUrl ? (
            <div className="space-y-3">
              {drivePlayback.compatibilityMessage && (
                <AlertBanner tone="warning" message={drivePlayback.compatibilityMessage} />
              )}
              <div
                className="w-full rounded-2xl overflow-hidden border border-[#263044] bg-black"
                style={{ aspectRatio: '16/9' }}
              >
                <iframe
                  title={vid.title || 'Google Drive Preview'}
                  src={drivePlayback.session.previewUrl}
                  className="w-full h-full border-0"
                  allow="autoplay; fullscreen"
                  allowFullScreen
                />
              </div>
            </div>
          ) : drivePlayback?.mediaUrl ? (
            <VideoPlayer
              videoUrl={drivePlayback.mediaUrl}
              crossOrigin={drivePlayback.requiresCredentialsCookie ? 'use-credentials' : undefined}
              isAdmin={hasRoomFullAccess}
              isHeartbeatEmitter={hasRoomFullAccess && (!activeControllerUsername || activeControllerUsername === username)}
              clockOffsetMs={clockOffsetMs}
              rttMs={socketRttMs}
              isSocketReconnecting={isSocketReconnecting}
              currentUsername={username}
              videoSource="drive"
              isPlayDisabled={!hasRoomFullAccess}
              adaptiveSupported={drivePlayback.session.adaptiveSupported}
              adaptiveManifestType={drivePlayback.session.adaptiveManifestType}
              qualities={drivePlayback.session.qualities}
              previewFallbackUrl={drivePlayback.session.previewUrl}
              compatibilityWarning={drivePlayback.compatibilityMessage}
              initialPlaybackMethod={drivePlayback.session.playbackMethod}
              onRetry={() => {
                seededDriveFileIdRef.current = null;
                setDrivePlaybackRetryNonce((n) => n + 1);
              }}
              onQualityChange={(qualityLabel) =>
                handlePlaybackChange('QUALITY_CHANGED', 0, { quality: qualityLabel })
              }
              onPlaybackChange={handlePlaybackChange}
              onSeekAck={(ack) => socketClientRef.current?.sendSeekAck(ack)}
              onTelemetrySample={(metrics) => socketClientRef.current?.sendPlaybackMetrics(metrics)}
              syncState={syncState}
            />
          ) : null}

          <div className="rounded-2xl bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone="info">Google Drive</StatusBadge>
                {drivePlayback?.session?.supportsRange && (
                  <StatusBadge tone="success">Range Seeking Ready</StatusBadge>
                )}
              </div>
              <h3 className="text-base font-bold text-[var(--mb-text-primary)] truncate">{vid.title}</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mb-text-muted)] tabular-nums">
                {vid.duration > 0 && <span>{formatDuration(vid.duration)}</span>}
                {vid.size > 0 && <span>{formatBytes(vid.size)}</span>}
                {vid.resolution && <span>{vid.resolution}</span>}
              </div>
            </div>
            {hasRoomFullAccess && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowVideoModal(true)}
              >
                <Film className="w-4 h-4" aria-hidden="true" />
                Change Video
              </Button>
            )}
          </div>
        </div>
      );
    }

    // ── Phase 1+: Direct Server-Uploaded Movie or Public Library Stream ───────────
    if (vid.source === 'upload' || vid.source === 'public_library') {
      const apiBase = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '').replace(/\/api$/, '');
      const uploadUrl =
        vid.source === 'public_library'
          ? publicLibraryStreamUrl ||
            (vid.downloadUrl
              ? (vid.downloadUrl.startsWith('http') ? vid.downloadUrl : `${apiBase}${vid.downloadUrl}`)
              : `${apiBase}/api/public-library/items/${vid.id}/stream`)
          : vid.downloadUrl
            ? (vid.downloadUrl.startsWith('http') ? vid.downloadUrl : `${apiBase}${vid.downloadUrl}`)
            : `${apiBase}/api/videos/${vid.id}/stream`;

      if (vid.source === 'public_library' && publicLibraryLoading && !publicLibraryStreamUrl) {
        return (
          <div className="w-full rounded-2xl border border-[#263044] bg-[#0B0D14] flex flex-col items-center justify-center p-8 text-center gap-3" style={{ aspectRatio: '16/9' }}>
            <RefreshCw className="w-8 h-8 animate-spin text-[#60a5fa]" aria-hidden="true" />
            <span className="text-sm font-medium text-slate-200">Connecting Public Library stream...</span>
          </div>
        );
      }

      if (vid.source === 'public_library' && publicLibraryError) {
        return (
          <div className="w-full rounded-2xl border border-rose-500/30 bg-[#0B0D14] flex flex-col items-center justify-center p-8 text-center gap-3" style={{ aspectRatio: '16/9' }}>
            <span className="text-sm font-semibold text-rose-300">{publicLibraryError}</span>
            <Button type="button" variant="brand" size="sm" onClick={() => setPublicLibraryRetryNonce((n) => n + 1)}>
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry Stream
            </Button>
          </div>
        );
      }

      return (
        <div className="space-y-5">
          <VideoPlayer
            videoUrl={uploadUrl}
            crossOrigin={vid.source === 'upload' ? 'use-credentials' : undefined}
            isAdmin={hasRoomFullAccess}
            isHeartbeatEmitter={hasRoomFullAccess && (!activeControllerUsername || activeControllerUsername === username)}
            clockOffsetMs={clockOffsetMs}
            rttMs={socketRttMs}
            isSocketReconnecting={isSocketReconnecting}
            currentUsername={username}
            videoSource="remote"
            isPlayDisabled={!hasRoomFullAccess}
            onRetry={() => {
              if (vid.source === 'public_library') {
                setPublicLibraryRetryNonce((n) => n + 1);
              }
            }}
            onPlaybackChange={handlePlaybackChange}
            onSeekAck={(ack) => socketClientRef.current?.sendSeekAck(ack)}
            onTelemetrySample={(metrics) => socketClientRef.current?.sendPlaybackMetrics(metrics)}
            syncState={syncState}
          />
          <div className="rounded-2xl bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <StatusBadge tone={vid.source === 'public_library' ? 'info' : 'neutral'}>
                {vid.source === 'public_library' ? 'Public Library' : 'Uploaded Video'}
              </StatusBadge>
              <h3 className="text-base font-bold text-[var(--mb-text-primary)] truncate">{vid.title}</h3>
            </div>
            {hasRoomFullAccess && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowVideoModal(true)}
              >
                <Film className="w-4 h-4" aria-hidden="true" />
                Change Video
              </Button>
            )}
          </div>
        </div>
      );
    }

    // ── Phase 1+: Local movie selected — SHA-256 verification workflow card ──
    return (
      <div className="space-y-5">
        {/* ── Video Player (shown only after successful verification) ── */}
        <AnimatePresence>
          {verificationStatus === 'correct' && localVideoUrl && (
            <motion.div
              key="player"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.25 }}
            >
              <VideoPlayer
                videoUrl={localVideoUrl}
                isAdmin={hasRoomFullAccess}
                isHeartbeatEmitter={hasRoomFullAccess && (!activeControllerUsername || activeControllerUsername === username)}
                clockOffsetMs={clockOffsetMs}
                rttMs={socketRttMs}
                isSocketReconnecting={isSocketReconnecting}
                currentUsername={username}
                videoSource={
                  vid?.source === 'local'
                    ? 'local'
                    : vid?.source === 'drive'
                      ? 'drive'
                      : 'remote'
                }
                isPlayDisabled={
                  hasRoomFullAccess ? (viewerReadyStatus ? !viewerReadyStatus.allReady : true) : true
                }
                onPlaybackChange={handlePlaybackChange}
                onSeekAck={(ack) => socketClientRef.current?.sendSeekAck(ack)}
                syncState={syncState}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Placeholder screen while not yet verified ── */}
        <AnimatePresence>
          {verificationStatus !== 'correct' && (
            <motion.div
              key="placeholder"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="w-full rounded-2xl overflow-hidden relative bg-[#05070b] border border-[#263044]"
              style={{ aspectRatio: '16/9' }}
            >
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6">
                <AnimatePresence mode="wait">
                  {verificationStatus === 'verifying' && (
                    <motion.div
                      key="verifying"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex flex-col items-center gap-4 text-center"
                    >
                      <div className="w-16 h-16 rounded-2xl bg-[#111520] border border-[#263044] flex items-center justify-center">
                        <RefreshCw className="w-7 h-7 text-[#60a5fa] animate-spin" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="font-bold text-[#f8fafc] text-sm">Verifying Movie File...</p>
                        <p className="text-xs text-[#94a3b8] mt-1">
                          Computing SHA-256 checksum for {selectedFileName || 'your file'}
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {verificationStatus === 'wrong' && (
                    <motion.div
                      key="wrong"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex flex-col items-center gap-4 max-w-sm text-center"
                    >
                      <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center">
                        <ShieldX className="w-8 h-8 text-rose-400" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="font-bold text-rose-300 text-sm">Incorrect Movie File</p>
                        <p className="text-xs text-[#94a3b8] mt-1.5 leading-relaxed">
                          The selected file does not match the movie chosen by the host. Please pick
                          the matching file below.
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {verificationStatus === 'unselected' && (
                    <motion.div
                      key="idle"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex flex-col items-center gap-4 text-center max-w-sm"
                    >
                      <div className="w-16 h-16 rounded-2xl bg-[#111520] border border-[#263044] flex items-center justify-center">
                        <Film className="w-8 h-8 text-[#94a3b8]" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="font-bold text-[#f8fafc] text-sm">Awaiting Local Movie File</p>
                        <p className="text-xs text-[#94a3b8] mt-1 leading-relaxed">
                          Download the movie below if needed, then select your local file to verify
                          synchronization readiness.
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Movie Metadata + Verification Action Card ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl overflow-hidden bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)]"
        >
          <div className="p-5 sm:p-6 space-y-5">
            {/* Movie info row */}
            <div className="flex items-start gap-4">
              <div className="shrink-0 w-12 h-16 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center">
                <Film className="w-5 h-5 text-[var(--mb-accent-primary)]" aria-hidden="true" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  {vid.source === 'drive' && <StatusBadge tone="info">Google Drive</StatusBadge>}
                  {vid.source === 'local' && (
                    <StatusBadge tone="neutral">Local Movie (Host Computer)</StatusBadge>
                  )}
                </div>
                <h3 className="text-base font-semibold text-[var(--mb-text-primary)] truncate">{vid.title}</h3>
                {vid.description && (
                  <p className="text-sm text-[var(--mb-text-muted)] mt-1 line-clamp-2">{vid.description}</p>
                )}

                {/* Metadata pills */}
                <div className="flex flex-wrap items-center gap-2 mt-3 tabular-nums">
                  {vid.duration > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]">
                      <Clock className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
                      {formatDuration(vid.duration)}
                    </span>
                  )}
                  {vid.size > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]">
                      <Download className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
                      {formatBytes(vid.size)}
                    </span>
                  )}
                  {vid.resolution && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]">
                      <Monitor className="w-3.5 h-3.5 text-[var(--mb-accent-control)]" aria-hidden="true" />
                      {vid.resolution}
                    </span>
                  )}
                  {vid.checksum && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-500">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      SHA-256 Verified
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Step instructions */}
            <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)]">
              <Info className="w-4 h-4 text-[var(--mb-accent-control)] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs text-[var(--mb-text-secondary)] leading-relaxed">
                {vid.source !== 'local' ? (
                  <>
                    <strong className="text-[var(--mb-text-primary)]">Step 1:</strong> Click{' '}
                    <strong className="text-[var(--mb-text-primary)]">Download Movie</strong> to save a copy
                    locally. <strong className="text-[var(--mb-text-primary)]">Step 2:</strong> Click{' '}
                    <strong className="text-[var(--mb-text-primary)]">Select Local Movie</strong> so Movbee can
                    verify frame-accurate sync.
                  </>
                ) : (
                  <>
                    This movie is loaded from the host&apos;s computer. Click{' '}
                    <strong className="text-[var(--mb-text-primary)]">Select Local Movie</strong> to choose your
                    matching local copy for verification.
                  </>
                )}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              {vid.source !== 'local' && (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={handleDownloadVideo}
                >
                  <Download className="w-5 h-5" aria-hidden="true" />
                  Download Movie
                </Button>
              )}

              <Button
                type="button"
                variant="secondary"
                size="lg"
                fullWidth
                loading={isVerifying}
                disabled={isVerifying}
                onClick={() => videoFileInputRef.current?.click()}
              >
                {!isVerifying && (
                  <FolderOpen className="w-5 h-5 text-amber-400" aria-hidden="true" />
                )}
                {isVerifying ? 'Verifying File...' : 'Select Local Movie'}
              </Button>

              <input
                type="file"
                ref={videoFileInputRef}
                onChange={handleLocalFileSelect}
                accept="video/mp4,video/x-matroska,.mkv,video/avi,.avi,video/quicktime,video/webm,.mp4,.mkv,.avi,.mov,.webm"
                className="hidden"
              />
            </div>

            {/* Selected file badge */}
            <AnimatePresence>
              {selectedFileName && (
                <motion.div
                  key="filebadge"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)]"
                >
                  <FolderOpen className="w-4 h-4 shrink-0 text-amber-500" aria-hidden="true" />
                  <span className="text-xs font-mono truncate text-[var(--mb-text-secondary)]">
                    {selectedFileName}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Verification Result Banner */}
            <AnimatePresence>
              {verificationStatus !== 'unselected' && verificationDetails && (
                <motion.div
                  key="result"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className={`rounded-xl overflow-hidden border ${
                    verificationStatus === 'correct'
                      ? 'border-emerald-500/35 bg-emerald-500/5'
                      : 'border-rose-500/35 bg-rose-500/5'
                  }`}
                >
                  <div
                    className={`flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b ${
                      verificationStatus === 'correct'
                        ? 'border-emerald-500/20'
                        : 'border-rose-500/20'
                    }`}
                  >
                    {verificationStatus === 'correct' ? (
                      <ShieldCheck className="w-6 h-6 text-emerald-500 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldX className="w-6 h-6 text-rose-500 shrink-0" aria-hidden="true" />
                    )}
                    <div>
                      <p
                        className={`text-sm font-semibold ${
                          verificationStatus === 'correct' ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {verificationStatus === 'correct'
                          ? 'Correct Movie Selected'
                          : 'Wrong Movie Selected'}
                      </p>
                      <p className="text-xs text-[var(--mb-text-muted)] mt-0.5">
                        {verificationStatus === 'correct'
                          ? 'Verification passed — ready for synchronized playback'
                          : 'Please choose the file that matches the host selection.'}
                      </p>
                    </div>
                  </div>

                  {verificationStatus === 'wrong' && (
                    <div className="px-4 sm:px-5 py-3 space-y-1.5 bg-rose-500/10 border-b border-rose-500/20">
                      <p className="text-xs font-semibold text-rose-500">Failed verification checks:</p>
                      <ul className="text-xs space-y-1 list-disc pl-4 text-[var(--mb-text-secondary)] tabular-nums">
                        {!verificationDetails.nameMatch && (
                          <li>
                            <span className="text-rose-500 font-semibold">File name mismatch:</span>{' '}
                            Does not match &ldquo;{room?.currentVideo?.title}&rdquo;
                          </li>
                        )}
                        {!verificationDetails.sizeMatch && (
                          <li>
                            <span className="text-rose-500 font-semibold">File size mismatch:</span>{' '}
                            Expected within 1% of {formatBytes(room?.currentVideo?.size || 0)}
                          </li>
                        )}
                        {!verificationDetails.durationMatch && (
                          <li>
                            <span className="text-rose-500 font-semibold">Duration mismatch:</span>{' '}
                            Expected within 2s of {formatDuration(room?.currentVideo?.duration || 0)}
                          </li>
                        )}
                      </ul>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-[var(--mb-border-subtle)]">
                    {[
                      {
                        label: 'File Name',
                        value: verificationDetails.fileName,
                        match: verificationDetails.nameMatch,
                      },
                      {
                        label: 'File Size',
                        value: `${formatBytes(verificationDetails.fileSize)} (${verificationDetails.fileSize} bytes)`,
                        match: verificationDetails.sizeMatch,
                      },
                      {
                        label: 'Duration',
                        value: `${formatDuration(verificationDetails.fileDuration)} (${Math.round(verificationDetails.fileDuration)}s)`,
                        match: verificationDetails.durationMatch,
                      },
                      {
                        label: 'MIME Type',
                        value: verificationDetails.fileMimeType || 'video/unknown',
                        match: true,
                      },
                      ...(verificationDetails.fileChecksum
                        ? [
                            {
                              label: 'SHA-256',
                              value: `${verificationDetails.fileChecksum.slice(0, 8)}...${verificationDetails.fileChecksum.slice(-8)}`,
                              match: verificationDetails.checksumMatch,
                            },
                          ]
                        : []),
                    ].map(({ label, value, match }) => (
                      <div key={label} className="px-4 py-3 bg-[var(--mb-bg-surface)]">
                        <p className="text-xs font-medium text-[var(--mb-text-muted)] mb-0.5">{label}</p>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-mono truncate tabular-nums ${
                              match === true
                                ? 'text-emerald-500'
                                : match === false
                                  ? 'text-rose-500'
                                  : 'text-[var(--mb-text-secondary)]'
                            }`}
                          >
                            {value}
                          </span>
                          {match === true && (
                            <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                          )}
                          {match === false && (
                            <ShieldX className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-hidden="true" />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* ── Readiness Panel ── */}
        <AnimatePresence>
          {vid && (isWaitingForViewers || viewerReadyStatus) && (
            <motion.div
              key="readiness"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className={`p-5 rounded-xl border ${
                viewerReadyStatus?.allReady
                  ? 'bg-emerald-500/5 border-emerald-500/35'
                  : 'bg-[var(--mb-bg-surface)] border-[var(--mb-border-subtle)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5">
                  {viewerReadyStatus?.allReady ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                  ) : (
                    <Clock className="w-4 h-4 text-[var(--mb-accent-control)] shrink-0" aria-hidden="true" />
                  )}
                  <span
                    className={`text-sm font-semibold ${
                      viewerReadyStatus?.allReady ? 'text-emerald-500' : 'text-[var(--mb-text-primary)]'
                    }`}
                  >
                    {viewerReadyStatus?.allReady
                      ? 'All participants ready — Host can start playback'
                      : 'Waiting for participants to verify their local copy...'}
                  </span>
                </div>
                <StatusBadge tone={viewerReadyStatus?.allReady ? 'success' : 'info'}>
                  <span className="tabular-nums font-mono">
                    {viewerReadyStatus
                      ? `${viewerReadyStatus.readyViewers} / ${viewerReadyStatus.totalViewers} Ready`
                      : '0 / 0 Ready'}
                  </span>
                </StatusBadge>
              </div>

              {viewerReadyStatus && viewerReadyStatus.viewers.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {viewerReadyStatus.viewers.map((v) => (
                    <div
                      key={v.username}
                      className={`inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg border ${
                        v.isReady
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                          : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          v.isReady ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="font-semibold">{v.username}</span>
                      <span className="text-[var(--mb-text-muted)]">
                        {v.isReady
                          ? v.username === room?.creator?.username
                            ? 'Host Ready'
                            : 'Ready'
                          : 'Selecting...'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  if (joinPhase !== 'joined') {
    return (
      <div className="min-h-screen bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="mb-6">
          <BrandLogo size="sm" showTagline={false} />
        </div>
        <div className="w-full max-w-md p-6 sm:p-8 rounded-xl bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] space-y-6">
          {joinPhase === 'loading' && (
            <div className="text-center space-y-4 py-4">
              <RefreshCw className="w-8 h-8 text-[var(--mb-accent-control)] animate-spin mx-auto" aria-hidden="true" />
              <h1 className="text-lg font-semibold text-[var(--mb-text-primary)] tabular-nums">
                Joining Watchroom {roomCode}
              </h1>
              <p className="text-sm text-[var(--mb-text-muted)]">Verifying room status and membership...</p>
            </div>
          )}

          {joinPhase === 'password_required' && (
            <form onSubmit={handlePasswordJoinSubmit} className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-500">
                  <Lock className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-lg font-semibold text-[var(--mb-text-primary)]">Password Required</h1>
                  <p className="text-xs text-[var(--mb-text-muted)] font-mono tabular-nums">
                    Room Code: {roomCode}
                  </p>
                </div>
              </div>
              <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">
                This room is password-protected. Enter the room password provided by the host to join.
              </p>
              {roomPasswordError && (
                <AlertBanner tone="error" message={roomPasswordError} />
              )}
              <InputField
                label="Room password"
                type="password"
                value={roomPasswordInput}
                onChange={(e) => setRoomPasswordInput(e.target.value)}
                placeholder="Enter room password"
                autoComplete="off"
                disabled={isSubmittingPassword}
                autoFocus
              />
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => navigate(exitDestination)}
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  {isDesktop ? 'Online Movies' : 'Dashboard'}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  loading={isSubmittingPassword}
                  disabled={isSubmittingPassword}
                >
                  {isSubmittingPassword ? 'Joining...' : 'Unlock & Join Room'}
                </Button>
              </div>
            </form>
          )}

          {(joinPhase === 'not_found' || joinPhase === 'ended' || joinPhase === 'error') && (
            <EmptyState
              icon={<AlertCircle className="w-6 h-6 text-rose-400" aria-hidden="true" />}
              title={
                joinPhase === 'not_found'
                  ? 'Room Not Found'
                  : joinPhase === 'ended'
                    ? 'Room Session Ended'
                    : 'Unable to Join Room'
              }
              description={joinErrorMessage || 'Please check the room link and try again.'}
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {joinPhase === 'error' && (
                    <Button type="button" variant="primary" onClick={() => loadRoomInfo()}>
                      Try Again
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => navigate(exitDestination)}
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    {isDesktop ? 'Back to Online Movies' : 'Back to Dashboard'}
                  </Button>
                </div>
              }
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={roomRootRef}
      className={
        hideRoomChromeForFullscreen
          ? 'mb-app-shell h-screen w-screen overflow-hidden bg-black flex flex-col'
          : 'mb-app-shell min-h-screen lg:h-screen lg:overflow-hidden bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col'
      }
    >
      {/* Header */}
        {!hideRoomChromeForFullscreen && (
        <header className="min-h-14 px-4 sm:px-5 py-2.5 bg-[var(--mb-bg-nav)] border-b border-[var(--mb-border-subtle)] flex flex-wrap justify-between items-center gap-3 z-40">
          <div className="flex items-center gap-3 min-w-0">
            {isDesktop ? (
              <div className="rounded-lg p-1" aria-label="Movbee Desktop Room">
                <BrandLogo size="sm" showText={false} showTagline={false} />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                title="Back to Movbee Home"
                aria-label="Back to Movbee Home"
                className="rounded-lg hover:bg-[var(--mb-bg-elevated)] p-1 transition-colors"
              >
                <BrandLogo size="sm" showText={false} showTagline={false} />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-[var(--mb-text-primary)] leading-tight truncate">
                {room ? room.name : 'Movbee Watchroom'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <StatusBadge tone={isRoomAdmin ? 'brand' : 'neutral'}>
                  {isCreator ? 'Creator · Room Admin' : isRoomAdmin ? 'Room Admin' : 'Room Viewer'}
                </StatusBadge>
                <span className="text-xs font-medium bg-[var(--mb-bg-surface)] px-2 py-0.5 border border-[var(--mb-border-subtle)] rounded-md font-mono text-[var(--mb-text-secondary)] tabular-nums">
                  {roomCode}
                </span>
                <IconButton
                  icon={
                    copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )
                  }
                  label="Copy room code"
                  tooltip="Copy Room Code"
                  variant="ghost"
                  size="sm"
                  onClick={copyRoomCode}
                />
                <button
                  type="button"
                  onClick={handleShareRoomLink}
                  className="h-7 px-2.5 bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)] rounded-md transition-colors text-xs font-medium inline-flex items-center gap-1.5"
                  title="Share Room Link"
                >
                  {shareFeedback?.ok ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-[var(--mb-accent-control)]" aria-hidden="true" />
                  )}
                  <span>Share Room</span>
                </button>
                {shareFeedback && (
                  <span
                    role="status"
                    className={`text-xs font-medium ${
                      shareFeedback.ok ? 'text-emerald-500' : 'text-amber-500'
                    }`}
                  >
                    {shareFeedback.message}
                  </span>
                )}
                {generatedRoomPassword && (
                  <span className="inline-flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-500">
                    Password: <code className="font-mono font-bold">{generatedRoomPassword}</code>
                    <button
                      type="button"
                      className="font-semibold underline underline-offset-2"
                      onClick={() => {
                        void navigator.clipboard.writeText(generatedRoomPassword);
                        showToast({ body: 'Room password copied', uniqueID: 'room-password-copy' });
                      }}
                    >
                      Copy
                    </button>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isDesktop && username && (
              <span
                data-testid="desktop-room-user-badge"
                className="inline-flex items-center px-2.5 py-1 rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] text-xs font-medium text-[var(--mb-text-secondary)]"
              >
                @{username}
              </span>
            )}
            <ThemeToggleButton />
            {!isDesktop && isRoomAdmin && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSettingsNameInput(room?.name || '');
                    setSettingsChatLockedInput(Boolean(room?.chatLocked));
                    setSettingsStatus(null);
                    setShowSettingsModal(true);
                  }}
                  title="Room Settings"
                >
                  <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Settings</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setManagePasswordInput('');
                    setManagePasswordStatus(null);
                    setShowPasswordModal(true);
                  }}
                  title="Manage Room Password"
                  className={
                    room?.isPasswordProtected
                      ? '!bg-amber-500/10 !border-amber-500/35 !text-amber-500 hover:!bg-amber-500/20'
                      : ''
                  }
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{room?.isPasswordProtected ? 'Password On' : 'Set Password'}</span>
                </Button>
              </>
            )}
            {!isDesktop && hasRoomFullAccess && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setShowVideoModal(true)}
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                Select Video
              </Button>
            )}
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleExitRoom}
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>{isAdmin ? 'End Session' : 'Exit Room'}</span>
            </Button>
          </div>
        </header>
        )}

      {roomJoined && !hideRoomChromeForFullscreen && (
        <RoomStatusBar
          statusCounts={roomStatusCounts}
          onOpenParticipantsList={() => setActiveTab('members')}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* Left: Watch Video / YouTube / Chrome Sync / Online Movies */}
        <div
          className={
            hideRoomChromeForFullscreen
              ? 'flex-1 min-h-0 p-0 m-0 flex flex-col overflow-hidden'
              : 'flex-1 min-h-0 min-w-0 p-4 sm:p-6 flex flex-col gap-5 overflow-y-auto'
          }
        >
          <>
              {!isDesktop && (
              <div className="flex flex-wrap items-center justify-between gap-3 max-w-full overflow-x-auto pb-0.5">
                <SegmentedControl
                  label="Room workspace mode"
                  size="md"
                  value={workspaceMode}
                  onChange={(next) => {
                    if (
                      next === 'video' ||
                      next === 'youtube' ||
                      next === 'chrome' ||
                      next === 'movies'
                    ) {
                      setWorkspaceMode(next);
                    }
                  }}
                >
                  <SegmentedControlItem
                    value="video"
                    label="Watch Video"
                    icon={<Tv className="w-4 h-4" aria-hidden="true" />}
                  />
                  <SegmentedControlItem
                    value="youtube"
                    label="YouTube"
                    icon={<YouTubeIcon className="w-4 h-4" />}
                  />
                  <SegmentedControlItem
                    value="chrome"
                    label="Chrome Sync"
                    icon={<Globe className="w-4 h-4" aria-hidden="true" />}
                  />
                  <SegmentedControlItem
                    value="movies"
                    label="Online Movies"
                    icon={<Clapperboard className="w-4 h-4" aria-hidden="true" />}
                  />
                </SegmentedControl>
              </div>
              )}

              <div className={workspaceMode !== 'video' ? 'flex-1 flex flex-col min-h-0 min-w-0' : undefined}>
                {workspaceMode === 'video' ? (
                  renderVideoArea()
                ) : roomJoined && !roomEnded ? (
                  <RoomWorkspaceErrorBoundary
                    key={`${workspaceMode}-${workspaceResetNonce}`}
                    workspaceLabel={
                      workspaceMode === 'movies'
                        ? 'Online Movies'
                        : workspaceMode === 'youtube'
                          ? 'YouTube Sync'
                          : 'Chrome Sync'
                    }
                    onRetry={() => setWorkspaceResetNonce((n) => n + 1)}
                    onSwitchToVideo={() => setWorkspaceMode('video')}
                  >
                    <Suspense
                      fallback={
                        <div className="flex-1 flex items-center justify-center p-6 text-sm text-[var(--mb-text-muted)]">
                          Loading room workspace...
                        </div>
                      }
                    >
                      {workspaceMode === 'youtube' ? (
                        <YouTubeSyncPanel
                          roomCode={roomCode}
                          youtubeSync={room?.youtubeSync ?? null}
                          lastSignalAction={lastYouTubeSignalAction}
                          clockOffsetMs={clockOffsetMs}
                          isRoomAdmin={isRoomAdmin}
                          onRoomUpdated={(updatedRoom) => setRoom(updatedRoom)}
                          onSendYouTubeSync={(params) => socketClientRef.current?.sendYouTubeSync(params)}
                          onRequestRoomSync={() => socketClientRef.current?.sendSyncRequest()}
                        />
                      ) : workspaceMode === 'chrome' ? (
                        <ChromeSyncPanel roomCode={roomCode} isRoomAdmin={isRoomAdmin} />
                      ) : (
                        <OnlineMoviesPanel
                          key={`online-movies-panel-${workspaceResetNonce}`}
                          roomCode={roomCode}
                          onlineMovieSync={room?.onlineMovieSync ?? null}
                          onlineMovieWaitStatus={onlineMovieWaitStatus}
                          lastSignalAction={lastOnlineMovieSignalAction}
                          netmirrorSync={room?.netmirrorSync ?? null}
                          netmirrorWaitStatus={netmirrorWaitStatus}
                          lastNetMirrorSignalAction={lastNetMirrorSignalAction}
                          clockOffsetMs={clockOffsetMs}
                          currentUsername={username}
                          isRoomAdmin={isRoomAdmin}
                          roomMembers={roomMembers}
                          onRoomUpdated={(updatedRoom) => setRoom(updatedRoom)}
                          onSendOnlineMovieSync={(params) =>
                            socketClientRef.current?.sendOnlineMovieSync(params)
                          }
                          onSendOnlineMovieReadiness={(params) =>
                            socketClientRef.current?.sendOnlineMovieReadiness(params)
                          }
                          onSendNetMirrorSync={(params) =>
                            socketClientRef.current?.sendNetMirrorSync(params) ?? false
                          }
                          onSendNetMirrorReadiness={(params) =>
                            socketClientRef.current?.sendNetMirrorReadiness(params)
                          }
                          onRequestRoomSync={() => socketClientRef.current?.sendSyncRequest()}
                        />
                      )}
                    </Suspense>
                  </RoomWorkspaceErrorBoundary>
                ) : (
                  <EmptyState
                    icon={<AlertCircle className="w-6 h-6 text-rose-400" aria-hidden="true" />}
                    title={roomEnded ? 'Room Session Ended' : 'Connecting Room Workspace'}
                    description={
                      roomEnded
                        ? 'This watch room has ended. Return to the dashboard or reload to recheck the room status.'
                        : 'Finalizing room connection before loading the workspace.'
                    }
                    action={
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <Button type="button" variant="primary" onClick={() => loadRoomInfo()}>
                          Reload Room
                        </Button>
                        <Button type="button" variant="secondary" onClick={() => navigate(exitDestination)}>
                          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                          {isDesktop ? 'Back to Online Movies' : 'Back to Dashboard'}
                        </Button>
                      </div>
                    }
                  />
                )}
              </div>
            </>
        </div>

        {/* Right: Tabbed Sidebar backed by Astryx TabList */}
          {!hideRoomChromeForFullscreen && (
          <aside className="w-full lg:w-[360px] xl:w-[388px] shrink-0 bg-[var(--mb-bg-sidebar)] border-t lg:border-t-0 lg:border-l border-[var(--mb-border-subtle)] flex flex-col h-[500px] lg:h-full">
            <div className="px-2 pt-1.5 bg-[var(--mb-bg-nav)] border-b border-[var(--mb-border-subtle)]">
              <TabList
                aria-label="Room sidebar panels"
                role="tablist"
                layout="fill"
                value={activeTab}
                onChange={(next) => {
                    if (next === 'chat' || next === 'members' || next === 'analytics' || next === 'map') {
                    setActiveTab(next);
                  }
                }}
              >
                <Tab
                  value="chat"
                  label="Chat"
                  icon={<MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />}
                />
                <Tab
                  value="members"
                  label={`Members (${roomStatusCounts.presentInRoom || roomMembers.length || participants.length})`}
                  icon={<Users className="w-3.5 h-3.5" aria-hidden="true" />}
                />
                <Tab
                  value="analytics"
                  label="Stats"
                  icon={<BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />}
                />
                <Tab
                  value="map"
                  label="Map"
                  icon={<MapPin className="w-3.5 h-3.5" aria-hidden="true" />}
                />
              </TabList>
            </div>

            {permissionNotice && (
              <div className="p-2.5 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)]">
                <AlertBanner
                  tone={permissionNotice.tone}
                  message={permissionNotice.message}
                  onDismiss={() => setPermissionNotice(null)}
                />
              </div>
            )}

            <div className="flex-1 flex flex-col overflow-hidden relative">
              <AnimatePresence mode="wait">
                {activeTab === 'map' && (
                  <motion.div
                    key="map"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex-1 min-h-[420px] overflow-hidden"
                  >
                    <Suspense fallback={<div className="p-6 text-sm text-[var(--mb-text-muted)]">Loading live room map...</div>}>
                      <LiveRoomMap
                        roomCode={roomCode}
                        locations={Object.values(viewerLocations)}
                        members={roomMembers}
                        currentUsername={username}
                        selectedUsername={selectedParticipantUsername}
                        focusUsername={mapFocusUsername}
                        focusNonce={mapFocusNonce}
                        locationSharingEnabled={locationSharingEnabled}
                        isRequestingLocation={locationPermissionState === 'requesting'}
                        onSelectParticipant={setSelectedParticipantUsername}
                        onToggleLocationSharing={handleToggleLocationSharing}
                        onOpenMembersSidebar={() => setActiveTab('members')}
                      />
                    </Suspense>
                  </motion.div>
                )}
                {activeTab === 'chat' && (
                  <motion.div
                    key="chat"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex-1 flex flex-col overflow-hidden"
                  >
                    {(isRoomAdmin || room?.chatLocked || room?.myChatMuted) && (
                      <div className="px-4 py-2 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-nav)] flex items-center justify-between gap-2 text-xs">
                        <span className="text-[var(--mb-text-muted)]">
                          {room?.chatLocked
                            ? 'Chat locked for viewers'
                            : room?.myChatMuted
                            ? 'You are muted in chat'
                            : 'Chat moderation active'}
                        </span>
                        {isRoomAdmin && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleToggleChatLock()}
                            className="!min-h-[28px] !px-2.5 !py-1 !text-[11px]"
                          >
                            {room?.chatLocked ? (
                              <>
                                <Unlock className="w-3 h-3" aria-hidden="true" />
                                Unlock Chat
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                Lock Chat
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    )}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4">
                      {chatMessages.map((msg, idx) => {
                        const isSystem = msg.type === 'JOIN' || msg.type === 'LEAVE';
                        const isSelf = msg.sender === username;
                        if (isSystem) {
                          return (
                            <div key={msg.id || idx} className="text-center">
                              <span className="text-xs font-medium bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] px-3 py-1 rounded-full text-[var(--mb-text-muted)] font-mono">
                                {msg.content}
                              </span>
                            </div>
                          );
                        }
                        return (
                          <div
                            key={msg.id || idx}
                            className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                          >
                            <div className="flex items-center gap-2 mb-1 px-1">
                              <span className="text-xs text-[var(--mb-text-muted)] font-semibold">
                                {msg.sender}
                              </span>
                              {isRoomAdmin && msg.id && (
                                <button
                                  type="button"
                                  aria-label={`Delete message from ${msg.sender}`}
                                  title="Delete message"
                                  onClick={() => void handleDeleteChatMessage(msg.id)}
                                  className="text-[var(--mb-text-muted)] hover:text-rose-500 transition-colors p-0.5 rounded"
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            <div
                              className={`px-3.5 py-2.5 rounded-xl max-w-[88%] text-sm leading-relaxed ${
                                isSelf
                                  ? 'bg-[var(--mb-accent-control)] text-white'
                                  : 'bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)]'
                              }`}
                            >
                              {msg.type === 'IMAGE' ? (
                                <img
                                  src={msg.content}
                                  alt={`Image shared by ${msg.sender}`}
                                  className="rounded-lg max-h-48 object-cover border border-black/20"
                                />
                              ) : (
                                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                              )}
                            </div>
                            <span className="text-xs text-[var(--mb-text-placeholder)] mt-1 px-1 font-mono tabular-nums">
                              {new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        );
                      })}
                      <div ref={chatBottomRef} />
                    </div>

                    {Object.entries(typingUsers).some(([, typing]) => typing) && (
                      <div className="px-4 py-1.5 text-xs text-[var(--mb-text-muted)] italic bg-[var(--mb-bg-nav)] flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--mb-focus-ring)]" aria-hidden="true" />
                        {Object.entries(typingUsers)
                          .filter(([, t]) => t)
                          .map(([u]) => u)
                          .join(', ')}{' '}
                        is typing...
                      </div>
                    )}

                    <form
                      onSubmit={handleSendChat}
                      className="p-3 bg-[var(--mb-bg-nav)] border-t border-[var(--mb-border-subtle)] flex flex-col gap-2 relative"
                    >
                      {isEmojiOpen && (
                        <div className="absolute bottom-16 left-3 bg-[var(--mb-bg-surface)] border border-[var(--mb-border-default)] p-2.5 rounded-xl shadow-xl z-50 flex flex-wrap gap-1.5 max-w-[260px]">
                          {emojis.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => handleEmojiClick(emoji)}
                              className="w-8 h-8 inline-flex items-center justify-center rounded-lg hover:bg-[var(--mb-bg-elevated)] text-lg transition-colors"
                              aria-label={`Insert emoji ${emoji}`}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5">
                        <IconButton
                          icon={<Image className="w-4 h-4" aria-hidden="true" />}
                          label="Upload image to chat"
                          tooltip="Upload Image"
                          variant="ghost"
                          size="sm"
                          isDisabled={isChatBlockedForSelf}
                          onClick={() => fileInputRef.current?.click()}
                        />
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleImageUpload}
                          accept="image/*"
                          className="hidden"
                        />
                        <IconButton
                          icon={<Smile className="w-4 h-4" aria-hidden="true" />}
                          label="Toggle emoji picker"
                          tooltip="Add Emoji"
                          variant="ghost"
                          size="sm"
                          isDisabled={isChatBlockedForSelf}
                          aria-expanded={isEmojiOpen}
                          onClick={() => setIsEmojiOpen(!isEmojiOpen)}
                        />
                        <input
                          type="text"
                          value={chatInput}
                          onChange={handleChatInputChange}
                          aria-label="Chat message"
                          disabled={isChatBlockedForSelf}
                          placeholder={
                            room?.myChatMuted && !isRoomAdmin
                              ? 'You are muted in chat'
                              : room?.chatLocked && !isRoomAdmin
                              ? 'Chat is locked by Room Admin'
                              : 'Type a message...'
                          }
                          className="flex-1 min-h-[38px] px-3.5 py-2 bg-[var(--mb-bg-input)] border border-[var(--mb-border-default)] focus:border-[var(--mb-focus-ring)] rounded-xl text-sm text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] transition-colors disabled:opacity-60"
                        />
                        <IconButton
                          type="submit"
                          icon={<Send className="w-4 h-4" aria-hidden="true" />}
                          label="Send message"
                          variant="primary"
                          size="sm"
                          isDisabled={isChatBlockedForSelf || !chatInput.trim()}
                        />
                      </div>
                    </form>
                  </motion.div>
                )}

                {activeTab === 'members' && (
                  <motion.div
                    key="members"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex-1 overflow-y-auto p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                          <Users className="w-4 h-4 text-[var(--mb-accent-secondary)]" aria-hidden="true" />
                          Room Members
                        </h3>
                        <p className="text-xs text-[var(--mb-text-muted)]">
                          {isRoomAdmin
                            ? 'Manage Room Admin roles, chat moderation, and participants for this room.'
                            : 'View everyone in this room and their room role.'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          api
                            .getRoomMembers(roomCode)
                            .then((res) => applyRoomSnapshot(res))
                            .catch(() => {})
                        }
                        aria-label="Refresh room members"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </div>

                    <div className="space-y-2.5">
                      {(roomMembers.length > 0
                        ? roomMembers
                        : participants.map((p) => ({
                            username: p,
                            fullName: p,
                            roomRole: p === room?.creator?.username ? ('ROOM_ADMIN' as const) : ('ROOM_VIEWER' as const),
                            isRoomAdmin: p === room?.creator?.username,
                            roomRoleLabel: p === room?.creator?.username ? 'Room Admin' : 'Room Viewer',
                            isCreator: p === room?.creator?.username,
                            online: true,
                            locationSharingEnabled: false,
                            approximateLocation: null,
                            permissionLevel: p === room?.creator?.username ? ('OWNER' as const) : ('STANDARD' as const),
                            permissionLabel:
                              p === room?.creator?.username
                                ? 'Room Owner'
                                : 'Room Viewer',
                            hasFullAccess: p === room?.creator?.username,
                            canManageParticipants: p === room?.creator?.username,
                          }))
                      ).map((member) => {
                        const isSelected = selectedParticipantUsername === member.username;
                        const roleBadge = formatRoomRoleBadge(member);
                        const hasSharedLoc = Boolean(member.locationSharingEnabled && member.approximateLocation);
                        return (
                          <div
                            key={member.username}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedParticipantUsername(member.username)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedParticipantUsername(member.username);
                              }
                            }}
                            aria-pressed={isSelected}
                            className={`rounded-2xl border p-3.5 space-y-2.5 cursor-pointer transition-colors ${
                              isSelected
                                ? 'border-[var(--mb-accent-primary)] bg-[var(--mb-brand-soft)]'
                                : 'border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-strong)]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <UserAvatar
                                  username={getParticipantDisplayName(member)}
                                  isHost={Boolean(member.isCreator || member.isRoomAdmin || member.hasFullAccess)}
                                  size="md"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
                                      {getParticipantDisplayName(member)}
                                    </span>
                                    <StatusBadge
                                      tone={
                                        roleBadge === 'Owner'
                                          ? 'brand'
                                          : roleBadge === 'Room Admin'
                                            ? 'info'
                                            : 'neutral'
                                      }
                                    >
                                      {roleBadge}
                                    </StatusBadge>
                                  </div>
                                  <div className="flex items-center gap-2.5 mt-1 text-[11px] text-[var(--mb-text-muted)]">
                                    <span className="inline-flex items-center gap-1">
                                      <span
                                        className={`h-1.5 w-1.5 rounded-full ${
                                          member.online ? 'bg-emerald-400' : 'bg-slate-500'
                                        }`}
                                        aria-hidden="true"
                                      />
                                      {member.online ? 'Online' : 'Offline'}
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                      {member.locationSharingEnabled ? (
                                        <MapPin className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                                      ) : (
                                        <MapPinOff className="w-3 h-3 text-[var(--mb-text-muted)]" aria-hidden="true" />
                                      )}
                                      {member.locationSharingEnabled ? 'Location ON' : 'Location OFF'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-[var(--mb-text-muted)] shrink-0 mt-1" aria-hidden="true" />
                            </div>

                            <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[var(--mb-border-subtle)]">
                              <StatusBadge
                                tone={
                                  member.isCreator
                                    ? 'brand'
                                    : member.hasFullAccess
                                    ? 'info'
                                    : 'neutral'
                                }
                              >
                                {member.permissionLabel}
                              </StatusBadge>

                              {hasSharedLoc && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleLocateParticipantOnMap(member.username);
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--mb-accent-primary)] hover:opacity-85 px-2 py-1 rounded-md bg-[var(--mb-brand-soft)] border border-[var(--mb-accent-primary)]/25"
                                >
                                  <MapPin className="w-3 h-3" aria-hidden="true" />
                                  Show on Map
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {activeTab === 'analytics' && (
                  <motion.div
                    key="analytics"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex-1 overflow-y-auto p-5 space-y-5"
                  >
                    <h3 className="text-sm font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                      <BarChart2 className="w-5 h-5 text-amber-500" aria-hidden="true" />
                      Real-time Metrics
                    </h3>
                    <div className="grid grid-cols-2 gap-3 tabular-nums">
                      {[
                        { label: 'Active Viewers', value: analytics.activeViewers, color: 'text-[var(--mb-text-primary)]' },
                        { label: 'Peak Viewers', value: analytics.peakUsers, color: 'text-[var(--mb-text-primary)]' },
                        {
                          label: 'Avg Latency',
                          value: `${analytics.averageLatency.toFixed(1)} ms`,
                          color: 'text-[var(--mb-accent-control)]',
                        },
                        {
                          label: 'Playback Status',
                          value: analytics.playbackStatus,
                          color: 'text-emerald-500',
                        },
                      ].map(({ label, value, color }) => (
                        <div
                          key={label}
                          className="p-4 bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-xl"
                        >
                          <span className="text-xs font-medium text-[var(--mb-text-muted)] block">{label}</span>
                          <span className={`text-lg font-bold mt-1 block truncate ${color}`}>
                            {value}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="p-4 bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-xl space-y-3">
                      <h4 className="text-xs font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                        <Users className="w-4 h-4 text-[var(--mb-accent-control)]" aria-hidden="true" />
                        Audience Roster ({participants.length})
                      </h4>
                      <div className="space-y-2 max-h-52 overflow-y-auto">
                        {participants.map((member) => {
                          const isRoomHost = member === room?.creator?.username;
                          return (
                            <div
                              key={member}
                              className="flex justify-between items-center p-2 hover:bg-[var(--mb-bg-elevated)] rounded-lg transition-colors gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <UserAvatar username={member} isHost={isRoomHost} size="sm" />
                                <span className="text-xs text-[var(--mb-text-primary)] font-semibold truncate">
                                  {member}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {isRoomHost ? (
                                  <StatusBadge tone="brand">Creator / Host</StatusBadge>
                                ) : (
                                  canManageRoomPermissions && (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => setSelectedParticipantUsername(member)}
                                      className="!min-h-[30px] !px-2.5 !py-1 !text-xs"
                                    >
                                      Manage
                                    </Button>
                                  )
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </aside>
          )}
      </div>

      {/* Native Accessible Select Video Modal */}
      <Dialog
        open={showVideoModal}
        onClose={() => {
          if (!isProcessingHostFile) setShowVideoModal(false);
        }}
        title={
          videoModalView === 'options'
            ? 'Choose Video Source'
            : videoModalView === 'google-drive'
              ? 'Google Drive Video Browser'
              : 'Dashboard Library'
        }
        subtitle={
          videoModalView === 'options'
            ? 'Select where you want to stream or sync your movie from.'
            : videoModalView === 'google-drive'
              ? 'Browse your connected Google Drive or open a publicly shared Drive folder.'
              : 'Pick a movie uploaded to Movbee or imported from Google Drive.'
        }
        maxWidthClass={videoModalView === 'google-drive' ? 'max-w-3xl' : 'max-w-2xl'}
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <span className="text-xs text-[#94a3b8] font-mono">
              {isProcessingHostFile ? 'Processing local movie file...' : 'Movbee Media Hub'}
            </span>
            <div className="flex items-center gap-2">
              {(videoModalView === 'library' || videoModalView === 'google-drive') && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setVideoModalView('options')}
                  disabled={isProcessingHostFile}
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Back to Sources
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowVideoModal(false)}
                disabled={isProcessingHostFile}
              >
                Close
              </Button>
            </div>
          </div>
        }
      >
        {videoModalView === 'options' ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 py-2">
            <button
              type="button"
              onClick={() => setVideoModalView('google-drive')}
              className="text-left group rounded-xl p-5 flex flex-col justify-between bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] transition-colors"
            >
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-violet-500/10 border border-violet-500/25 text-violet-500">
                  <HardDrive className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[var(--mb-text-primary)] transition-colors">
                    Google Drive
                  </h4>
                  <p className="text-xs text-[var(--mb-text-muted)] mt-1.5 leading-relaxed">
                    Browse private Drive folders via Google sign-in or paste a public folder URL to stream.
                  </p>
                </div>
              </div>
              <span className="mt-6 w-full min-h-[38px] px-4 rounded-lg text-xs font-semibold text-white bg-violet-600 group-hover:bg-violet-700 inline-flex items-center justify-center transition-colors">
                Open Google Drive
              </span>
            </button>

            <button
              type="button"
              onClick={() => setVideoModalView('library')}
              className="text-left group rounded-xl p-5 flex flex-col justify-between bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] transition-colors"
            >
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-[var(--mb-accent-soft)] border border-[var(--mb-accent-control)]/25 text-[var(--mb-accent-control)]">
                  <Clapperboard className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[var(--mb-text-primary)] transition-colors">
                    Media Library
                  </h4>
                  <p className="text-xs text-[var(--mb-text-muted)] mt-1.5 leading-relaxed">
                    Select a movie already uploaded to Movbee or imported from Google Drive.
                  </p>
                </div>
              </div>
              <span className="mt-6 w-full min-h-[38px] px-4 rounded-lg text-xs font-semibold text-white bg-[var(--mb-accent-control)] group-hover:opacity-95 inline-flex items-center justify-center transition-opacity">
                Open Media Library
              </span>
            </button>

            <button
              type="button"
              onClick={() => hostLocalFileInputRef.current?.click()}
              className="text-left group rounded-xl p-5 flex flex-col justify-between bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] transition-colors"
            >
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-[var(--mb-brand-soft)] border border-[var(--mb-accent-primary)]/25 text-[var(--mb-accent-primary)]">
                  <Monitor className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[var(--mb-text-primary)] transition-colors">
                    Browse Local Folder
                  </h4>
                  <p className="text-xs text-[var(--mb-text-muted)] mt-1.5 leading-relaxed">
                    Select a movie stored on this computer to verify and sync directly with viewers.
                  </p>
                </div>
              </div>
              <span className="mt-6 w-full min-h-[38px] px-4 rounded-lg text-xs font-semibold text-white bg-[var(--mb-accent-primary)] group-hover:opacity-95 inline-flex items-center justify-center transition-opacity">
                Browse Local Folder
              </span>
            </button>

            <input
              type="file"
              ref={hostLocalFileInputRef}
              onChange={handleHostLocalFileSelect}
              accept="video/mp4,video/x-matroska,.mkv,video/avi,.avi,video/quicktime,video/webm,.mp4,.mkv,.avi,.mov,.webm"
              className="hidden"
            />
          </div>
        ) : videoModalView === 'google-drive' ? (
          <GoogleDriveBrowser
            onSelectVideo={handleSelectGoogleDriveVideo}
            selectingFileId={selectingDriveFileId}
            redirectAfterConnect={`/room/${roomCode}`}
          />
        ) : (
          <div className="space-y-2.5 max-h-[52vh] overflow-y-auto pr-1">
            {videoLibrary.length === 0 ? (
              <EmptyState
                icon={<Film className="w-5 h-5" aria-hidden="true" />}
                title="Video library is empty"
                description="Upload videos or import a Google Drive folder from Import Source."
              />
            ) : (
              videoLibrary.map((vid) => (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => handleSelectVideo(vid.id)}
                  className="w-full text-left p-3.5 bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] hover:bg-[var(--mb-bg-muted)] rounded-xl flex justify-between items-center gap-4 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">{vid.title}</h4>
                      {vid.source === 'drive' && (
                        <StatusBadge tone="info">Google Drive</StatusBadge>
                      )}
                    </div>
                    {vid.description && (
                      <p className="text-xs text-[var(--mb-text-muted)] mt-1 line-clamp-1">{vid.description}</p>
                    )}
                    {vid.checksum && (
                      <p className="text-xs text-[var(--mb-text-muted)] mt-1 font-mono tabular-nums">
                        SHA-256: {vid.checksum.slice(0, 16)}...
                      </p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-[var(--mb-text-secondary)] shrink-0 tabular-nums">
                    {vid.size > 0
                      ? formatBytes(vid.size)
                      : vid.source === 'drive'
                        ? 'Cloud'
                        : `${vid.duration}s`}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </Dialog>

      {/* Native Accessible Room Password Protection Modal */}
      {isRoomAdmin && (
        <Dialog
          open={showPasswordModal}
          onClose={() => {
            if (!isUpdatingPassword) {
              setManagePasswordInput('');
              setManagePasswordStatus(null);
              setShowPasswordModal(false);
            }
          }}
          title="Room Password Protection"
          subtitle={
            room?.isPasswordProtected
              ? 'Password is currently active. Only the room creator bypasses it automatically.'
              : 'Open room — set a password to require verification from other users.'
          }
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            {managePasswordStatus && (
              <AlertBanner
                tone={managePasswordStatus.ok ? 'success' : 'error'}
                message={managePasswordStatus.message}
              />
            )}

            <form onSubmit={handleSaveRoomPassword} className="space-y-4">
              <InputField
                label={room?.isPasswordProtected ? 'New room password' : 'Room password'}
                type="password"
                value={managePasswordInput}
                onChange={(e) => setManagePasswordInput(e.target.value)}
                placeholder={
                  room?.isPasswordProtected
                    ? 'Enter new password to replace'
                    : 'Enter new room password'
                }
                autoComplete="new-password"
                leadingIcon={<Lock className="w-4 h-4" aria-hidden="true" />}
                disabled={isUpdatingPassword}
              />
              <div className="flex flex-wrap items-center gap-2.5">
                {room?.isPasswordProtected && (
                  <Button
                    type="button"
                    variant="danger"
                    onClick={handleRemoveRoomPassword}
                    disabled={isUpdatingPassword}
                  >
                    Remove Password
                  </Button>
                )}
                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  loading={isUpdatingPassword}
                  disabled={isUpdatingPassword}
                >
                  {isUpdatingPassword
                    ? 'Saving...'
                    : room?.isPasswordProtected
                      ? 'Reset Password'
                      : 'Set Password'}
                </Button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {/* Room Settings Modal (Room Admin only) */}
      {isRoomAdmin && (
        <Dialog
          open={showSettingsModal}
          onClose={() => {
            if (!isUpdatingSettings) {
              setSettingsStatus(null);
              setShowSettingsModal(false);
            }
          }}
          title="Room Settings"
          subtitle="Settings apply strictly to this watchroom."
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            {settingsStatus && (
              <AlertBanner
                tone={settingsStatus.ok ? 'success' : 'error'}
                message={settingsStatus.message}
              />
            )}
            <form onSubmit={handleSaveRoomSettings} className="space-y-4">
              <InputField
                label="Room Name"
                value={settingsNameInput}
                onChange={(e) => setSettingsNameInput(e.target.value)}
                placeholder="Enter room name"
                disabled={isUpdatingSettings}
                required
              />
              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsChatLockedInput}
                  onChange={(e) => setSettingsChatLockedInput(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] accent-[var(--mb-accent-primary)]"
                />
                <span className="text-xs text-[var(--mb-text-secondary)]">
                  Lock chat for Room Viewers (only Room Admins can send chat messages)
                </span>
              </label>
              <Button
                type="submit"
                variant="primary"
                fullWidth
                loading={isUpdatingSettings}
                disabled={isUpdatingSettings}
              >
                Save Settings
              </Button>
            </form>
          </div>
        </Dialog>
      )}

      {/* Grant Room Admin Confirmation Dialog */}
      <Dialog
        open={Boolean(grantDialogMember)}
        onClose={() => {
          if (!updatingPermissionUser) setGrantDialogMember(null);
        }}
        title={`Make ${grantDialogMember?.username || ''} a Room Admin`}
        subtitle="Room Admin permissions apply only inside this room and never grant Movbee Team or global rights."
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setGrantDialogMember(null)}
              disabled={Boolean(updatingPermissionUser)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={Boolean(updatingPermissionUser)}
              onClick={handleConfirmGrantFullAccess}
            >
              Confirm Room Admin
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-4 space-y-2">
            <p className="text-xs font-semibold text-[var(--mb-text-primary)]">Permissions granted in this room:</p>
            <ul className="space-y-1.5 text-xs text-[var(--mb-text-muted)] list-disc list-inside">
              {ROOM_FULL_ACCESS_CAPABILITIES_COPY.map((cap) => (
                <li key={cap}>{cap}</li>
              ))}
            </ul>
          </div>
        </div>
      </Dialog>

      {/* Participant Details Slider */}
      <ParticipantDetailsSlider
        member={selectedParticipantMember}
        currentUsername={username}
        canManageRoomPermissions={canManageRoomPermissions}
        isUpdatingPermission={
          Boolean(
            selectedParticipantMember &&
              updatingPermissionUser === selectedParticipantMember.username
          )
        }
        isRemovingMember={
          Boolean(
            selectedParticipantMember &&
              removingMemberUsername === selectedParticipantMember.username
          )
        }
        onClose={() => setSelectedParticipantUsername(null)}
        onLocateOnMap={handleLocateParticipantOnMap}
        onGrantFullAccess={(m) => {
          setGrantDialogMember(m);
        }}
        onRevokeFullAccess={(m) => handleRevokeFullAccess(m.username)}
        onToggleChatMute={handleToggleChatMuteMember}
        onConfirmRemoveMember={handleConfirmRemoveMember}
      />

      {/* Native Confirm End Session Modal */}
      <ConfirmDialog
        open={showEndSessionConfirm}
        onCancel={() => {
          if (!endingSession) setShowEndSessionConfirm(false);
        }}
        onConfirm={handleConfirmEndSession}
        title="End watchroom session?"
        description="Ending this session will close the watchroom for all active participants."
        confirmLabel="End Session"
        cancelLabel="Stay in Room"
        destructive
        busy={endingSession}
      />
    </div>
  );
};

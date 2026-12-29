import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  Clock,
  Compass,
  FolderOpen,
  Globe,
  HelpCircle,
  Film,
  Home,
  Info,
  Key,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Tv,
  UploadCloud,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { DropdownMenu, type DropdownMenuOption } from '@astryxdesign/core/DropdownMenu';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Popover } from '@astryxdesign/core/Popover';
import {
  api,
  clearAuthData,
  getIsTeamMember,
  getRole,
  getToken,
  getUsername,
  setAuthData,
} from '../../services/api';
import { useMediaPlayback } from '../../context/MediaPlaybackContext';
import { useMovbeeTheme } from '../../context/ThemeContext';
import { isTeamMemberUser, type UserProfileResponse } from '../../utils/authValidation.ts';
import { BrandLogo, ThemeToggleButton, UserAvatar } from '../ui';
import { MiniPlayer } from '../media/MiniPlayer';

interface AppShellProps {
  children: React.ReactNode;
  activeRoomsCount?: number;
  pendingAdminRequestsCount?: number;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  onWatchTogether?: (videoId: string | number) => void;
  userProfile?: UserProfileResponse | null;
}

const SIDEBAR_COLLAPSE_KEY = 'movbee_sidebar_collapsed_v1';

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Home',
  '/explore': 'Explore Media',
  '/movies': 'Online Movies',
  '/search': 'Search Catalog',
  '/settings': 'Language & Subtitles',
  '/public-library': 'Public Drive Library',
  '/recent': 'Recently Added',
  '/rooms': 'Watch Together',
  '/import-source': 'Import Source',
  '/admin': 'Team Console',
  '/profile': 'Profile & Settings',
};

export const AppShell: React.FC<AppShellProps> = ({
  children,
  activeRoomsCount = 0,
  pendingAdminRequestsCount = 0,
  searchValue,
  onSearchChange,
  onWatchTogether,
  userProfile,
}) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { activeVideo, stopPlayback } = useMediaPlayback();
  const { mode, resolvedMode, setMode } = useMovbeeTheme();

  const [profile, setProfile] = useState<UserProfileResponse | null>(userProfile ?? null);
  const [username, setUsername] = useState<string>(() => userProfile?.username || getUsername() || 'User');
  const [role, setRole] = useState<string>(() => userProfile?.role || getRole() || '');
  const [isTeamMember, setIsTeamMember] = useState<boolean>(() =>
    Boolean(userProfile?.isTeamMember ?? getIsTeamMember())
  );
  const hasTeamAccess = isTeamMemberUser({ role, isTeamMember });

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState('');

  const drawerRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    if (userProfile) {
      setProfile(userProfile);
      setUsername(userProfile.username);
      setRole(userProfile.role);
      setIsTeamMember(Boolean(userProfile.isTeamMember));
    }
  }, [userProfile]);

  useEffect(() => {
    if (userProfile) return;
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    api
      .getCurrentUser()
      .then((me) => {
        if (cancelled) return;
        setProfile(me);
        setUsername(me.username);
        setRole(me.role);
        setIsTeamMember(Boolean(me.isTeamMember));
        setAuthData(token, me.username, me.role, Boolean(me.isTeamMember));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userProfile]);

  useEffect(() => {
    const onCollapsePref = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') setSidebarCollapsed(detail);
    };
    window.addEventListener('movbee:sidebar-collapse', onCollapsePref);
    return () => window.removeEventListener('movbee:sidebar-collapse', onCollapsePref);
  }, []);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname, search]);

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    if (mobileDrawerOpen) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [mobileDrawerOpen]);

  const toggleSidebarCollapsed = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
    } catch {}
  };

  const handleLogout = () => {
    stopPlayback();
    clearAuthData();
    navigate('/');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = (onSearchChange ? searchValue || '' : localSearch).trim();
    if (
      onSearchChange &&
      (pathname === '/explore' ||
        pathname === '/recent' ||
        pathname === '/dashboard' ||
        pathname.startsWith('/public-library'))
    ) {
      return;
    }
    navigate(trimmed ? `/explore?search=${encodeURIComponent(trimmed)}` : '/explore');
  };

  const isBrowserTab =
    pathname === '/rooms' && (search.includes('tab=browser') || search.includes('action=browser'));
  const isJoinTab =
    pathname === '/rooms' && (search.includes('tab=join') || search.includes('action=join'));
  const isCreateTab =
    pathname === '/rooms' && (search.includes('tab=create') || search.includes('action=create'));
  const isWatchRoomsMain = pathname === '/rooms' && !isBrowserTab && !isJoinTab && !isCreateTab;

  const notificationCount = hasTeamAccess ? pendingAdminRequestsCount : 0;

  const currentSectionLabel = isBrowserTab
    ? 'Shared Browser'
    : isJoinTab
      ? 'Join Room'
      : isCreateTab
        ? 'Create Room'
        : pathname.startsWith('/public-library/')
          ? 'Public Collection'
          : ROUTE_TITLES[pathname] || 'Workspace';

  const accountMenuItems: DropdownMenuOption[] = [
    {
      type: 'section',
      id: 'account-links',
      items: [
        {
          id: 'profile',
          label: 'Profile & Settings',
          icon: <UserIcon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
          onClick: () => navigate('/profile'),
        },
        {
          id: 'preferences',
          label: 'Preferences',
          icon: <Settings className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
          onClick: () => navigate('/profile#preferences'),
        },
        {
          id: 'import-source',
          label: 'Import Source',
          icon: <UploadCloud className="w-4 h-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />,
          onClick: () => navigate('/import-source'),
        },
        ...(hasTeamAccess
          ? [
              {
                id: 'admin-console',
                label: 'Team Console',
                icon: <ShieldCheck className="w-4 h-4 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />,
                onClick: () => navigate('/admin'),
              },
            ]
          : []),
      ],
    },
    { type: 'divider' },
    {
      type: 'section',
      id: 'appearance',
      title: 'Theme',
      items: [
        {
          id: 'theme-dark',
          label: mode === 'dark' ? 'Dark (Active)' : 'Dark',
          icon: <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
          onClick: () => setMode('dark'),
        },
        {
          id: 'theme-light',
          label: mode === 'light' ? 'Light (Active)' : 'Light',
          icon: <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
          onClick: () => setMode('light'),
        },
        {
          id: 'theme-system',
          label: mode === 'system' ? `System (${resolvedMode})` : 'System Default',
          icon: <Monitor className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
          onClick: () => setMode('system'),
        },
      ],
    },
    { type: 'divider' },
    {
      id: 'logout',
      label: 'Sign Out',
      icon: <LogOut className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      variant: 'destructive',
      onClick: handleLogout,
    },
  ];

  const navLinkClass = (active: boolean) =>
    `min-h-[34px] px-2.5 py-1.5 rounded-lg text-[13px] font-medium flex items-center justify-between gap-2 transition-colors ${
      active
        ? 'bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] border border-[var(--mb-border-default)]'
        : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-elevated)]/60 border border-transparent'
    }`;

  const renderSidebarContent = (compact: boolean) => (
    <div className="flex flex-col h-full justify-between">
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        <div className="space-y-0.5">
          {!compact && (
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--mb-text-muted)]">
              Discover
            </p>
          )}
          <Link
            to="/dashboard"
            aria-current={pathname === '/dashboard' ? 'page' : undefined}
            title="Home"
            className={navLinkClass(pathname === '/dashboard')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Home
                className={`w-4 h-4 shrink-0 ${pathname === '/dashboard' ? 'text-[var(--mb-accent-primary)]' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Home</span>}
            </span>
          </Link>

          <Link
            to="/movies"
            aria-current={pathname === '/movies' ? 'page' : undefined}
            title="Online Movies"
            className={navLinkClass(
              pathname === '/movies' ||
                pathname.startsWith('/movie/') ||
                pathname.startsWith('/tv/') ||
                pathname.startsWith('/watch/'),
            )}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Film className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">Online Movies</span>}
            </span>
          </Link>

          <Link
            to="/search"
            aria-current={pathname === '/search' ? 'page' : undefined}
            title="Search Catalog"
            className={navLinkClass(pathname === '/search')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Search className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">Search Catalog</span>}
            </span>
          </Link>

          <Link
            to="/explore"
            aria-current={pathname === '/explore' ? 'page' : undefined}
            title="Explore Media"
            className={navLinkClass(pathname === '/explore')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Compass
                className={`w-4 h-4 shrink-0 ${pathname === '/explore' ? 'text-[var(--mb-accent-control)]' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Explore Media</span>}
            </span>
          </Link>

          <Link
            to="/public-library"
            aria-current={pathname.startsWith('/public-library') ? 'page' : undefined}
            title="Public Drive Library"
            className={navLinkClass(pathname.startsWith('/public-library'))}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FolderOpen
                className={`w-4 h-4 shrink-0 ${pathname.startsWith('/public-library') ? 'text-[var(--mb-accent-control)]' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Public Drive Library</span>}
            </span>
          </Link>

          <Link
            to="/recent"
            aria-current={pathname === '/recent' ? 'page' : undefined}
            title="Recently Added"
            className={navLinkClass(pathname === '/recent')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Clock
                className={`w-4 h-4 shrink-0 ${pathname === '/recent' ? 'text-[var(--mb-accent-control)]' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Recently Added</span>}
            </span>
          </Link>
        </div>

        <div className="space-y-0.5">
          {!compact && (
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--mb-text-muted)]">
              Watch &amp; Browse
            </p>
          )}
          <Link
            to="/rooms"
            aria-current={isWatchRoomsMain ? 'page' : undefined}
            title="Watch Together"
            className={navLinkClass(isWatchRoomsMain)}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Tv
                className={`w-4 h-4 shrink-0 ${isWatchRoomsMain ? 'text-[var(--mb-accent-primary)]' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Watch Together</span>}
            </span>
            {!compact && activeRoomsCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--mb-text-muted)]">
                {activeRoomsCount}
              </span>
            )}
          </Link>

          <Link
            to="/rooms?tab=browser"
            aria-current={isBrowserTab ? 'page' : undefined}
            title="Shared Browser"
            className={navLinkClass(isBrowserTab)}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Globe
                className={`w-4 h-4 shrink-0 ${isBrowserTab ? 'text-[var(--mb-accent-control)]' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Shared Browser</span>}
            </span>
          </Link>

          <Link
            to="/rooms?tab=join"
            aria-current={isJoinTab ? 'page' : undefined}
            title="Join by Code"
            className={navLinkClass(isJoinTab)}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Key className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">Join by Code</span>}
            </span>
          </Link>

          <Link
            to="/rooms?tab=create"
            aria-current={isCreateTab ? 'page' : undefined}
            title="Create Room"
            className={navLinkClass(isCreateTab)}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">Create Room</span>}
            </span>
          </Link>
        </div>

        <div className="space-y-0.5">
          {!compact && (
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--mb-text-muted)]">
              Media &amp; Tools
            </p>
          )}
          <Link
            to="/import-source"
            aria-current={pathname === '/import-source' ? 'page' : undefined}
            title="Import Source"
            className={navLinkClass(pathname === '/import-source')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <UploadCloud
                className={`w-4 h-4 shrink-0 ${pathname === '/import-source' ? 'text-[var(--mb-accent-primary)]' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Import Source</span>}
            </span>
          </Link>

          {hasTeamAccess && (
            <Link
              to="/admin"
              aria-current={pathname === '/admin' ? 'page' : undefined}
              title="Team Console"
              className={navLinkClass(pathname === '/admin')}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${pathname === '/admin' ? 'text-[var(--mb-accent-control)]' : ''}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {!compact && <span className="truncate">Team Console</span>}
              </span>
              {!compact && pendingAdminRequestsCount > 0 && (
                <Badge label={pendingAdminRequestsCount} variant="error" />
              )}
            </Link>
          )}
        </div>

        <div className="space-y-0.5">
          {!compact && (
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--mb-text-muted)]">
              Settings
            </p>
          )}
          <Link
            to="/settings"
            aria-current={pathname === '/settings' ? 'page' : undefined}
            title="Language & Subtitles"
            className={navLinkClass(pathname === '/settings')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Tv className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">Language &amp; Subtitles</span>}
            </span>
          </Link>

          <Link
            to="/profile"
            aria-current={pathname === '/profile' ? 'page' : undefined}
            title="Profile & Settings"
            className={navLinkClass(pathname === '/profile')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Settings className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">Profile &amp; Settings</span>}
            </span>
          </Link>

          <Link
            to="/support"
            title="Help & Support"
            className={navLinkClass(false)}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <HelpCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">Help &amp; Support</span>}
            </span>
          </Link>

          <Link
            to="/about"
            title="About Movbee"
            className={navLinkClass(false)}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Info className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {!compact && <span className="truncate">About Movbee</span>}
            </span>
          </Link>
        </div>
      </nav>

      {/* Bottom Workspace Identity Strip */}
      <div className="p-2.5 border-t border-[var(--mb-border-subtle)]">
        <Link
          to="/profile"
          className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-[var(--mb-bg-elevated)] transition-colors"
          title="Profile & Account Settings"
        >
          <UserAvatar username={username} isHost={false} size="sm" showOnlineDot />
          {!compact && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[var(--mb-text-primary)] truncate">
                {profile?.fullName || username}
              </p>
              <p className="text-[11px] text-[var(--mb-text-muted)] truncate">
                {hasTeamAccess ? `@${username} · Movbee Team` : `@${username}`}
              </p>
            </div>
          )}
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex">
      <a
        href="#app-main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[var(--mb-accent-control)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop Left Workspace Rail */}
      <aside
        aria-label="Movbee workspace rail"
        className={`hidden lg:flex shrink-0 flex-col sticky top-0 h-dvh bg-[var(--mb-bg-sidebar)] border-r border-[var(--mb-border-subtle)] transition-[width] duration-150 ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="h-14 px-3 flex items-center justify-between border-b border-[var(--mb-border-subtle)] shrink-0">
          <Link
            to="/dashboard"
            aria-label="Movbee Home"
            className={`rounded-lg py-1 ${sidebarCollapsed ? 'mx-auto' : ''}`}
          >
            <BrandLogo size="sm" showText={!sidebarCollapsed} />
          </Link>
          {!sidebarCollapsed && (
            <IconButton
              icon={<PanelLeftClose className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
              label="Collapse sidebar"
              tooltip="Collapse sidebar"
              variant="ghost"
              size="sm"
              onClick={toggleSidebarCollapsed}
              aria-expanded={true}
            />
          )}
        </div>
        {sidebarCollapsed && (
          <div className="pt-2 flex justify-center">
            <IconButton
              icon={<PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
              label="Expand sidebar"
              tooltip="Expand sidebar"
              variant="ghost"
              size="sm"
              onClick={toggleSidebarCollapsed}
              aria-expanded={false}
            />
          </div>
        )}
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Workspace Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[var(--mb-bg-nav)]/95 backdrop-blur-md border-b border-[var(--mb-border-subtle)] px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconButton
              icon={<Menu className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
              label="Open navigation menu"
              variant="secondary"
              size="sm"
              onClick={() => setMobileDrawerOpen(true)}
              aria-expanded={mobileDrawerOpen}
              className="lg:hidden rounded-lg border border-[var(--mb-border-subtle)]"
            />
            <Link to="/dashboard" className="lg:hidden rounded-lg py-1" aria-label="Movbee Home">
              <BrandLogo size="sm" showText={false} />
            </Link>
            <span className="text-sm font-medium text-[var(--mb-text-primary)] truncate">
              {currentSectionLabel}
            </span>
          </div>

          {/* Search Bar */}
          <form onSubmit={handleSearchSubmit} className="hidden sm:flex items-center relative flex-1 max-w-sm">
            <label htmlFor="workspace-search" className="sr-only">
              Search media
            </label>
            <Search
              className="w-3.5 h-3.5 text-[var(--mb-text-placeholder)] absolute left-3 pointer-events-none"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              id="workspace-search"
              type="search"
              value={onSearchChange ? searchValue || '' : localSearch}
              onChange={(e) => {
                if (onSearchChange) onSearchChange(e.target.value);
                else setLocalSearch(e.target.value);
              }}
              placeholder="Search videos and folders"
              className="w-full h-8 pl-8 pr-3 bg-[var(--mb-bg-input)] border border-[var(--mb-border-subtle)] focus:border-[var(--mb-accent-control)] rounded-lg text-xs text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] transition-colors focus:outline-none"
            />
          </form>

          {/* Right Toolbar */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/rooms?tab=join"
              className="hidden md:inline-flex min-h-[32px] items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-default)] text-[var(--mb-text-primary)] text-xs font-medium transition-colors"
            >
              <Key className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Join Room
            </Link>
            <Link
              to="/rooms?tab=create"
              className="hidden md:inline-flex min-h-[32px] items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-xs font-medium transition-colors"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              New Room
            </Link>

            <ThemeToggleButton />

            <Popover
              isOpen={notificationsOpen}
              onOpenChange={setNotificationsOpen}
              placement="below"
              alignment="end"
              width={280}
              padding={3}
              label="Activity notifications"
              content={
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[var(--mb-text-primary)]">Workspace Status</p>
                    <span className="text-[11px] font-mono text-[var(--mb-text-muted)]">
                      {resolvedMode === 'dark' ? 'Dark' : 'Light'}
                    </span>
                  </div>
                  {hasTeamAccess && pendingAdminRequestsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        navigate('/admin');
                      }}
                      className="w-full text-left p-2.5 rounded-lg bg-[var(--mb-brand-soft)] border border-[var(--mb-accent-primary)]/30 text-xs text-[var(--mb-text-primary)] hover:opacity-90 transition-opacity"
                    >
                      <span className="font-semibold tabular-nums">{pendingAdminRequestsCount}</span>{' '}
                      pending request(s)
                    </button>
                  )}
                  <div className="p-2.5 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-xs text-[var(--mb-text-muted)] flex items-center justify-between">
                    <span>Active watch rooms</span>
                    <span className="font-mono font-semibold text-[var(--mb-text-primary)] tabular-nums">
                      {activeRoomsCount}
                    </span>
                  </div>
                </div>
              }
            >
              <button
                type="button"
                aria-label="Workspace notifications"
                className="min-w-[34px] min-h-[34px] rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-default)] text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] inline-flex items-center justify-center relative transition-colors"
              >
                <Bell className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {notificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--mb-accent-primary)] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {notificationCount}
                  </span>
                )}
              </button>
            </Popover>

            <DropdownMenu
              alignment="end"
              menuWidth={236}
              items={accountMenuItems}
              renderTrigger={(triggerProps) => (
                <button
                  {...triggerProps}
                  type="button"
                  aria-label="Account menu"
                  className="min-h-[34px] pl-1.5 pr-2 py-1 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-default)] inline-flex items-center gap-2 transition-colors"
                >
                  <UserAvatar username={username} isHost={false} size="sm" />
                  <span className="hidden sm:inline text-xs font-medium text-[var(--mb-text-primary)] max-w-[100px] truncate">
                    {username}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[var(--mb-text-muted)] transition-transform ${
                      triggerProps['aria-expanded'] ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              )}
            />
          </div>
        </header>

        <main
          id="app-main-content"
          tabIndex={-1}
          className={`flex-1 outline-none w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 ${
            activeVideo ? 'pb-28' : ''
          }`}
        >
          {children}
        </main>
      </div>

      {/* Native top-layer Mobile Navigation Drawer */}
      <dialog
        ref={drawerRef}
        aria-label="Movbee mobile navigation"
        closedby="any"
        onClose={() => setMobileDrawerOpen(false)}
        onClick={(e) => {
          if (e.target === drawerRef.current) setMobileDrawerOpen(false);
        }}
        className="mb-drawer-dialog lg:hidden"
      >
        <div className="h-full w-full bg-[var(--mb-bg-sidebar)] border-r border-[var(--mb-border-subtle)] flex flex-col">
          <div className="h-14 px-3.5 flex items-center justify-between border-b border-[var(--mb-border-subtle)] shrink-0">
            <Link to="/dashboard" onClick={() => setMobileDrawerOpen(false)} aria-label="Movbee Home">
              <BrandLogo size="sm" />
            </Link>
            <button
              type="button"
              autoFocus
              aria-label="Close navigation menu"
              onClick={() => setMobileDrawerOpen(false)}
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-elevated)] transition-colors"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          {renderSidebarContent(false)}
        </div>
      </dialog>

      <MiniPlayer onWatchTogether={onWatchTogether} />
    </div>
  );
};

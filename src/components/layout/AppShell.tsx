import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  Clock,
  Compass,
  Globe,
  Home,
  Info,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  UploadCloud,
  Sliders,
  Sun,
  Tv,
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
import { isTeamMemberUser, type UserProfileResponse } from '../../utils/authValidation.ts';
import { useMediaPlayback } from '../../context/MediaPlaybackContext';
import { useMovbeeTheme } from '../../context/ThemeContext';
import { BrandLogo, StatusBadge, UserAvatar } from '../ui';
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
  const { mode, resolvedMode, setMode, toggleMode } = useMovbeeTheme();

  const [profile, setProfile] = useState<UserProfileResponse | null>(userProfile ?? null);
  const [username, setUsername] = useState<string>(() => userProfile?.username || getUsername() || 'User');
  const [role, setRole] = useState<string>(() => userProfile?.role || getRole() || '');
  const [isTeamMember, setIsTeamMember] = useState<boolean>(() =>
    Boolean(userProfile?.isTeamMember ?? getIsTeamMember())
  );
  const isAdmin = role === 'ROLE_ADMIN';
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
    setMobileDrawerOpen(false);
    setNotificationsOpen(false);
  }, [pathname, search]);

  useEffect(() => {
    const onCustomToggle = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setSidebarCollapsed(detail);
      }
    };
    const onStorageToggle = (event: StorageEvent) => {
      if (event.key === SIDEBAR_COLLAPSE_KEY) {
        setSidebarCollapsed(event.newValue === '1');
      }
    };
    window.addEventListener('movbee:sidebar-collapse', onCustomToggle);
    window.addEventListener('storage', onStorageToggle);
    return () => {
      window.removeEventListener('movbee:sidebar-collapse', onCustomToggle);
      window.removeEventListener('storage', onStorageToggle);
    };
  }, []);

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    if (mobileDrawerOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [mobileDrawerOpen]);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const handleLogout = () => {
    stopPlayback();
    clearAuthData();
    navigate('/');
  };

  const handleHomeNavigation = (event?: React.MouseEvent<HTMLAnchorElement>) => {
    if (pathname.startsWith('/room/')) {
      const confirmed = window.confirm(
        'You are still inside this watch room. Leave the room and return to Home? The host room will be ended when the host leaves.'
      );
      if (!confirmed) {
        event?.preventDefault();
        return false;
      }
    }
    return true;
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = (onSearchChange ? searchValue : localSearch) || '';
    const trimmed = query.trim();
    if (onSearchChange && pathname === '/explore') {
      return;
    }
    navigate(trimmed ? `/explore?search=${encodeURIComponent(trimmed)}` : '/explore');
  };

  const activeTopNav = (to: string) => {
    if (to === '/dashboard') return pathname === '/dashboard';
    if (to === '/explore') return pathname === '/explore';
    if (to === '/rooms') {
      return (
        pathname === '/rooms' &&
        !search.includes('tab=browser') &&
        !search.includes('action=browser')
      );
    }
    if (to === '/rooms?tab=browser') {
      return (
        pathname === '/rooms' &&
        (search.includes('tab=browser') || search.includes('action=browser'))
      );
    }
    if (to === '/import-source') return pathname === '/import-source';
    return pathname === to;
  };

  const topNavItems = [
    { to: '/dashboard', label: 'Home', icon: Home },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/rooms', label: 'Watch Together', icon: Tv },
    { to: '/rooms?tab=browser', label: 'Shared Browser', icon: Globe },
    ...(isAdmin ? [{ to: '/import-source', label: 'Import Source', icon: UploadCloud }] : []),
  ];

  const isRecentlyAddedActive = pathname === '/explore' && search.includes('sort=recent');
  const notificationCount = hasTeamAccess ? pendingAdminRequestsCount : 0;

  const accountMenuItems: DropdownMenuOption[] = [
    {
      type: 'section',
      id: 'account-links',
      items: [
        {
          id: 'profile',
          label: 'My Profile',
          icon: <UserIcon className="w-4 h-4" aria-hidden="true" />,
          onClick: () => navigate('/profile'),
        },
        {
          id: 'settings',
          label: 'Account Settings',
          icon: <Settings className="w-4 h-4" aria-hidden="true" />,
          onClick: () => navigate('/profile#account'),
        },
        {
          id: 'preferences',
          label: 'Preferences',
          icon: <Sliders className="w-4 h-4" aria-hidden="true" />,
          onClick: () => navigate('/profile#preferences'),
        },
        ...(isAdmin
          ? [{
              id: 'import-source',
              label: 'Import Source',
              icon: <UploadCloud className="w-4 h-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />,
              onClick: () => navigate('/import-source'),
            }]
          : []),
      ],
    },
    { type: 'divider' },
    {
      type: 'section',
      id: 'appearance',
      title: 'Appearance',
      items: [
        {
          id: 'theme-dark',
          label: mode === 'dark' ? 'Dark Mode (Active)' : 'Dark Mode',
          icon: <Moon className="w-4 h-4" aria-hidden="true" />,
          onClick: () => setMode('dark'),
        },
        {
          id: 'theme-light',
          label: mode === 'light' ? 'Light Mode (Active)' : 'Light Mode',
          icon: <Sun className="w-4 h-4" aria-hidden="true" />,
          onClick: () => setMode('light'),
        },
        {
          id: 'theme-system',
          label: mode === 'system' ? 'System Default (Active)' : 'System Default',
          icon: <Monitor className="w-4 h-4" aria-hidden="true" />,
          onClick: () => setMode('system'),
        },
      ],
    },
    { type: 'divider' },
    {
      id: 'logout',
      label: 'Log Out',
      icon: <LogOut className="w-4 h-4" aria-hidden="true" />,
      variant: 'destructive',
      onClick: handleLogout,
    },
  ];

  const renderSidebarLinks = (compact: boolean) => (
    <nav aria-label="Workspace sidebar" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
      {/* Discover Section */}
      <div className="space-y-1">
        {!compact && (
          <p className="px-3 text-xs font-semibold text-[var(--mb-text-muted)] tracking-wide mb-2">
            Discover
          </p>
        )}
        <Link
          to="/dashboard"
          onClick={handleHomeNavigation}
          aria-current={pathname === '/dashboard' ? 'page' : undefined}
          title="Home"
          className={`min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
            pathname === '/dashboard'
              ? 'bg-[var(--mb-brand-soft)] text-[var(--mb-text-primary)] border border-[var(--mb-accent-primary)]/35'
              : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)] border border-transparent'
          }`}
        >
          <Home
            className={`w-4 h-4 shrink-0 ${pathname === '/dashboard' ? 'text-[var(--mb-accent-primary)]' : ''}`}
            aria-hidden="true"
          />
          {!compact && <span className="truncate">Home</span>}
        </Link>

        <Link
          to="/explore"
          aria-current={pathname === '/explore' && !isRecentlyAddedActive ? 'page' : undefined}
          title="Explore Library"
          className={`min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
            pathname === '/explore' && !isRecentlyAddedActive
              ? 'bg-[var(--mb-purple-soft)] text-[var(--mb-text-primary)] border border-[var(--mb-accent-secondary)]/35'
              : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)] border border-transparent'
          }`}
        >
          <Compass
            className={`w-4 h-4 shrink-0 ${
              pathname === '/explore' && !isRecentlyAddedActive ? 'text-[var(--mb-accent-secondary)]' : ''
            }`}
            aria-hidden="true"
          />
          {!compact && <span className="truncate">Explore</span>}
        </Link>

        <Link
          to="/explore?sort=recent"
          aria-current={isRecentlyAddedActive ? 'page' : undefined}
          title="Recently Added"
          className={`min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
            isRecentlyAddedActive
              ? 'bg-[var(--mb-purple-soft)] text-[var(--mb-text-primary)] border border-[var(--mb-accent-secondary)]/35'
              : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)] border border-transparent'
          }`}
        >
          <Clock
            className={`w-4 h-4 shrink-0 ${isRecentlyAddedActive ? 'text-[var(--mb-accent-secondary)]' : ''}`}
            aria-hidden="true"
          />
          {!compact && <span className="truncate">Recently Added</span>}
        </Link>
      </div>

      {/* Account & Admin Section */}
      <div className="space-y-1">
        {!compact && (
          <p className="px-3 text-xs font-semibold text-[var(--mb-text-muted)] tracking-wide mb-2">
            Account
          </p>
        )}
        <Link
          to="/profile"
          aria-current={pathname === '/profile' ? 'page' : undefined}
          title="My Profile"
          className={`min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
            pathname === '/profile'
              ? 'bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] border border-[var(--mb-border-default)]'
              : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)] border border-transparent'
          }`}
        >
          <UserIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
          {!compact && <span className="truncate">My Profile</span>}
        </Link>

        {isAdmin && (
          <Link
            to="/import-source"
            aria-current={pathname === '/import-source' ? 'page' : undefined}
            title="Import Source"
            className={`min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
              pathname === '/import-source'
                ? 'bg-[var(--mb-brand-soft)] text-[var(--mb-text-primary)] border border-[var(--mb-accent-primary)]/35'
                : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)] border border-transparent'
            }`}
          >
            <UploadCloud className="w-4 h-4 shrink-0 text-[var(--mb-accent-primary)]" aria-hidden="true" />
            {!compact && <span className="truncate">Import Source</span>}
          </Link>
        )}

        <Link
          to="/about"
          title="About Movbee"
          className="min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)] border border-transparent transition-colors"
        >
          <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
          {!compact && <span className="truncate">About Movbee</span>}
        </Link>
      </div>
    </nav>
  );

  return (
    <div className="mb-app-shell min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col">
      <a
        href="#app-main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#2563EB] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      {/* Compact Desktop Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 bg-[var(--mb-bg-nav)]/95 backdrop-blur-md border-b border-[var(--mb-border-subtle)] px-3 sm:px-5 flex items-center justify-between gap-3">
        {/* Left: Drawer Trigger + Sidebar Collapse + Logo */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <IconButton
            icon={<Menu className="w-4 h-4" aria-hidden="true" />}
            label="Open navigation menu"
            variant="secondary"
            size="md"
            onClick={() => setMobileDrawerOpen(true)}
            aria-expanded={mobileDrawerOpen}
            className="lg:hidden rounded-xl"
          />

          <IconButton
            icon={
              sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              )
            }
            label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            tooltip={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            variant="ghost"
            size="md"
            onClick={toggleSidebarCollapsed}
            aria-expanded={!sidebarCollapsed}
            className="hidden lg:inline-flex rounded-lg"
          />

          <Link to="/dashboard" onClick={handleHomeNavigation} className="rounded-xl p-1" aria-label="Movbee Home">
            <BrandLogo size="sm" showTagline={false} />
          </Link>
        </div>

        {/* Center: Primary Top Nav Pills */}
        <nav aria-label="Primary sections" className="hidden md:flex items-center gap-1">
          {topNavItems.map(({ to, label, icon: Icon }) => {
            const active = activeTopNav(to);
            return (
              <Link
                key={to}
                to={to}
                onClick={to === '/dashboard' ? handleHomeNavigation : undefined}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--mb-accent-primary)] text-white shadow-sm'
                    : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right: Search + Theme Quick Switch + Astryx Popover Notifications + Astryx DropdownMenu Profile */}
        <div className="flex items-center gap-2 shrink-0">
          <form onSubmit={handleSearchSubmit} className="hidden sm:flex items-center relative">
            <label htmlFor="topnav-search" className="sr-only">
              Search Movbee videos
            </label>
            <Search
              className="w-3.5 h-3.5 text-[var(--mb-text-placeholder)] absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="topnav-search"
              type="search"
              value={onSearchChange ? searchValue || '' : localSearch}
              onChange={(e) => {
                if (onSearchChange) {
                  onSearchChange(e.target.value);
                } else {
                  setLocalSearch(e.target.value);
                }
              }}
              placeholder="Search videos..."
              className="w-36 md:w-48 lg:w-56 h-9 pl-8 pr-3 bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] focus:border-[var(--mb-accent-secondary)] rounded-full text-xs text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] transition-colors"
            />
          </form>

          {/* Light/Dark Quick Toggle Button */}
          <IconButton
            icon={
              resolvedMode === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )
            }
            label={resolvedMode === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            tooltip={resolvedMode === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            variant="secondary"
            size="md"
            onClick={toggleMode}
            className="rounded-full"
          />

          {/* Notifications Popover powered by @astryxdesign/core/Popover */}
          <Popover
            isOpen={notificationsOpen}
            onOpenChange={setNotificationsOpen}
            placement="below"
            alignment="end"
            width={296}
            padding={3}
            label="Activity notifications"
            content={
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[var(--mb-text-primary)]">Movbee Status</p>
                  <Badge
                    label={resolvedMode === 'dark' ? 'Dark' : 'Light'}
                    variant="neutral"
                  />
                </div>
                {hasTeamAccess && pendingAdminRequestsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotificationsOpen(false);
                      navigate('/import-source');
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-[var(--mb-brand-soft)] border border-[var(--mb-accent-primary)]/30 text-xs text-[var(--mb-text-primary)] hover:opacity-90 transition-opacity"
                  >
                    <span className="font-semibold">{pendingAdminRequestsCount}</span> pending request(s)
                  </button>
                )}
                <div className="p-2.5 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-xs text-[var(--mb-text-muted)] flex items-center justify-between">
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
              aria-label="Activity notifications"
              className="min-w-[38px] min-h-[38px] rounded-full bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] inline-flex items-center justify-center relative transition-colors"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {notificationCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--mb-accent-primary)] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                  {notificationCount}
                </span>
              )}
            </button>
          </Popover>

          {/* Profile & Account DropdownMenu powered by @astryxdesign/core/DropdownMenu */}
          <DropdownMenu
            placement="below"
            alignment="end"
            menuWidth={248}
            items={accountMenuItems}
            header={
              <div className="px-3.5 py-2.5 bg-[var(--mb-bg-muted)] border-b border-[var(--mb-border-subtle)] space-y-1">
                <p className="text-sm font-bold text-[var(--mb-text-primary)] truncate">{username}</p>
                {profile?.email && (
                  <p className="text-xs text-[var(--mb-text-muted)] truncate">{profile.email}</p>
                )}
                <div className="pt-0.5">
                  <StatusBadge tone={isAdmin ? 'brand' : 'neutral'}>
                    {isAdmin ? 'Host / Admin' : 'Viewer'}
                  </StatusBadge>
                </div>
              </div>
            }
            renderTrigger={(triggerProps) => (
              <button
                type="button"
                aria-label="Account menu"
                {...triggerProps}
                className="min-h-[38px] pl-1.5 pr-2.5 py-1 rounded-full bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] flex items-center gap-2 transition-colors"
              >
                <UserAvatar username={username} isHost={isAdmin} size="sm" />
                <span className="hidden xl:block text-xs font-semibold text-[var(--mb-text-primary)] max-w-[110px] truncate">
                  {username}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
              </button>
            )}
          />
        </div>
      </header>

      {/* Body Layout: Desktop Collapsible Sidebar + Main Content */}
      <div className="flex-1 flex min-w-0">
        <aside
          aria-label="Desktop navigation"
          className={`hidden lg:flex flex-col shrink-0 bg-[var(--mb-bg-sidebar)] border-r border-[var(--mb-border-subtle)] transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[72px]' : 'w-[236px]'
          }`}
        >
          {renderSidebarLinks(sidebarCollapsed)}
        </aside>

        <main
          id="app-main-content"
          className={`flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 ${
            activeVideo ? 'pb-24' : 'pb-10'
          }`}
        >
          <div className="max-w-[1520px] mx-auto">{children}</div>
        </main>
      </div>

      {/* Native Mobile Drawer Dialog */}
      <dialog
        ref={drawerRef}
        aria-label="Movbee mobile navigation"
        onCancel={(e) => {
          e.preventDefault();
          setMobileDrawerOpen(false);
        }}
        onClick={(e) => {
          if (e.target === drawerRef.current) setMobileDrawerOpen(false);
        }}
        className="mb-drawer-dialog lg:hidden"
      >
        <div className="h-full bg-[var(--mb-bg-sidebar)] border-r border-[var(--mb-border-subtle)] flex flex-col text-[var(--mb-text-primary)] shadow-2xl">
          <div className="h-16 px-4 border-b border-[var(--mb-border-subtle)] flex items-center justify-between">
            <BrandLogo size="sm" showTagline={false} />
            <IconButton
              icon={<X className="w-4 h-4" aria-hidden="true" />}
              label="Close navigation menu"
              variant="ghost"
              size="md"
              onClick={() => setMobileDrawerOpen(false)}
            />
          </div>
          <div className="px-3 pt-3">
            <form onSubmit={handleSearchSubmit} className="relative">
              <label htmlFor="mobile-drawer-search" className="sr-only">
                Search Movbee videos
              </label>
              <Search
                className="w-3.5 h-3.5 text-[var(--mb-text-placeholder)] absolute left-3 top-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="mobile-drawer-search"
                type="search"
                value={onSearchChange ? searchValue || '' : localSearch}
                onChange={(e) => {
                  if (onSearchChange) {
                    onSearchChange(e.target.value);
                  } else {
                    setLocalSearch(e.target.value);
                  }
                }}
                placeholder="Search videos..."
                className="w-full h-10 pl-8 pr-3 bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-xl text-xs text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)]"
              />
            </form>
          </div>
          {renderSidebarLinks(false)}
        </div>
      </dialog>

      {/* Persistent Bottom Media Player */}
      <MiniPlayer onWatchTogether={onWatchTogether} />
    </div>
  );
};

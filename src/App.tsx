import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { ShieldAlert } from 'lucide-react';
import { MediaPlaybackProvider } from './context/MediaPlaybackContext';
import { DesktopDeepLinkHandler } from './components/vidsrc/DesktopDeepLinkHandler';
import { isMovbeeDesktopApp } from './lib/desktopBridge';
import { ThemeModeProvider } from './context/ThemeContext';
import { api, getToken, setAuthData } from './services/api';
import { sanitizeRedirectPath } from './utils/roomAccess.ts';
import { isTeamMemberUser } from './utils/authValidation.ts';

function lazyNamed<TModule extends Record<string, React.ComponentType<any>>>(
  loader: () => Promise<TModule>,
  exportName: keyof TModule
) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[exportName] };
  });
}

const LandingPage = lazyNamed(() => import('./views/LandingPage'), 'LandingPage');
const AboutPage = lazyNamed(() => import('./views/AboutPage'), 'AboutPage');
const ContactPage = lazyNamed(() => import('./views/ContactPage'), 'ContactPage');
const SupportPage = lazyNamed(() => import('./views/SupportPage'), 'SupportPage');
const PrivacyPolicyPage = lazyNamed(() => import('./views/PrivacyPolicyPage'), 'PrivacyPolicyPage');
const TermsPage = lazyNamed(() => import('./views/TermsPage'), 'TermsPage');
const Login = lazyNamed(() => import('./views/Login'), 'Login');
const Register = lazyNamed(() => import('./views/Register'), 'Register');
const VerifyEmail = lazyNamed(() => import('./views/VerifyEmail'), 'VerifyEmail');
const Dashboard = lazyNamed(() => import('./views/Dashboard'), 'Dashboard');
const ExplorePage = lazyNamed(() => import('./views/ExplorePage'), 'ExplorePage');
const PublicDriveLibraryPage = lazyNamed(
  () => import('./views/PublicDriveLibraryPage'),
  'PublicDriveLibraryPage'
);
const PublicCollectionDetailsPage = lazyNamed(
  () => import('./views/PublicCollectionDetailsPage'),
  'PublicCollectionDetailsPage'
);
const RecentlyAddedPage = lazyNamed(() => import('./views/RecentlyAddedPage'), 'RecentlyAddedPage');
const RoomsPage = lazyNamed(() => import('./views/RoomsPage'), 'RoomsPage');
const ImportSourcePage = lazyNamed(() => import('./views/ImportSourcePage'), 'ImportSourcePage');
const AdminDashboardPage = lazyNamed(() => import('./views/AdminDashboardPage'), 'AdminDashboardPage');
const ProfilePage = lazyNamed(() => import('./views/ProfilePage'), 'ProfilePage');
const Room = lazyNamed(() => import('./views/Room'), 'Room');
const VidSrcHomePage = lazyNamed(() => import('./views/vidsrc/VidSrcHomePage'), 'VidSrcHomePage');
const VidSrcMovieDetailPage = lazyNamed(() => import('./views/vidsrc/VidSrcMovieDetailPage'), 'VidSrcMovieDetailPage');
const VidSrcTvDetailPage = lazyNamed(() => import('./views/vidsrc/VidSrcTvDetailPage'), 'VidSrcTvDetailPage');
const VidSrcWatchPage = lazyNamed(() => import('./views/vidsrc/VidSrcWatchPage'), 'VidSrcWatchPage');
const VidSrcSearchPage = lazyNamed(() => import('./views/vidsrc/VidSrcSearchPage'), 'VidSrcSearchPage');
const SettingsPage = lazyNamed(() => import('./views/vidsrc/SettingsPage'), 'SettingsPage');
import { SettingsProvider } from './context/SettingsContext';

const RouteFallback = () => (
  <div className="min-h-screen bg-[var(--mb-bg-canvas)] text-[var(--mb-text-muted)] flex items-center justify-center p-6 text-sm">
    Loading Movbee...
  </div>
);

const ScrollToTop = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
  return null;
};

// Protected Route Guard
const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  const token = getToken();
  const fallbackRoute = isMovbeeDesktopApp() ? '/movies?server=2' : '/dashboard';
  if (!token) {
    const safeTarget = sanitizeRedirectPath(location.pathname, '');
    const loginUrl = safeTarget
      ? `/login?redirect=${encodeURIComponent(safeTarget)}`
      : '/login';
    return <Navigate to={loginUrl} state={{ from: safeTarget || fallbackRoute }} replace />;
  }
  return <>{children}</>;
};

// Movbee Team Route Guard — verifies internal Movbee Team privileges from /api/auth/me
const TeamRoute = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  const token = getToken();
  const [status, setStatus] = useState<'checking' | 'allowed' | 'denied'>('checking');

  useEffect(() => {
    if (!token) {
      setStatus('denied');
      return;
    }
    let cancelled = false;
    api
      .getCurrentUser()
      .then((me) => {
        if (cancelled) return;
        setAuthData(token, me.username, me.role, Boolean(me.isTeamMember));
        setStatus(isTeamMemberUser(me) ? 'allowed' : 'denied');
      })
      .catch(() => {
        if (!cancelled) setStatus('denied');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!token) {
    const safeTarget = sanitizeRedirectPath(location.pathname, '');
    const loginUrl = safeTarget
      ? `/login?redirect=${encodeURIComponent(safeTarget)}`
      : '/login';
    return <Navigate to={loginUrl} state={{ from: safeTarget || '/dashboard' }} replace />;
  }

  if (status === 'checking') {
    return (
      <div className="min-h-screen bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex items-center justify-center p-6">
        <p className="text-sm text-[var(--mb-text-muted)]">Verifying Movbee Team access...</p>
      </div>
    );
  }

  if (status === 'denied') {
    return (
      <div className="min-h-screen bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--mb-bg-surface)] border border-[var(--mb-border-default)] rounded-2xl p-6 text-center space-y-4 shadow-xl">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-[var(--mb-text-primary)]">Movbee Team Access Restricted</h1>
          <p className="text-sm text-[var(--mb-text-muted)]">
            This console is restricted to authorized Movbee Team members. Standard accounts manage rooms directly inside Watch Rooms.
          </p>
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-sm font-semibold transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

function App() {
  const isDesktop = isMovbeeDesktopApp();

  return (
    <ThemeModeProvider>
      <SettingsProvider>
      <MotionConfig reducedMotion="user">
        <MediaPlaybackProvider>
        <Router>
          <ScrollToTop />
          <DesktopDeepLinkHandler />
          <Suspense fallback={<RouteFallback />}>
            {isDesktop ? (
              <Routes>
                <Route path="/" element={<Navigate to="/movies?server=2" replace />} />
                <Route path="/login" element={<Login />} />
                <Route
                  path="/room/:code"
                  element={
                    <ProtectedRoute>
                      <Room />
                    </ProtectedRoute>
                  }
                />
                <Route path="/movies" element={<VidSrcHomePage />} />
                <Route path="/watch/movie/:id" element={<VidSrcWatchPage mode="movie" />} />
                <Route
                  path="/watch/tv/:id/:season/:episode"
                  element={<VidSrcWatchPage mode="tv" />}
                />
                <Route path="*" element={<Navigate to="/movies?server=2" replace />} />
              </Routes>
            ) : (
            <Routes>
            {/* Root opens Home workspace (redirects to Login when signed out) */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/welcome" element={<LandingPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify-email" element={<VerifyEmail />} />

            {/* Protected Application Routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/explore"
              element={
                <ProtectedRoute>
                  <ExplorePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/public-library"
              element={
                <ProtectedRoute>
                  <PublicDriveLibraryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/public-library/:collectionId"
              element={
                <ProtectedRoute>
                  <PublicCollectionDetailsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/recent"
              element={
                <ProtectedRoute>
                  <RecentlyAddedPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rooms"
              element={
                <ProtectedRoute>
                  <RoomsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/import-source"
              element={
                <ProtectedRoute>
                  <ImportSourcePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <TeamRoute>
                  <AdminDashboardPage />
                </TeamRoute>
              }
            />
            <Route
              path="/room/:code"
              element={
                <ProtectedRoute>
                  <Room />
                </ProtectedRoute>
              }
            />

            {/* VidSrc Online Movies & Streaming Catalog Routes */}
            <Route path="/movies" element={<VidSrcHomePage />} />
            <Route path="/movie/:id" element={<VidSrcMovieDetailPage />} />
            <Route path="/tv/:id" element={<VidSrcTvDetailPage />} />
            <Route path="/watch/movie/:id" element={<VidSrcWatchPage mode="movie" />} />
            <Route
              path="/watch/tv/:id/:season/:episode"
              element={<VidSrcWatchPage mode="tv" />}
            />
            <Route path="/search" element={<VidSrcSearchPage />} />
            <Route path="/settings" element={<SettingsPage />} />

            {/* Fallback Route */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
            )}
          </Suspense>
        </Router>
      </MediaPlaybackProvider>
    </MotionConfig>
    </SettingsProvider>
    </ThemeModeProvider>
  );
}

export default App;

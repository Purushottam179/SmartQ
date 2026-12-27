import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Radio,
  ShieldCheck,
  TicketPlus,
  Tv,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useSmartQ } from '../context/SmartQContext';
import { authService, ROLE_DISPLAY_META } from '../services/authService';
import { UserRole } from '../types';

export const LoginPage: React.FC = () => {
  const {
    loginWithCredentials,
    bootstrapInitialAdmin,
    setPublicGuestMode,
    openTokenTracker,
    setActiveTab,
    setIsTvFullScreen,
  } = useSmartQ();

  const [needsBootstrap, setNeedsBootstrap] = useState<boolean>(false);
  const [checkingBootstrap, setCheckingBootstrap] = useState<boolean>(true);

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void authService
      .getBootstrapStatus()
      .then((res) => {
        if (active) {
          setNeedsBootstrap(res.needsBootstrap);
        }
      })
      .catch(() => {
        // Keep standard login form visible if bootstrap probe unavailable
      })
      .finally(() => {
        if (active) setCheckingBootstrap(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (username.trim().length < 3 || !password) {
      setErrorMsg('Enter a valid username (min 3 characters) and password.');
      return;
    }
    setSubmitting(true);
    try {
      await loginWithCredentials(username.trim(), password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      setErrorMsg(
        'Password must be at least 8 characters and include both letters and numbers.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await bootstrapInitialAdmin({
        username: username.trim() || 'admin',
        fullName: fullName.trim() || 'SmartQ Super Admin',
        email: email.trim() || undefined,
        password,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bootstrap setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const rolesList: UserRole[] = ['super_admin', 'queue_manager', 'counter_operator'];

  return (
    <div className="min-h-screen bg-gradient-to-br from-navy-950 via-navy-900 to-slate-900 px-4 py-10 text-slate-900 flex flex-col justify-center">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: Brand, Role Access Matrix & Public Kiosk/Display Shortcuts */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-white backdrop-blur-md lg:col-span-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-lg shadow-sky-500/25">
                <Radio className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-extrabold tracking-tight">SmartQ</span>
                  <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300 ring-1 ring-sky-400/25">
                    Enterprise RBAC
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  IoT-Enabled Intelligent Queue Management System
                </p>
              </div>
            </div>

            <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-white">
              Role-Based Operations Access
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              All staff consoles, visitor directories, optimization controls, analytics, and IoT
              telemetry endpoints are protected by salted PBKDF2-SHA256 authentication and
              session-backed Bearer tokens.
            </p>

            <div className="mt-6 space-y-3">
              {rolesList.map((roleKey) => {
                const meta = ROLE_DISPLAY_META[roleKey];
                return (
                  <div
                    key={roleKey}
                    className="rounded-2xl border border-white/10 bg-white/[0.05] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <ShieldCheck className="h-3.5 w-3.5 text-sky-300" />
                        {meta.label}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                        {roleKey}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">{meta.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Public Self-Service Guest Links */}
          <div className="mt-6 border-t border-white/10 pt-5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Public Visitor &amp; Signage Portals (No Staff Login Required)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPublicGuestMode('kiosk')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
              >
                <TicketPlus className="h-3.5 w-3.5 text-sky-300" />
                Visitor Kiosk
              </button>
              <button
                type="button"
                onClick={() => openTokenTracker(undefined, true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
              >
                <BellRing className="h-3.5 w-3.5 text-emerald-300" />
                Track Token
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsTvFullScreen(true);
                  setActiveTab('display-board');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
              >
                <Tv className="h-3.5 w-3.5 text-amber-300" />
                Lobby TV Board
              </button>
            </div>
          </div>
        </div>

        {/* Right: Sign In or Initial Super Admin Setup Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-2xl lg:col-span-6 flex flex-col justify-center">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-sky-300">
                {needsBootstrap ? (
                  <UserPlus className="h-5 w-5" />
                ) : (
                  <Lock className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-navy-900">
                  {needsBootstrap
                    ? 'Initialize Super Admin Account'
                    : 'Staff Authentication'}
                </h2>
                <p className="text-xs text-slate-500">
                  {needsBootstrap
                    ? 'No staff accounts exist yet. Create your primary Super Admin login.'
                    : 'Sign in with your SmartQ operator, manager, or admin credentials.'}
                </p>
              </div>
            </div>
          </div>

          {checkingBootstrap ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Checking backend authentication status...
            </div>
          ) : (
            <form
              onSubmit={needsBootstrap ? handleBootstrap : handleLogin}
              className="mt-6 space-y-4"
            >
              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700">Username</label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={needsBootstrap ? 'e.g., admin' : 'Enter staff username'}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              {needsBootstrap && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., System Administrator"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@smartq.local"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700">Password</label>
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      needsBootstrap
                        ? 'Min 8 chars, letters + numbers'
                        : 'Enter your password'
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {needsBootstrap && (
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Confirm Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4 text-sky-300" />
                {submitting
                  ? 'Verifying...'
                  : needsBootstrap
                    ? 'Create Super Admin & Sign In'
                    : 'Sign In to SmartQ'}
              </button>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-[11px] text-slate-600">
                <div className="flex items-center gap-1.5 font-bold text-navy-900">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Zero Plain-Text Storage
                </div>
                <p className="mt-0.5 leading-relaxed">
                  Passwords are hashed using PBKDF2-HMAC-SHA256 (310,000 iterations + unique salt).
                  You can configure bootstrap accounts cleanly in{' '}
                  <code className="font-mono text-navy-900">backend/.env</code> or create staff
                  accounts inside <strong>Users &amp; Roles</strong> once signed in.
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

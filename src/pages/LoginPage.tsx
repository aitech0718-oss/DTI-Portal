import React, { useEffect, useState } from 'react';
import {
  ArrowRightCircle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { AppBrandLoader } from '../components/shared/AppBrandLoader';
import { validatePasswordStrength } from '../lib/exportUtils';
import { supabase } from '../lib/supabase';
import { requestPasswordReset, updateUserPassword } from '../services/portalService';

interface LoginPageProps {
  forcePasswordChange?: boolean;
}

export function LoginPage({ forcePasswordChange = false }: LoginPageProps) {
  const { session, setSession, login, logout, notify } = usePortal();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [showTempPwd, setShowTempPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'info' | 'success'; text: string } | null>(null);

  const [view, setView] = useState<'login' | 'first-login'>(
    forcePasswordChange ? 'first-login' : 'login'
  );
  const [currentTempPassword, setCurrentTempPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (forcePasswordChange || session?.user.must_change_password) {
      setView('first-login');
    } else {
      setView('login');
    }
  }, [forcePasswordChange, session?.user.must_change_password]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setFeedback({ tone: 'error', text: 'Please enter your login ID and password.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const sess = await login(identifier.trim(), password);
      if (sess.user.must_change_password) {
        setView('first-login');
        setFeedback({
          tone: 'info',
          text: 'Please replace your temporary password to activate your portal workspace.',
        });
      } else {
        notify(`Welcome back, ${sess.user.full_name}!`, 'success');
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Invalid login ID or password.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async () => {
    setFeedback(null);
    try {
      const msg = await requestPasswordReset(identifier);
      setFeedback({ tone: 'info', text: msg });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Enter your institutional email address first.',
      });
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    if (!currentTempPassword) {
      setFeedback({ tone: 'error', text: 'Please enter your current / temporary password.' });
      return;
    }
    if (newPassword === currentTempPassword) {
      setFeedback({ tone: 'error', text: 'New password must be different from your current / temporary password.' });
      return;
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      setFeedback({ tone: 'error', text: strengthErr });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ tone: 'error', text: 'Passwords do not match. Please re-enter.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: session.user.email,
        password: currentTempPassword,
      });
      if (verifyErr) {
        setFeedback({ tone: 'error', text: 'Current / temporary password is incorrect.' });
        setSubmitting(false);
        return;
      }
      const updated = await updateUserPassword(session, newPassword);
      setSession(updated);
      notify('Password updated successfully!', 'success');
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to update password.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#FCFAFD] text-on-surface flex flex-col justify-center gap-4 sm:gap-0 sm:justify-between px-4 py-4 sm:py-3">
      {/* Top Brand Header matching reference image */}
      <header className="w-full max-w-4xl mx-auto flex flex-col items-center gap-1.5 shrink-0">
        <div className="h-10 sm:h-12 flex items-center justify-center" aria-label="Official REC Logo Placeholder">
          <img
            src="/rec-logo.png"
            alt="Rajalakshmi Engineering College"
            className="h-full w-auto object-contain"
          />
        </div>

        <div className="w-full flex items-center gap-4">
          <div className="flex-1 h-px bg-gradient-to-r from-transparent via-[#D69A16]/60 to-[#D69A16]/80" />
          <div className="text-center px-2">
            <p className="font-headline text-[18px] sm:text-[21px] font-bold text-primary leading-tight">
              Design Thinking and Innovation
            </p>
          </div>
          <div className="flex-1 h-px bg-gradient-to-l from-transparent via-[#D69A16]/60 to-[#D69A16]/80" />
        </div>

        <p className="font-body text-[13px] text-on-surface-muted -mt-0.5">
          Subject Code: <span className="font-mono font-semibold text-on-surface">GE23627</span> • Academic Year 2026–2027
        </p>
      </header>

      {/* Centered Single White Card matching reference proportions */}
      <main className="sm:flex-1 flex items-center justify-center py-0 sm:py-4">
        <div className="w-full max-w-[460px] bg-surface border border-outline-subtle rounded-[22px] shadow-[0_10px_35px_-12px_rgba(49,0,72,0.12)] px-5 sm:px-8 py-5 sm:py-7">
          {view === 'login' ? (
            <div className="flex flex-col">
              <div className="text-center mb-4 sm:mb-5">
                <h1 className="font-headline text-[24px] sm:text-[26px] font-bold text-on-surface tracking-tight">
                  Sign in to your portal
                </h1>
                <p className="font-body text-[13px] text-on-surface-muted mt-1 leading-snug">
                  Enter your institutional email, roll number, or faculty ID and password.
                </p>
              </div>

              <form onSubmit={handleLogin} className="flex flex-col gap-3.5 sm:gap-4" noValidate>
                {submitting && <AppBrandLoader variant="auth" overlay />}
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-[13px] font-bold text-on-surface">
                    Email or Roll Number / Faculty ID
                  </span>
                  <div className="relative flex items-center">
                    <Mail className="w-4 h-4 text-on-surface-muted absolute left-3.5 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Enter your email, roll number or faculty ID"
                      className="w-full pl-10 pr-3.5 py-2.5 bg-surface border border-outline rounded-[10px] font-body text-[14px] text-on-surface placeholder:text-on-surface-muted/70 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors"
                    />
                  </div>
                </label>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="portal-password" className="font-label text-[13px] font-bold text-on-surface">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleForgot()}
                      className="font-label text-[12px] font-bold text-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-on-surface-muted absolute left-3.5 pointer-events-none" />
                    <input
                      id="portal-password"
                      type={showPwd ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-11 py-2.5 bg-surface border border-outline rounded-[10px] font-body text-[14px] text-on-surface placeholder:text-on-surface-muted/70 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((s) => !s)}
                      aria-label={showPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-3 text-on-surface-muted hover:text-primary transition-colors"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 px-1 text-on-surface-muted">
                  <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                  <p className="font-body text-[12px] leading-snug text-center flex-1">
                    Your workspace is assigned automatically based on your verified institutional role.
                  </p>
                </div>

                {feedback && (
                  <div
                    role="alert"
                    className={`px-3.5 py-2.5 rounded-[10px] font-body text-[13px] ${
                      feedback.tone === 'error'
                        ? 'bg-error-container text-on-error-container border border-error/20'
                        : 'bg-primary-container text-on-primary-container border border-primary/20'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-[10px] bg-primary text-on-primary font-label text-[14px] font-bold transition-colors hover:bg-on-primary-container disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing In...</span>
                    </>
                  ) : (
                    <>
                      <ArrowRightCircle className="w-4 h-4" />
                      <span>Sign In</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <KeyRound className="w-5 h-5" />
                </span>
                <div>
                  <h1 className="font-headline text-[20px] sm:text-[22px] font-bold text-primary leading-tight">
                    Set Your New Password
                  </h1>
                  <p className="font-body text-[13px] text-on-surface-muted mt-1 leading-snug">
                    First-login security requirement: replace your temporary password before continuing.
                  </p>
                </div>
              </div>

              <form onSubmit={handlePasswordUpdate} className="flex flex-col gap-4">
                {submitting && <AppBrandLoader variant="security" overlay />}
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-[13px] font-bold text-on-surface">Current / Temporary Password</span>
                  <div className="relative flex items-center">
                    <input
                      type={showTempPwd ? 'text' : 'password'}
                      required
                      value={currentTempPassword}
                      onChange={(e) => setCurrentTempPassword(e.target.value)}
                      placeholder="Enter temporary password"
                      className="w-full pl-3.5 pr-11 py-2.5 bg-surface border border-outline rounded-[12px] font-body text-[14px] focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempPwd((s) => !s)}
                      aria-label={showTempPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-3.5 text-on-surface-muted hover:text-primary"
                    >
                      {showTempPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-[13px] font-bold text-on-surface">New Password</span>
                  <div className="relative flex items-center">
                    <input
                      type={showNewPwd ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 chars, uppercase, number & symbol"
                      className="w-full pl-3.5 pr-11 py-2.5 bg-surface-canvas/70 border border-outline-subtle rounded-[12px] font-body text-[14px] focus:bg-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPwd((s) => !s)}
                      aria-label={showNewPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-3.5 text-on-surface-muted hover:text-primary"
                    >
                      {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-[13px] font-bold text-on-surface">Confirm Password</span>
                  <div className="relative flex items-center">
                    <input
                      type={showConfirmPwd ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      className="w-full pl-3.5 pr-11 py-2.5 bg-surface-canvas/70 border border-outline-subtle rounded-[12px] font-body text-[14px] focus:bg-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPwd((s) => !s)}
                      aria-label={showConfirmPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-3.5 text-on-surface-muted hover:text-primary"
                    >
                      {showConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                {feedback && (
                  <div
                    role="alert"
                    className={`px-3.5 py-2.5 rounded-[10px] font-body text-[13px] ${
                      feedback.tone === 'error'
                        ? 'bg-error-container text-on-error-container border border-error/20'
                        : 'bg-primary-container text-on-primary-container border border-primary/20'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary text-on-primary font-label text-[14px] font-bold hover:bg-on-primary-container disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>Save New Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="font-label text-[13px] text-on-surface-muted hover:text-primary"
                >
                  Sign out and return to login
                </button>
              </form>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Footer matching reference image */}
      <footer className="w-full max-w-4xl mx-auto flex flex-col items-center gap-1 shrink-0">
        <div className="w-full flex items-center gap-4">
          <div className="flex-1 h-px bg-gradient-to-r from-transparent via-[#D69A16]/50 to-[#D69A16]/70" />
          <p className="font-body text-[12px] text-primary whitespace-nowrap">
            Rajalakshmi Engineering College | GE23627 Project Portal
          </p>
          <div className="flex-1 h-px bg-gradient-to-l from-transparent via-[#D69A16]/50 to-[#D69A16]/70" />
        </div>
        <p className="font-body text-[11px] text-on-surface-muted">
          Powered by <span className="font-bold text-primary tracking-wide">ZENTRO NETWORKS</span>
        </p>
      </footer>
    </div>
  );
}

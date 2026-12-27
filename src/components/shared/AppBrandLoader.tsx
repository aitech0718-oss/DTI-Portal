import React from 'react';
import { BellRing, CheckCircle2, FileArchive, LockKeyhole, ShieldCheck, UploadCloud } from 'lucide-react';

export type LoaderVariant = 'boot' | 'auth' | 'security' | 'upload' | 'export' | 'push' | 'verify';

interface VariantConfig {
  title: string;
  subtitle: string;
  ringClass: string;
  glowClass: string;
  badgeIcon: React.ReactNode;
  badgeText: string;
}

const VARIANT_MAP: Record<LoaderVariant, VariantConfig> = {
  boot: {
    title: 'REC DTI Portal (GE23627)',
    subtitle: 'Synchronizing workspace, schedules & live records...',
    ringClass: 'from-primary via-accent to-primary animate-[spin_2.6s_linear_infinite]',
    glowClass: 'shadow-[0_0_32px_rgba(106,28,143,0.22)]',
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5 text-primary" />,
    badgeText: 'Portal Sync',
  },
  auth: {
    title: 'Verifying Credentials',
    subtitle: 'Authenticating institutional ID & encrypted session...',
    ringClass: 'from-primary via-secondary to-accent animate-[spin_1.8s_linear_infinite]',
    glowClass: 'shadow-[0_0_34px_rgba(106,28,143,0.28)]',
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5 text-primary" />,
    badgeText: 'Identity Check',
  },
  security: {
    title: 'Updating Security Policy',
    subtitle: 'Applying new password & refreshing session token...',
    ringClass: 'from-success via-primary to-accent animate-[spin_2s_linear_infinite]',
    glowClass: 'shadow-[0_0_32px_rgba(22,163,74,0.24)]',
    badgeIcon: <LockKeyhole className="w-3.5 h-3.5 text-success" />,
    badgeText: 'Security Lock',
  },
  upload: {
    title: 'Uploading & Verifying PDF',
    subtitle: 'Transferring signed review sheet to secure storage...',
    ringClass: 'from-primary via-accent to-success animate-[spin_1.6s_linear_infinite]',
    glowClass: 'shadow-[0_0_30px_rgba(214,154,22,0.26)]',
    badgeIcon: <UploadCloud className="w-3.5 h-3.5 text-primary" />,
    badgeText: 'Document Upload',
  },
  export: {
    title: 'Packaging Documents',
    subtitle: 'Verifying storage files & generating export bundle...',
    ringClass: 'from-accent via-primary to-accent animate-[spin_2s_linear_infinite]',
    glowClass: 'shadow-[0_0_30px_rgba(214,154,22,0.25)]',
    badgeIcon: <FileArchive className="w-3.5 h-3.5 text-accent-dark" />,
    badgeText: 'Export Builder',
  },
  push: {
    title: 'Connecting Push Channel',
    subtitle: 'Registering background web push with Supabase...',
    ringClass: 'from-primary via-secondary to-primary animate-[spin_1.5s_linear_infinite]',
    glowClass: 'shadow-[0_0_32px_rgba(106,28,143,0.26)]',
    badgeIcon: <BellRing className="w-3.5 h-3.5 text-primary" />,
    badgeText: 'Web Push',
  },
  verify: {
    title: 'Verifying Submission',
    subtitle: 'Recording verification status & audit timestamp...',
    ringClass: 'from-success via-accent to-primary animate-[spin_1.8s_linear_infinite]',
    glowClass: 'shadow-[0_0_32px_rgba(22,163,74,0.25)]',
    badgeIcon: <CheckCircle2 className="w-3.5 h-3.5 text-success" />,
    badgeText: 'Verification',
  },
};

interface AppBrandLoaderProps {
  variant?: LoaderVariant;
  title?: string;
  subtitle?: string;
  fullscreen?: boolean;
  overlay?: boolean;
}

export function AppBrandLoader({
  variant = 'boot',
  title,
  subtitle,
  fullscreen = false,
  overlay = false,
}: AppBrandLoaderProps) {
  const cfg = VARIANT_MAP[variant];

  const core = (
    <div className="flex flex-col items-center justify-center gap-4 text-center px-6 py-8">
      <div className="relative flex items-center justify-center">
        {/* Outer pulsing halo */}
        <div
          className={`absolute -inset-3 rounded-[32px] bg-gradient-to-tr ${cfg.ringClass} opacity-25 blur-md`}
        />
        {/* Rotating gradient boundary ring */}
        <div
          className={`relative w-24 h-24 rounded-[26px] p-[3.5px] bg-gradient-to-tr ${cfg.ringClass} ${cfg.glowClass}`}
        >
          {/* Counter-rotating inner container so logo stays upright */}
          <div className="w-full h-full rounded-[22px] bg-white flex items-center justify-center overflow-hidden animate-[spin_2.6s_linear_infinite_reverse] border border-white/80">
            <img
              src="/dti-app-logo.jpg"
              alt="DTI Portal App Logo"
              className="w-[84%] h-[84%] object-contain animate-pulse"
            />
          </div>
        </div>
        {/* Contextual corner badge */}
        <div className="absolute -bottom-2 -right-2 px-2 py-1 rounded-full bg-white border border-outline-subtle shadow-sm flex items-center gap-1">
          {cfg.badgeIcon}
          <span className="font-label text-[10px] font-bold text-on-surface">{cfg.badgeText}</span>
        </div>
      </div>

      <div className="max-w-xs">
        <p className="font-headline text-title-md text-primary font-bold">
          {title ?? cfg.title}
        </p>
        <p className="font-body text-[12px] text-on-surface-muted mt-1 leading-relaxed">
          {subtitle ?? cfg.subtitle}
        </p>
      </div>
    </div>
  );

  if (overlay) {
    return (
      <div className="fixed inset-0 z-50 bg-surface-canvas/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white border border-outline-subtle rounded-3xl shadow-xl max-w-sm w-full">
          {core}
        </div>
      </div>
    );
  }

  if (fullscreen) {
    return (
      <div className="min-h-screen bg-surface-canvas flex items-center justify-center p-4">
        {core}
      </div>
    );
  }

  return core;
}

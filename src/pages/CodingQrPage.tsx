// The coding-profile QR (Vertex, /coding-qr): a large QR code for the student form
// (/coding-usernames), for faculty and trainers to put on the classroom screen. Students scan
// it, confirm their email with a code, and add their LeetCode, GeeksforGeeks, HackerRank,
// Codeforces, CodeChef and GitHub usernames; the nightly sync then picks them up.

import { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Check, Copy, Download, ExternalLink, Maximize2, Minimize2 } from 'lucide-react';

import { PLATFORMS } from '@/lib/coding-profiles/platforms';
import { PlatformLogo } from '@/components/profile/PlatformLogo';
import { cn } from '@/lib/utils';

const FORM_PATH = '/coding-usernames';

const STEPS = [
  'Scan this code with your phone camera.',
  'Enter your email and the code we send you.',
  'Add your coding usernames and save.',
];

export default function CodingQrPage() {
  const formUrl = `${window.location.origin}${FORM_PATH}`;
  const stage = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [copied, setCopied] = useState(false);

  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setFull(false);
      } else {
        await stage.current?.requestFullscreen();
        setFull(true);
        document.addEventListener(
          'fullscreenchange',
          () => setFull(Boolean(document.fullscreenElement)),
          { once: true }
        );
      }
    } catch {
      // Full screen not allowed here: the page itself is large enough to show.
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(formUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is printed on the page.
    }
  };

  const download = () => {
    const canvas = stage.current?.querySelector('canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'vertex-coding-profiles-qr.png';
    link.click();
  };

  const button =
    'inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Coding Profile QR</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Show this on the classroom screen. Students scan it and add their coding usernames;
            Vertex starts tracking their practice from the next nightly sync.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={toggleFull} className={button}>
            <Maximize2 className="size-4" aria-hidden />
            Full Screen
          </button>
          <button type="button" onClick={download} className={button}>
            <Download className="size-4" aria-hidden />
            Download QR
          </button>
          <button type="button" onClick={copy} className={button}>
            {copied ? (
              <Check className="size-4 text-emerald-600" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )}
            {copied ? 'Copied' : 'Copy Link'}
          </button>
          <a href={FORM_PATH} target="_blank" rel="noreferrer" className={button}>
            <ExternalLink className="size-4" aria-hidden />
            Open the Form
          </a>
        </div>
      </div>

      {/* Always light, also in dark mode and full screen: a QR code scans best dark on white. */}
      <div
        ref={stage}
        className={cn(
          'relative flex flex-col items-center justify-center gap-6 overflow-hidden rounded-3xl bg-white p-8 text-center text-[#0f172a] shadow-card ring-1 ring-[#e2e8f0] sm:p-12',
          full && 'rounded-none p-12'
        )}
      >
        {full && (
          <button
            type="button"
            onClick={toggleFull}
            className="absolute top-5 right-5 inline-flex items-center gap-2 rounded-xl border border-[#e2e8f0] bg-white px-3 py-2 text-sm font-semibold text-[#334155]"
          >
            <Minimize2 className="size-4" aria-hidden />
            Exit Full Screen
          </button>
        )}
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-2 bg-gradient-to-r from-[#1e3a6e] via-[#3b5ea8] to-[#f59e0b]"
        />
        <img
          src="/sunstone-logo.png"
          alt="Sunstone PRIME"
          width={886}
          height={115}
          className="h-7 w-auto"
        />
        <div>
          <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Add Your Coding Profiles
          </p>
          <p className="mt-2 text-base text-[#475569] sm:text-lg">
            LeetCode, GeeksforGeeks, HackerRank, Codeforces, CodeChef and GitHub
          </p>
        </div>

        <div className="rounded-3xl bg-white p-4 shadow-[0_20px_60px_-25px_rgb(15_23_42/0.45)] ring-1 ring-[#e2e8f0]">
          <QRCodeCanvas
            value={formUrl}
            size={full ? 520 : 320}
            level="M"
            marginSize={2}
            fgColor="#0f172a"
            bgColor="#ffffff"
            title="Coding profiles form"
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {PLATFORMS.map((platform) => (
            <span
              key={platform.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e8f0] px-3 py-1 text-sm font-medium text-[#334155]"
            >
              <PlatformLogo platform={platform.id} className="size-4" onLight />
              {platform.name}
            </span>
          ))}
        </div>

        <ol className="grid w-full max-w-3xl gap-3 text-left sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li
              key={step}
              className="flex items-start gap-3 rounded-2xl bg-[#f8fafc] p-4 ring-1 ring-[#e2e8f0]"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#1e3a6e] text-sm font-bold text-white">
                {index + 1}
              </span>
              <span className="text-sm font-medium text-[#334155] sm:text-base">{step}</span>
            </li>
          ))}
        </ol>

        <p className="text-sm text-[#64748b]">
          Or open{' '}
          <span className="font-semibold text-[#1e3a6e]">
            {formUrl.replace(/^https?:\/\//, '')}
          </span>
        </p>
      </div>
    </div>
  );
}

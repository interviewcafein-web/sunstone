import type { IconType } from 'react-icons';
import {
  SiCodechef,
  SiCodeforces,
  SiGeeksforgeeks,
  SiGithub,
  SiHackerrank,
  SiLeetcode,
} from 'react-icons/si';

import type { PlatformId } from '@/lib/coding-profiles/types';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

// Each platform's own brand colour. HackerRank's current green (#00EA64) is too light to
// read on white, so this uses its darker long-standing green.
const LOGOS: Record<PlatformId, { Icon: IconType; color: string }> = {
  leetcode: { Icon: SiLeetcode, color: '#FFA116' },
  geeksforgeeks: { Icon: SiGeeksforgeeks, color: '#2F8D46' },
  hackerrank: { Icon: SiHackerrank, color: '#1BA94C' },
  codeforces: { Icon: SiCodeforces, color: '#1F8ACB' },
  codechef: { Icon: SiCodechef, color: '#5B4638' },
  github: { Icon: SiGithub, color: '#181717' },
};

// GitHub's near-black and CodeChef's dark brown vanish on the dark theme; lighten them there.
const DARK_COLORS: Partial<Record<PlatformId, string>> = {
  github: '#f0f6fc',
  codechef: '#c9a27e',
};

/** Decorative: always rendered next to the platform's name. */
export function PlatformLogo({
  platform,
  className,
  onLight = false,
}: {
  platform: PlatformId;
  className?: string;
  /** Always on a white background (the QR page), so the dark-theme colours do not apply. */
  onLight?: boolean;
}) {
  const theme = useTheme();
  const { Icon, color } = LOGOS[platform];
  const shown = (theme === 'dark' && !onLight && DARK_COLORS[platform]) || color;
  return <Icon aria-hidden color={shown} className={cn('size-4 shrink-0', className)} />;
}

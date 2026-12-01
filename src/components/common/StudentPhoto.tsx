// A student's picture: their own photo from a coding platform or GitHub when they have one,
// otherwise an illustrated face (DiceBear "Notionists", drawn in the browser). The face is
// picked from the username, so a student keeps the same face everywhere, and nothing about the
// student is sent anywhere to draw it.

import { useMemo, useState } from 'react';
import { createAvatar } from '@dicebear/core';
import * as notionists from '@dicebear/notionists';

import { cn } from '@/lib/utils';

const BACKGROUNDS = [
  'dbeafe',
  'fde68a',
  'bbf7d0',
  'fbcfe8',
  'ddd6fe',
  'fed7aa',
  'a5f3fc',
  'e2e8f0',
];

const faces = new Map<string, string>();

/** The illustrated face for a username, as a data URI (cached). */
export function faceFor(seed: string): string {
  let face = faces.get(seed);
  if (!face) {
    face = createAvatar(notionists, {
      seed,
      size: 96,
      backgroundColor: BACKGROUNDS,
      backgroundType: ['solid'],
    }).toDataUri();
    faces.set(seed, face);
  }
  return face;
}

/** GitHub photos already checked: true when it is GitHub's generated pattern, not a photo. */
const patterns = new Map<string, boolean>();
const fromGithub = (url?: string | null) =>
  Boolean(url && url.startsWith('https://avatars.githubusercontent.com/'));

/**
 * GitHub gives people without a photo a generated pattern: two flat colours on a 5×5 grid. A
 * photo has many colours, so a picture with only a few is taken to be the pattern.
 */
function isPattern(image: HTMLImageElement): boolean {
  try {
    const size = 24;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return false;
    // Nearest-pixel sampling: no blended colours at the pattern's block edges.
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    const colours = new Set<number>();
    for (let index = 0; index < data.length; index += 4) {
      // Colours rounded to 16 levels a channel, so smoothing at the edges does not count.
      colours.add(
        ((data[index] >> 4) << 8) | ((data[index + 1] >> 4) << 4) | (data[index + 2] >> 4)
      );
      if (colours.size > 6) return false;
    }
    return true;
  } catch {
    return false; // could not read the picture: keep it
  }
}

export function StudentPhoto({
  name,
  slug,
  photo,
  className,
}: {
  name: string;
  /** Username: the seed for the illustrated face. */
  slug: string;
  photo?: string | null;
  className?: string;
}) {
  // A photo that fails to load (renamed account, removed picture), or GitHub's generated
  // pattern, falls back to the face.
  const [failed, setFailed] = useState(() => Boolean(photo && patterns.get(photo)));
  const face = useMemo(() => faceFor(slug || name), [slug, name]);
  const src = photo && !failed ? photo : face;
  const github = src === photo && fromGithub(photo);
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      // GitHub allows its pictures to be read, so the pattern check can look at the pixels.
      crossOrigin={github ? 'anonymous' : undefined}
      // #16 Fades in once loaded (globals.css: photo-fade), never popping in half drawn.
      ref={(image) => {
        if (image?.complete) image.dataset.loaded = '1';
      }}
      onLoad={(event) => {
        event.currentTarget.dataset.loaded = '1';
        if (!github || !photo) return;
        const known = patterns.get(photo);
        const pattern = known ?? isPattern(event.currentTarget);
        patterns.set(photo, pattern);
        if (pattern) setFailed(true);
      }}
      onError={() => setFailed(true)}
      title={name}
      className={cn(
        'photo-fade inline-block size-10 shrink-0 rounded-full bg-slate-100 object-cover ring-1 ring-slate-200',
        className
      )}
    />
  );
}

// #2 Blur-in text reveal ("focus pull"): a heading's words come into focus one after another,
// 40ms apart, once the intro has gone. After the first entrance of the session, a short fade
// (globals.css: blur-word). Screen readers get the text whole.

import { Fragment } from 'react';

export function BlurText({ text, className }: { text: string; className?: string }) {
  const words = text.split(/(\s+)/).filter(Boolean);
  let index = 0;
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.map((word, position) =>
          /^\s+$/.test(word) ? (
            <Fragment key={position}> </Fragment>
          ) : (
            <span
              key={position}
              className="blur-word"
              style={{ '--i': index++ } as React.CSSProperties}
            >
              {word}
            </span>
          )
        )}
      </span>
    </span>
  );
}

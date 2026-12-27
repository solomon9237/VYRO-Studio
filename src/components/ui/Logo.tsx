import { useId } from 'react';

export function Logo({ size = 28 }: { size?: number }) {
  // Each logo needs its own: a gradient inside a hidden logo cannot colour a visible one.
  const gold = useId();
  return (
    <svg viewBox="190 230 645 564" width={size} height={size} role="img" aria-label="VYRO Studio" className="logo shrink-0">
      <defs>
        <radialGradient id={gold} gradientUnits="userSpaceOnUse" cx="528" cy="490" r="300">
          <stop offset="0" stopColor="#f6ecb4" />
          <stop offset="1" stopColor="#c8a066" />
        </radialGradient>
      </defs>
      <path fill={`url(#${gold})`} fillRule="evenodd" d="M205 245H331L556 635 772 261 757 245H819L512 778ZM261 278H312L537 668 512 712ZM382 245H443L428 261 512 405 604 245H730L556 548ZM531 437 623 278H673L556 482Z" />
    </svg>
  );
}

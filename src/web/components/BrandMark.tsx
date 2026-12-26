import React from 'react';

interface BrandMarkProps {
  size?: number;
}

/**
 * Bespoke minimalist geometric SVG scan-frame mark:
 * Four Swiss registration crop brackets, a razor-thin scan baseline,
 * and a single Archival Vermilion seal registration dot.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 24 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect
      x="1"
      y="1"
      width="26"
      height="26"
      rx="3"
      stroke="currentColor"
      strokeOpacity="0.16"
      strokeWidth="1"
    />
    <path
      d="M6.5 10.5V6.5H10.5M21.5 10.5V6.5H17.5M6.5 17.5V21.5H10.5M21.5 17.5V21.5H17.5"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="square"
    />
    <line
      x1="5.5"
      y1="14"
      x2="22.5"
      y2="14"
      stroke="#DC2626"
      strokeWidth="1.5"
    />
    <circle cx="19" cy="18.25" r="1.6" fill="#DC2626" />
  </svg>
);

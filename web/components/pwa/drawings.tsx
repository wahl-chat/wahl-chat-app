// Step drawings of the install guide, converted from the design canvas
// ("PWA" page of the wahl.chat Feed design). Each is a cropped, simplified
// view of the browser's own screen, 144×88, with the thing to tap ringed in
// red. They show the browser as it looks, light, in either colour mode.
// Labels come from `pwa.ui`, so they follow the page's language.

import type { UiLabel, VisualId } from '@/lib/pwa/guides';
import { type JSX, useId } from 'react';

export type DrawingProps = {
  /** The browser's own word for a label, in the page's language. */
  l: (key: UiLabel) => string;
  className?: string;
};

/**
 * German labels run longer, and wider, than the English the drawings were
 * made with; the font shrinks with the label so it stays inside its button
 * or row.
 */
function fit(size: number, english: string, label: string): number {
  const ratio = english.length / label.length;
  if (ratio >= 1.15) return size;
  return size * Math.max(0.5, Math.min(1, ratio * 0.92));
}

/** Clip path ids must be unique on the page and valid inside url(#…). */
function useSvgId(): string {
  return `pwa${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

function Ios26SafariToolbar({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect x="12" y="6" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="15" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="24" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="33" width="110" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="42" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect
          x="-30"
          y="51"
          width="130"
          height="30"
          rx="15"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <g fill="none" stroke="#8E8E93" strokeWidth="1.2">
          <rect x="26.5" y="64.5" width="7" height="5.5" rx="1.2" />
          <path d="M28 64.5 V62.8 A2 2 0 0 1 32 62.8 V64.5" />
        </g>
        <text
          x="38"
          y="69"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <circle cx="122" cy="65" r="14" fill="#FFFFFF" stroke="#D1D1D6" />
        <circle cx="117" cy="65" r="1.6" fill="#1C1C1E" />
        <circle cx="122" cy="65" r="1.6" fill="#1C1C1E" />
        <circle cx="127" cy="65" r="1.6" fill="#1C1C1E" />
        <circle
          cx="122"
          cy="65"
          r="18"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosSafariPageMenu({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect
          x="6"
          y="-6"
          width="160"
          height="100"
          rx="16"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="22"
          y="19"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(10, 'Share', l('share'))}
        >
          {l('share')}
        </text>
        <g
          transform="translate(118 15) scale(1.0)"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-3 -2 H-5 V7 H5 V-2 H3" />
          <path d="M0 3 V-8" />
          <path d="M-3 -5 L0 -8 L3 -5" />
        </g>
        <path d="M14 29 H144" stroke="#E5E5EA" />
        <text
          x="22"
          y="45"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(10, 'Add to Bookmarks', l('addToBookmarks'))}
        >
          {l('addToBookmarks')}
        </text>
        <path
          d="M114 35 v10 l4 -3 l4 3 v-10 z"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.4"
        />
        <path d="M14 55 H144" stroke="#E5E5EA" />
        <text
          x="22"
          y="71"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(10, 'Add to Favorites', l('addToFavorites'))}
        >
          {l('addToFavorites')}
        </text>
        <path
          transform="translate(118 67)"
          d="M0 -5.5 L1.6 -1.8 L5.5 -1.5 L2.5 1.1 L3.4 5 L0 2.9 L-3.4 5 L-2.5 1.1 L-5.5 -1.5 L-1.6 -1.8 Z"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect
          x="12"
          y="3"
          width="126"
          height="22"
          rx="7"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosShareViewMore({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect x="0" y="0" width="144" height="88" fill="#F2F2F7" />
        <circle cx="-4" cy="34" r="15" fill="#FFFFFF" />
        <circle cx="38" cy="34" r="15" fill="#FFFFFF" />
        <circle cx="80" cy="34" r="15" fill="#FFFFFF" />
        <text
          x="38"
          y="62"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#8E8E93"
          textAnchor="middle"
          fontSize={fit(8, 'Copy', l('copy'))}
        >
          {l('copy')}
        </text>
        <text
          x="80"
          y="62"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#8E8E93"
          textAnchor="middle"
          fontSize={fit(8, 'Markup', l('markup'))}
        >
          {l('markup')}
        </text>
        <circle cx="118" cy="34" r="15" fill="#FFFFFF" />
        <path
          d="M113 32 l5 5 l5 -5"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x="118"
          y="62"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="middle"
          fontSize={fit(8, 'View More', l('viewMore'))}
        >
          {l('viewMore')}
        </text>
        <circle
          cx="118"
          cy="34"
          r="18"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosShareAddHome({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect x="8" y="-8" width="128" height="104" rx="12" fill="#FFFFFF" />
        <text
          x="20"
          y="16"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(10, 'Find on Page', l('findOnPage'))}
        >
          {l('findOnPage')}
        </text>
        <circle
          cx="122"
          cy="12"
          r="5"
          fill="none"
          stroke="#8E8E93"
          strokeWidth="1.4"
        />
        <path d="M16 30 H136" stroke="#E5E5EA" />
        <text
          x="20"
          y="46"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'Add to Home Screen', l('addToHomeScreen'))}
        >
          {l('addToHomeScreen')}
        </text>
        <g fill="none" stroke="#1C1C1E" strokeWidth="1.5" strokeLinecap="round">
          <rect x="120" y="36" width="12" height="12" rx="3" />
          <path d="M126 39 V45 M123 42 H129" />
        </g>
        <path d="M16 60 H136" stroke="#E5E5EA" />
        <text
          x="20"
          y="76"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(10, 'Markup', l('markup'))}
        >
          {l('markup')}
        </text>
        <rect
          x="12"
          y="31"
          width="124"
          height="28"
          rx="7"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosAddWebApp({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect x="0" y="0" width="144" height="88" fill="#F2F2F7" />
        <circle cx="14" cy="16" r="8" fill="#E5E5EA" />
        <path
          d="M11.5 13.5 l5 5 m0 -5 l-5 5"
          stroke="#3A3A3C"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <text
          x="64"
          y="19"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="middle"
          fontSize={fit(7.5, 'Add to Home Screen', l('addToHomeScreen'))}
        >
          {l('addToHomeScreen')}
        </text>
        <rect x="106" y="6" width="30" height="20" rx="10" fill="#0A84FF" />
        <text
          x="121"
          y="19.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(9, 'Add', l('add'))}
        >
          {l('add')}
        </text>
        <rect
          x="102"
          y="2"
          width="38"
          height="28"
          rx="14"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect x="8" y="34" width="128" height="48" rx="10" fill="#FFFFFF" />
        <rect
          x="14"
          y="38"
          width="16"
          height="16"
          rx="3.68"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="16.240000000000002"
          y="40.24"
          width="11.52"
          height="11.52"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <text
          x="38"
          y="50"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="9.5"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <path d="M14 58.5 H136" stroke="#E5E5EA" />
        <text
          x="14"
          y="73"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9, 'Open as Web App', l('openAsWebApp'))}
        >
          {l('openAsWebApp')}
        </text>
        <rect x="108" y="63" width="22" height="13" rx="6.5" fill="#34C759" />
        <circle cx="123.5" cy="69.5" r="5.3" fill="#fff" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosSafariTabsShare({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect x="12" y="6" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="15" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="24" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="33" width="110" height="4" rx="2" fill="#ECECEE" />
        <rect x="0" y="44" width="144" height="44" fill="#F9F9F9" />
        <path d="M0 44.5 H144" stroke="#D1D1D6" />
        <path
          d="M14 60 l-5 5 l5 5"
          fill="none"
          stroke="#0A84FF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M40 60 l5 5 l-5 5"
          fill="none"
          stroke="#C7C7CC"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <g
          transform="translate(72 65) scale(1.0)"
          fill="none"
          stroke="#0A84FF"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-3 -2 H-5 V7 H5 V-2 H3" />
          <path d="M0 3 V-8" />
          <path d="M-3 -5 L0 -8 L3 -5" />
        </g>
        <circle
          cx="72"
          cy="64"
          r="14"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <path
          d="M98 59 q5 -2 7 1 q2 -3 7 -1 v11 q-5 -2 -7 1 q-2 -3 -7 -1 z"
          fill="none"
          stroke="#0A84FF"
          strokeWidth="1.4"
        />
        <g fill="none" stroke="#0A84FF" strokeWidth="1.5">
          <rect x="127" y="62" width="9" height="9" rx="2" />
          <path d="M124 68 V61 Q124 59 126 59 H133" />
        </g>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function Ios27SafariToolbar({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect x="12" y="6" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="15" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="24" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="33" width="110" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="42" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect
          x="8"
          y="50"
          width="160"
          height="30"
          rx="15"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <path
          d="M21 61 H31"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M21 65 H31"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M21 69 H31"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle
          cx="26"
          cy="65"
          r="13"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <g fill="none" stroke="#8E8E93" strokeWidth="1.2">
          <rect x="46.5" y="64.5" width="7" height="5.5" rx="1.2" />
          <path d="M48 64.5 V62.8 A2 2 0 0 1 52 62.8 V64.5" />
        </g>
        <text
          x="58"
          y="69"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosChromeShare({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="46" fill="#F9F9F9" />
        <path d="M0 46.5 H144" stroke="#D1D1D6" />
        <rect x="-24" y="9" width="160" height="28" rx="14" fill="#EDEDF0" />
        <text
          x="8"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <g
          transform="translate(120 23) scale(1.0)"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-3 -2 H-5 V7 H5 V-2 H3" />
          <path d="M0 3 V-8" />
          <path d="M-3 -5 L0 -8 L3 -5" />
        </g>
        <circle
          cx="120"
          cy="22"
          r="13"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect x="12" y="54" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="63" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="72" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="81" width="110" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosAdd({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F2F2F7" />
        <rect x="0" y="0" width="144" height="88" fill="#F2F2F7" />
        <circle cx="14" cy="16" r="8" fill="#E5E5EA" />
        <path
          d="M11.5 13.5 l5 5 m0 -5 l-5 5"
          stroke="#3A3A3C"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <text
          x="64"
          y="19"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="middle"
          fontSize={fit(7.5, 'Add to Home Screen', l('addToHomeScreen'))}
        >
          {l('addToHomeScreen')}
        </text>
        <rect x="106" y="6" width="30" height="20" rx="10" fill="#0A84FF" />
        <text
          x="121"
          y="19.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(9, 'Add', l('add'))}
        >
          {l('add')}
        </text>
        <rect
          x="102"
          y="2"
          width="38"
          height="28"
          rx="14"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect x="8" y="34" width="128" height="24" rx="10" fill="#FFFFFF" />
        <rect
          x="14"
          y="38"
          width="16"
          height="16"
          rx="3.68"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="16.240000000000002"
          y="40.24"
          width="11.52"
          height="11.52"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <text
          x="38"
          y="50"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="9.5"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function IosFirefoxShare({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="46" fill="#F9F9F9" />
        <path d="M0 46.5 H144" stroke="#D1D1D6" />
        <rect x="-24" y="9" width="160" height="28" rx="14" fill="#EDEDF0" />
        <g fill="none" stroke="#8E8E93" strokeWidth="1.2">
          <rect x="10.5" y="22.5" width="7" height="5.5" rx="1.2" />
          <path d="M12 22.5 V20.8 A2 2 0 0 1 16 20.8 V22.5" />
        </g>
        <text
          x="22"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <g
          transform="translate(120 23) scale(1.0)"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-3 -2 H-5 V7 H5 V-2 H3" />
          <path d="M0 3 V-8" />
          <path d="M-3 -5 L0 -8 L3 -5" />
        </g>
        <circle
          cx="120"
          cy="22"
          r="13"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect x="12" y="54" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="63" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="72" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="81" width="110" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function InAppMenu({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="40" fill="#FFFFFF" />
        <path d="M0 40.5 H144" stroke="#D1D1D6" />
        <path
          d="M10 15 l9 9 m0 -9 l-9 9"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <text
          x="72"
          y="18"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="9.5"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="middle"
        >
          wahl.chat
        </text>
        <text
          x="72"
          y="30"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="7.5"
          fontWeight="400"
          fill="#8E8E93"
          textAnchor="middle"
        >
          wahl.chat
        </text>
        <circle cx="121" cy="20" r="1.6" fill="#1C1C1E" />
        <circle cx="126" cy="20" r="1.6" fill="#1C1C1E" />
        <circle cx="131" cy="20" r="1.6" fill="#1C1C1E" />
        <circle
          cx="126"
          cy="20"
          r="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect x="12" y="48" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="57" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="66" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="75" width="110" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="84" width="96" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function InAppOpenBrowser({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="88" fill="rgba(0,0,0,0.25)" />
        <rect x="12" y="6" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="15" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="0" y="22" width="144" height="80" rx="14" fill="#FFFFFF" />
        <rect x="62" y="27" width="20" height="3" rx="1.5" fill="#D1D1D6" />
        <text
          x="14"
          y="50"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(
            9.5,
            'Open in external browser',
            l('openInExternalBrowser'),
          )}
        >
          {l('openInExternalBrowser')}
        </text>
        <path d="M14 60 H144" stroke="#E5E5EA" />
        <text
          x="14"
          y="78"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(9.5, 'Copy link', l('copyLink'))}
        >
          {l('copyLink')}
        </text>
        <rect
          x="8"
          y="35"
          width="128"
          height="24"
          rx="7"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function AndroidInstallDialog({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="rgba(0,0,0,0.3)" />
        <rect x="0" y="16" width="144" height="90" rx="16" fill="#FFFFFF" />
        <rect
          x="12"
          y="28"
          width="22"
          height="22"
          rx="5.0600000000000005"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="15.08"
          y="31.08"
          width="15.84"
          height="15.84"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <text
          x="42"
          y="38"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <text
          x="42"
          y="49"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="8"
          fontWeight="500"
          fill="#5F6368"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <rect x="82" y="62" width="50" height="20" rx="10" fill="#1A73E8" />
        <text
          x="107"
          y="75.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(9, 'Install', l('install'))}
        >
          {l('install')}
        </text>
        <rect
          x="78"
          y="58"
          width="58"
          height="28"
          rx="14"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <text
          x="56"
          y="75.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1A73E8"
          textAnchor="middle"
          fontSize={fit(9, 'Cancel', l('cancel'))}
        >
          {l('cancel')}
        </text>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function AndroidChromeToolbar({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="46" fill="#FFFFFF" />
        <rect x="-20" y="9" width="104" height="28" rx="14" fill="#EEF0F4" />
        <g fill="none" stroke="#8E8E93" strokeWidth="1.2">
          <rect x="0.5" y="22.5" width="7" height="5.5" rx="1.2" />
          <path d="M2 22.5 V20.8 A2 2 0 0 1 6 20.8 V22.5" />
        </g>
        <text
          x="12"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <rect
          x="94"
          y="16"
          width="14"
          height="14"
          rx="3"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.5"
        />
        <text
          x="101"
          y="26.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="8"
          fontWeight="700"
          fill="#1C1C1E"
          textAnchor="middle"
        >
          3
        </text>
        <circle cx="128" cy="18" r="1.6" fill="#1C1C1E" />
        <circle cx="128" cy="23" r="1.6" fill="#1C1C1E" />
        <circle cx="128" cy="28" r="1.6" fill="#1C1C1E" />
        <circle
          cx="128"
          cy="23"
          r="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect x="12" y="54" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="63" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="72" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="81" width="110" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function AndroidChromeMenu({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#F1F3F4" />
        <rect
          x="6"
          y="-10"
          width="146"
          height="110"
          rx="12"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="18"
          y="16"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="400"
          fill="#5F6368"
          textAnchor="start"
          fontSize={fit(9.5, 'Bookmarks', l('bookmarks'))}
        >
          {l('bookmarks')}
        </text>
        <text
          x="18"
          y="38"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'Add to Home screen', l('addToHomeScreenAndroid'))}
        >
          {l('addToHomeScreenAndroid')}
        </text>
        <rect
          x="10"
          y="24"
          width="128"
          height="22"
          rx="6"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <text
          x="18"
          y="60"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="400"
          fill="#5F6368"
          textAnchor="start"
          fontSize={fit(9.5, 'Desktop site', l('desktopSite'))}
        >
          {l('desktopSite')}
        </text>
        <text
          x="18"
          y="82"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="400"
          fill="#5F6368"
          textAnchor="start"
          fontSize={fit(9.5, 'Settings', l('settings'))}
        >
          {l('settings')}
        </text>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function AndroidInstallChoice({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="rgba(0,0,0,0.3)" />
        <rect x="8" y="8" width="128" height="88" rx="16" fill="#FFFFFF" />
        <text
          x="18"
          y="23"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'Add to Home screen', l('addToHomeScreenAndroid'))}
        >
          {l('addToHomeScreenAndroid')}
        </text>
        <circle
          cx="24"
          cy="38"
          r="5.5"
          fill="none"
          stroke="#1A73E8"
          strokeWidth="1.5"
        />
        <circle cx="24" cy="38" r="2.5" fill="#1A73E8" />
        <text
          x="36"
          y="41.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'Install', l('install'))}
        >
          {l('install')}
        </text>
        <circle
          cx="24"
          cy="55"
          r="5.5"
          fill="none"
          stroke="#5F6368"
          strokeWidth="1.5"
        />
        <text
          x="36"
          y="58.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#5F6368"
          textAnchor="start"
          fontSize={fit(9.5, 'Create shortcut', l('createShortcut'))}
        >
          {l('createShortcut')}
        </text>
        <rect x="92" y="64" width="36" height="16" rx="8" fill="#1A73E8" />
        <text
          x="110"
          y="75"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(8.5, 'Install', l('install'))}
        >
          {l('install')}
        </text>
        <rect
          x="89"
          y="61"
          width="42"
          height="22"
          rx="11"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect
          x="14"
          y="29"
          width="60"
          height="18"
          rx="6"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function FirefoxAndroidToolbar({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="12" y="6" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="15" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="24" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="33" width="110" height="4" rx="2" fill="#ECECEE" />
        <rect x="0" y="44" width="144" height="44" fill="#FFFFFF" />
        <path d="M0 44.5 H144" stroke="#D1D1D6" />
        <rect x="-30" y="52" width="130" height="28" rx="14" fill="#F0F0F4" />
        <g fill="none" stroke="#8E8E93" strokeWidth="1.2">
          <rect x="2.5" y="65.5" width="7" height="5.5" rx="1.2" />
          <path d="M4 65.5 V63.8 A2 2 0 0 1 8 63.8 V65.5" />
        </g>
        <text
          x="14"
          y="70"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <circle cx="124" cy="61" r="1.6" fill="#1C1C1E" />
        <circle cx="124" cy="66" r="1.6" fill="#1C1C1E" />
        <circle cx="124" cy="71" r="1.6" fill="#1C1C1E" />
        <circle
          cx="124"
          cy="66"
          r="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function FirefoxAndroidMenu({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="88" rx="0" fill="#FFFFFF" />
        <text
          x="14"
          y="14"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#5B5B66"
          textAnchor="start"
          fontSize={fit(9.5, 'Find in page', l('findInPage'))}
        >
          {l('findInPage')}
        </text>
        <text
          x="14"
          y="35"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#5B5B66"
          textAnchor="start"
          fontSize={fit(9.5, 'Desktop site', l('desktopSite'))}
        >
          {l('desktopSite')}
        </text>
        <text
          x="14"
          y="56"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#5B5B66"
          textAnchor="start"
          fontSize={fit(9.5, 'Extensions', l('extensions'))}
        >
          {l('extensions')}
        </text>
        <text
          x="14"
          y="77"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'More', l('more'))}
        >
          {l('more')}
        </text>
        <path
          d="M124 70 l5 5 l5 -5"
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <rect
          x="6"
          y="62"
          width="132"
          height="22"
          rx="6"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function FirefoxAndroidMore({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#FFFFFF" />
        <text
          x="14"
          y="18"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#5B5B66"
          textAnchor="start"
          fontSize={fit(9.5, 'Add to shortcuts', l('addToShortcuts'))}
        >
          {l('addToShortcuts')}
        </text>
        <text
          x="14"
          y="44"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'Add to Home screen', l('addToHomeScreenAndroid'))}
        >
          {l('addToHomeScreenAndroid')}
        </text>
        <text
          x="14"
          y="70"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#5B5B66"
          textAnchor="start"
          fontSize={fit(9.5, 'Save to collection', l('saveToCollection'))}
        >
          {l('saveToCollection')}
        </text>
        <rect
          x="6"
          y="30"
          width="132"
          height="22"
          rx="6"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function FirefoxAndroidAdd({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="rgba(0,0,0,0.3)" />
        <rect x="8" y="6" width="128" height="90" rx="16" fill="#FFFFFF" />
        <text
          x="18"
          y="24"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'Add to Home screen', l('addToHomeScreenAndroid'))}
        >
          {l('addToHomeScreenAndroid')}
        </text>
        <rect
          x="18"
          y="32"
          width="18"
          height="18"
          rx="4.140000000000001"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="20.52"
          y="34.52"
          width="12.959999999999999"
          height="12.959999999999999"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <text
          x="42"
          y="45"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="9"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <text
          x="44"
          y="76"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#5F6368"
          textAnchor="end"
          fontSize={fit(8, 'Cancel', l('cancel'))}
        >
          {l('cancel')}
        </text>
        <text
          x="128"
          y="76"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1A73E8"
          textAnchor="end"
          fontSize={fit(8, 'Add automatically', l('addAutomatically'))}
        >
          {l('addAutomatically')}
        </text>
        <rect
          x="54"
          y="64"
          width="82"
          height="18"
          rx="9"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function SamsungInstallIcon({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="46" fill="#FFFFFF" />
        <rect x="-20" y="9" width="150" height="28" rx="14" fill="#F1F1F1" />
        <g fill="none" stroke="#8E8E93" strokeWidth="1.2">
          <rect x="0.5" y="22.5" width="7" height="5.5" rx="1.2" />
          <path d="M2 22.5 V20.8 A2 2 0 0 1 6 20.8 V22.5" />
        </g>
        <text
          x="12"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <g
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M112 17 V25 M108.5 21.5 L112 25 L115.5 21.5" />
          <path d="M106 29 H118" />
        </g>
        <circle
          cx="112"
          cy="23"
          r="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect x="12" y="54" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="63" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="72" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="81" width="110" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function DesktopChromeInstallIcon({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="46" fill="#F1F3F4" />
        <rect
          x="-40"
          y="10"
          width="178"
          height="26"
          rx="13"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="-2"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <g
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M91 18 H105 V27 H91 Z" />
          <path d="M95 30 H101" />
          <path d="M98 20 V24.5 M95.5 22.5 L98 24.5 L100.5 22.5" />
        </g>
        <circle
          cx="98"
          cy="23"
          r="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <path
          transform="translate(122 23)"
          d="M0 -5.5 L1.6 -1.8 L5.5 -1.5 L2.5 1.1 L3.4 5 L0 2.9 L-3.4 5 L-2.5 1.1 L-5.5 -1.5 L-1.6 -1.8 Z"
          fill="none"
          stroke="#8E8E93"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="12" y="54" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="63" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="72" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="81" width="110" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function DesktopChromeInstallDialog({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#F1F3F4" />
        <rect
          x="6"
          y="6"
          width="132"
          height="80"
          rx="10"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="16"
          y="24"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(10, 'Install app', l('installApp'))}
        >
          {l('installApp')}
        </text>
        <rect
          x="16"
          y="32"
          width="18"
          height="18"
          rx="4.140000000000001"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="18.52"
          y="34.52"
          width="12.959999999999999"
          height="12.959999999999999"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <text
          x="40"
          y="45"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="9"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <rect x="88" y="60" width="42" height="18" rx="9" fill="#0B57D0" />
        <text
          x="109"
          y="72.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(8.5, 'Install', l('install'))}
        >
          {l('install')}
        </text>
        <rect
          x="85"
          y="57"
          width="48"
          height="24"
          rx="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <text
          x="64"
          y="72.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#0B57D0"
          textAnchor="middle"
          fontSize={fit(8.5, 'Cancel', l('cancel'))}
        >
          {l('cancel')}
        </text>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function DesktopEdgeAppAvailable({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="46" fill="#F1F3F4" />
        <rect
          x="-40"
          y="10"
          width="178"
          height="26"
          rx="13"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="-2"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <g fill="none" stroke="#1C1C1E" strokeWidth="1.4">
          <rect x="92" y="17" width="5" height="5" rx="1" />
          <rect x="99" y="17" width="5" height="5" rx="1" />
          <rect x="92" y="24" width="5" height="5" rx="1" />
          <path d="M101.5 24 V29 M99 26.5 H104" strokeLinecap="round" />
        </g>
        <circle
          cx="98"
          cy="23"
          r="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <path
          transform="translate(122 23)"
          d="M0 -5.5 L1.6 -1.8 L5.5 -1.5 L2.5 1.1 L3.4 5 L0 2.9 L-3.4 5 L-2.5 1.1 L-5.5 -1.5 L-1.6 -1.8 Z"
          fill="none"
          stroke="#8E8E93"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="12" y="54" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="63" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="72" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="81" width="110" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function DesktopEdgeInstallDialog({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#F7F7F7" />
        <rect
          x="6"
          y="6"
          width="132"
          height="80"
          rx="8"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="16"
          y="24"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(10, 'Install wahl.chat', l('installWahlChat'))}
        >
          {l('installWahlChat')}
        </text>
        <rect
          x="16"
          y="32"
          width="16"
          height="16"
          rx="3.68"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="18.240000000000002"
          y="34.24"
          width="11.52"
          height="11.52"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <text
          x="38"
          y="43"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="8.5"
          fontWeight="500"
          fill="#616161"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <rect x="16" y="54" width="9" height="9" rx="2" fill="#0F6CBD" />
        <path
          d="M18 58.5 l2 2 l3.5 -3.5"
          fill="none"
          stroke="#fff"
          strokeWidth="1.3"
        />
        <text
          x="29"
          y="62"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#424242"
          textAnchor="start"
          fontSize={fit(8, 'Pin to Start', l('pinToStart'))}
        >
          {l('pinToStart')}
        </text>
        <rect x="88" y="66" width="42" height="16" rx="4" fill="#0F6CBD" />
        <text
          x="109"
          y="77.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(8.5, 'Install', l('install'))}
        >
          {l('install')}
        </text>
        <rect
          x="85"
          y="63"
          width="48"
          height="22"
          rx="6"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function WindowsFirefoxWebApps({ className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect x="0" y="0" width="144" height="46" fill="#F0F0F4" />
        <rect
          x="-40"
          y="10"
          width="178"
          height="26"
          rx="13"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="-2"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <g fill="none" stroke="#1C1C1E" strokeWidth="1.4" strokeLinecap="round">
          <rect x="91" y="18" width="12" height="10" rx="2" />
          <path d="M91 21 H103" />
          <path d="M104 24 V30 M101 27 H107" />
        </g>
        <circle
          cx="98"
          cy="23"
          r="12"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <path
          transform="translate(122 23)"
          d="M0 -5.5 L1.6 -1.8 L5.5 -1.5 L2.5 1.1 L3.4 5 L0 2.9 L-3.4 5 L-2.5 1.1 L-5.5 -1.5 L-1.6 -1.8 Z"
          fill="none"
          stroke="#8E8E93"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="12" y="54" width="96" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="63" width="120" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="72" width="80" height="4" rx="2" fill="#ECECEE" />
        <rect x="12" y="81" width="110" height="4" rx="2" fill="#ECECEE" />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function WindowsFirefoxPin({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#E9EEF5" />
        <rect
          x="8"
          y="8"
          width="128"
          height="72"
          rx="8"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <rect
          x="16"
          y="16"
          width="16"
          height="16"
          rx="3.68"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="18.240000000000002"
          y="18.240000000000002"
          width="11.52"
          height="11.52"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <text
          x="38"
          y="27"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9.5, 'Pin to taskbar?', l('pinToTaskbar'))}
        >
          {l('pinToTaskbar')}
        </text>
        <text
          x="38"
          y="39"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="8"
          fontWeight="500"
          fill="#616161"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <rect x="16" y="52" width="52" height="18" rx="4" fill="#0F6CBD" />
        <text
          x="42"
          y="64.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(8.5, 'Yes', l('yes'))}
        >
          {l('yes')}
        </text>
        <rect
          x="13"
          y="49"
          width="58"
          height="24"
          rx="6"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect
          x="76"
          y="52"
          width="52"
          height="18"
          rx="4"
          fill="#F3F3F3"
          stroke="#D1D1D6"
        />
        <text
          x="102"
          y="64.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="middle"
          fontSize={fit(8.5, 'No', l('no'))}
        >
          {l('no')}
        </text>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function MacSafariFileMenu({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="18" fill="#ECECEC" />
        <text
          x="10"
          y="13"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="10"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        />
        <path
          d="M13 5.5 c-2 0 -3 2 -3 3.5 c0 2.5 2 4.5 3 4.5 c1 0 1 -.4 2 -.4 c1 0 1 .4 2 .4 c1 0 3 -2 3 -4.5 c0 -1.5 -1 -3.5 -3 -3.5 c-1 0 -1.5 .5 -2 .5 c-.5 0 -1 -.5 -2 -.5z"
          fill="#1C1C1E"
        />
        <text
          x="28"
          y="13"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="9"
          fontWeight="700"
          fill="#1C1C1E"
          textAnchor="start"
        >
          Safari
        </text>
        <rect x="58" y="2" width="28" height="14" rx="4" fill="#0A64D6" />
        <text
          x="72"
          y="12.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(9, 'File', l('file'))}
        >
          {l('file')}
        </text>
        <text
          x="94"
          y="13"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(9, 'Edit', l('edit'))}
        >
          {l('edit')}
        </text>
        <rect
          x="54"
          y="18"
          width="104"
          height="80"
          rx="6"
          fill="#F6F6F6"
          stroke="#D1D1D6"
        />
        <text
          x="64"
          y="34"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(8.5, 'New Window', l('newWindow'))}
        >
          {l('newWindow')}
        </text>
        <text
          x="64"
          y="50"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(8.5, 'Close Tab', l('closeTab'))}
        >
          {l('closeTab')}
        </text>
        <text
          x="64"
          y="66"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#3A3A3C"
          textAnchor="start"
          fontSize={fit(8.5, 'Share', l('share'))}
        >
          {l('share')}
        </text>
        <text
          x="64"
          y="82"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#1C1C1E"
          textAnchor="start"
          fontSize={fit(8.5, 'Add to Dock\u2026', l('addToDockMenu'))}
        >
          {l('addToDockMenu')}
        </text>
        <rect
          x="58"
          y="71"
          width="90"
          height="16"
          rx="4"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

function MacSafariAddDialog({ l, className }: DrawingProps) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 144 88" className={className} aria-hidden>
      <defs>
        <clipPath id={`${id}-0`}>
          <rect width="144" height="88" rx="10" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-0)`}>
        <rect width="144" height="88" fill="#FFFFFF" />
        <rect width="144" height="88" fill="#ECECEC" />
        <rect
          x="8"
          y="6"
          width="128"
          height="80"
          rx="10"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="72"
          y="22"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="700"
          fill="#1C1C1E"
          textAnchor="middle"
          fontSize={fit(9.5, 'Add to Dock', l('addToDock'))}
        >
          {l('addToDock')}
        </text>
        <rect
          x="18"
          y="30"
          width="18"
          height="18"
          rx="4.140000000000001"
          fill="#FFFFFF"
          stroke="#D4D4D8"
          strokeWidth="0.8"
        />
        <svg
          x="20.52"
          y="32.52"
          width="12.959999999999999"
          height="12.959999999999999"
          viewBox="0 0 700 700"
        >
          <path
            d="M1.0 349.0A349.0 349.0 0 1 1 699.0 349.0A349.0 349.0 0 1 1 1.0 349.0Z M177.34 425.87A189.0 189.0 0 1 1 264.20 517.40L134.0 554.0Z"
            fill="#000"
            fillRule="evenodd"
          />
          <path
            transform="translate(222.4 247.3) scale(1.1324)"
            d="M87.4401 192.071L0.115967 104.747L37.92 66.9429L87.4401 116.436L203.809 0.0672607L241.64 37.8713L87.4401 192.071Z"
            fill="#ED3833"
          />
        </svg>
        <rect
          x="42"
          y="31"
          width="86"
          height="16"
          rx="4"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="46"
          y="42.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontSize="8.5"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="start"
        >
          wahl.chat
        </text>
        <rect x="92" y="62" width="36" height="16" rx="5" fill="#0A64D6" />
        <text
          x="110"
          y="73.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="600"
          fill="#fff"
          textAnchor="middle"
          fontSize={fit(8.5, 'Add', l('add'))}
        >
          {l('add')}
        </text>
        <rect
          x="89"
          y="59"
          width="42"
          height="22"
          rx="7"
          fill="none"
          stroke="#E53935"
          strokeWidth="2"
        />
        <rect
          x="48"
          y="62"
          width="38"
          height="16"
          rx="5"
          fill="#FFFFFF"
          stroke="#D1D1D6"
        />
        <text
          x="67"
          y="73.5"
          fontFamily="-apple-system, 'SF Pro Text', Inter, Roboto, 'Segoe UI', sans-serif"
          fontWeight="500"
          fill="#1C1C1E"
          textAnchor="middle"
          fontSize={fit(8.5, 'Cancel', l('cancel'))}
        >
          {l('cancel')}
        </text>
      </g>
      <rect
        x="0.5"
        y="0.5"
        width="143"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#E4E4E7"
      />
    </svg>
  );
}

/** Every step drawing, by its id in guides.ts. */
export const DRAWINGS: Record<VisualId, (props: DrawingProps) => JSX.Element> =
  {
    'ios26-safari-toolbar': Ios26SafariToolbar,
    'ios-safari-page-menu': IosSafariPageMenu,
    'ios-share-view-more': IosShareViewMore,
    'ios-share-add-home': IosShareAddHome,
    'ios-add-web-app': IosAddWebApp,
    'ios-safari-tabs-share': IosSafariTabsShare,
    'ios27-safari-toolbar': Ios27SafariToolbar,
    'ios-chrome-share': IosChromeShare,
    'ios-add': IosAdd,
    'ios-firefox-share': IosFirefoxShare,
    'in-app-menu': InAppMenu,
    'in-app-open-browser': InAppOpenBrowser,
    'android-install-dialog': AndroidInstallDialog,
    'android-chrome-toolbar': AndroidChromeToolbar,
    'android-chrome-menu': AndroidChromeMenu,
    'android-install-choice': AndroidInstallChoice,
    'firefox-android-toolbar': FirefoxAndroidToolbar,
    'firefox-android-menu': FirefoxAndroidMenu,
    'firefox-android-more': FirefoxAndroidMore,
    'firefox-android-add': FirefoxAndroidAdd,
    'samsung-install-icon': SamsungInstallIcon,
    'desktop-chrome-install-icon': DesktopChromeInstallIcon,
    'desktop-chrome-install-dialog': DesktopChromeInstallDialog,
    'desktop-edge-app-available': DesktopEdgeAppAvailable,
    'desktop-edge-install-dialog': DesktopEdgeInstallDialog,
    'windows-firefox-web-apps': WindowsFirefoxWebApps,
    'windows-firefox-pin': WindowsFirefoxPin,
    'mac-safari-file-menu': MacSafariFileMenu,
    'mac-safari-add-dialog': MacSafariAddDialog,
  };

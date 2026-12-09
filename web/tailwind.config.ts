import typography from '@tailwindcss/typography';
import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

/** A colour stored as RGB channels in globals.css, with opacity support. */
const rgb = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: ['class'],
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    // Class names that the game picks per party or per state.
    './lib/stimmts/**/*.ts',
  ],
  theme: {
    extend: {
      height: {
        'chat-header': 'var(--chat-header-height)',
        header: 'var(--header-height)',
        footer: 'var(--footer-height)',
      },
      minHeight: {
        'chat-header': 'var(--chat-header-height)',
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        'chat-input': 'hsl(var(--chat-input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
        // Stimmt's? (see globals.css). Vote colours live on seats and dots,
        // party colours only on bands and logo tiles, the tally tones only on
        // the player's Wahlperiode.
        'brand-red': rgb('brand-red'),
        seat: {
          yes: rgb('stimmts-seat-yes'),
          no: rgb('stimmts-seat-no'),
          abstain: rgb('stimmts-seat-abstain'),
          'absent-ring': rgb('stimmts-seat-absent-ring'),
          unaffiliated: rgb('stimmts-seat-unaffiliated'),
          pending: rgb('stimmts-seat-pending'),
        },
        tally: {
          low: rgb('tally-low'),
          mid: rgb('tally-mid'),
          top: rgb('tally-top'),
        },
        result: {
          correct: rgb('result-correct'),
          wrong: rgb('result-wrong'),
        },
        party: {
          linke: rgb('party-linke'),
          spd: rgb('party-spd'),
          gruene: rgb('party-gruene'),
          cdu: rgb('party-cdu'),
          afd: rgb('party-afd'),
        },
        paper: {
          DEFAULT: rgb('paper'),
          ink: rgb('paper-ink'),
          muted: rgb('paper-muted'),
          rule: rgb('paper-rule'),
        },
      },
      fontFamily: {
        // Set on the game's root by lib/stimmts/fonts.ts; the fallbacks keep
        // the metrics close when the variables are missing.
        display: ['var(--font-stimmts-display)', 'Arial', 'sans-serif'],
        document: [
          'var(--font-stimmts-document)',
          '"Times New Roman"',
          'Times',
          'serif',
        ],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'typing-dot': {
          '0%, 60%, 100%': { transform: 'translateY(0)' },
          '30%': { transform: 'translateY(-4px)' },
        },
        // Stimmt's? (components/stimmts): screen changes, the waiting card's
        // ripple and hint, the cast into the urn, the reveal and the stamp.
        'stimmts-screen': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'none' },
        },
        // Starts near full strength: a dark ring at half opacity on the light
        // page is only a faint grey.
        'stimmts-pulse': {
          '0%': { opacity: '0.9', transform: 'scale(1)' },
          '100%': { opacity: '0', transform: 'scale(1.07)' },
        },
        'stimmts-hint': {
          '0%': { opacity: '0', transform: 'translateY(6px) scale(0.92)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        'stimmts-tap': {
          '0%, 100%': { transform: 'translateY(0) scale(1)' },
          '45%': { transform: 'translateY(-4px) scale(1)' },
          '60%': { transform: 'translateY(1px) scale(0.9)' },
        },
        // The touch hint's finger: a downward stroke, toward the urn, that
        // fades and starts over.
        'stimmts-drag': {
          '0%': { opacity: '0', transform: 'translateY(-6px)' },
          '25%': { opacity: '1' },
          '70%': { opacity: '1', transform: 'translateY(6px)' },
          '100%': { opacity: '0', transform: 'translateY(8px)' },
        },
        // The waiting card, on a touch screen, slips toward the urn now and
        // then and springs back: it can be moved, and which way.
        'stimmts-nudge': {
          '0%, 70%, 100%': { transform: 'none' },
          '80%': { transform: 'translateY(12px)' },
        },
        // Casting after the drag, in two moves. The finish carries the card
        // from where the finger let go (--0x … --0shadow) to its landing on
        // the slot (--dx, --drop, --s), measured at release. Then it sinks
        // by its own shrunken height (--sink) while the clip hides what has
        // passed the slot line. Every transform lists the same functions, so
        // the browser interpolates them one by one instead of as matrices.
        'stimmts-finish': {
          from: {
            transform:
              'translate(var(--0x, 0px), var(--0y, 0px)) rotate(var(--0tilt, 0deg)) scale(var(--0scale, 1))',
            boxShadow:
              '0 calc(var(--0shadow, 0) * 14px) calc(var(--0shadow, 0) * 28px) rgb(0 0 0 / calc(var(--0shadow, 0) * 0.22))',
          },
          to: {
            transform:
              'translate(var(--dx, 0px), var(--drop, 200px)) rotate(0deg) scale(var(--s, 0.2))',
            boxShadow: '0 0 0 rgb(0 0 0 / 0)',
          },
        },
        'stimmts-sink': {
          from: {
            transform:
              'translate(var(--dx, 0px), var(--drop, 200px)) rotate(0deg) scale(var(--s, 0.2))',
            clipPath: 'inset(0 0 0 0)',
          },
          to: {
            transform:
              'translate(var(--dx, 0px), calc(var(--drop, 200px) + var(--sink, 30px))) rotate(0deg) scale(var(--s, 0.2))',
            clipPath: 'inset(0 0 100% 0)',
          },
        },
        'stimmts-fall': {
          '0%': { transform: 'translateY(var(--fall, -100px))' },
          '78%': { transform: 'translateY(0)' },
          '88%': { transform: 'translateY(-4px)' },
          '100%': { transform: 'translateY(0)' },
        },
        // The urn as the card drops in: a slight squash from its floor.
        'stimmts-squash': {
          '0%, 100%': { transform: 'scaleY(1)' },
          '35%': { transform: 'scaleY(0.96)' },
        },
        'stimmts-flip': {
          from: { opacity: '0', transform: 'rotateX(90deg) scale(0.9)' },
          to: { opacity: '1', transform: 'none' },
        },
        'stimmts-stamp': {
          from: { opacity: '0', transform: 'rotate(-6deg) scale(1.8)' },
          to: { opacity: '1', transform: 'rotate(-6deg) scale(1)' },
        },
        // The chat card's cursor while an answer streams: on, then off.
        'stimmts-blink': {
          '0%, 49%': { opacity: '1' },
          '50%, 100%': { opacity: '0' },
        },
        // The menu entry the first time it opens after a finished game: a
        // soft ring and wash that swell and fade.
        'stimmts-entry-glow': {
          '0%, 100%': {
            boxShadow:
              '0 0 0 0 color-mix(in srgb, var(--daily-yes) 0%, transparent)',
            backgroundColor: 'transparent',
          },
          '50%': {
            boxShadow:
              '0 0 0 4px color-mix(in srgb, var(--daily-yes) 35%, transparent)',
            backgroundColor:
              'color-mix(in srgb, var(--daily-yes) 12%, transparent)',
          },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'typing-dot': 'typing-dot 1.4s ease-in-out infinite',
        'stimmts-screen': 'stimmts-screen 0.25s ease both',
        'stimmts-pulse': 'stimmts-pulse 1.8s ease-out 1s infinite',
        'stimmts-hint': 'stimmts-hint 0.36s ease 0.9s both',
        'stimmts-tap': 'stimmts-tap 1.1s ease-in-out infinite',
        'stimmts-drag': 'stimmts-drag 1.2s ease-out infinite',
        'stimmts-nudge': 'stimmts-nudge 3s ease-in-out 1.5s infinite',
        // The finish eases out, as a hand lets go. The sink must run
        // linearly: its transform and clip only stay in step that way.
        'stimmts-finish':
          'stimmts-finish var(--finish-ms, 300ms) cubic-bezier(0.2, 0, 0, 1) forwards',
        'stimmts-sink': 'stimmts-sink 0.25s linear forwards',
        'stimmts-fall': 'stimmts-fall 0.6s cubic-bezier(0.55, 0, 1, 0.45) both',
        'stimmts-squash': 'stimmts-squash 0.4s ease-out',
        'stimmts-flip':
          'stimmts-flip 0.35s cubic-bezier(0.2, 1.4, 0.4, 1) both',
        'stimmts-stamp':
          'stimmts-stamp 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) 0.25s both',
        'stimmts-blink': 'stimmts-blink 1s step-end infinite',
        'stimmts-entry-glow': 'stimmts-entry-glow 0.9s ease-in-out 3',
      },
    },
  },
  plugins: [animate, typography],
} satisfies Config;

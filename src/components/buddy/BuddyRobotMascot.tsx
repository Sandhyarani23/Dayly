import { motion } from 'framer-motion';
import type { BuddyExpression, BuddyThemePreset } from '../../types';

interface BuddyRobotMascotProps {
  expression: BuddyExpression;
  size?: number;
  themePreset?: BuddyThemePreset;
  floating?: boolean;
  className?: string;
}

export function BuddyRobotMascot({
  expression,
  size = 56,
  themePreset = 'pastel',
  floating = true,
  className = '',
}: BuddyRobotMascotProps) {
  const palette =
    themePreset === 'cream'
      ? {
          shellLight: '#FFFDF8',
          shellMid: '#F5ECE0',
          shellShade: '#DECDBB',
          accent: '#B08968',
          accentSoft: '#EADBC8',
          visor: '#2D2420',
          eye: '#FFE8B6',
          cheek: '#F5B8A8',
        }
      : themePreset === 'match-theme'
        ? {
            shellLight: '#FFFFFF',
            shellMid: '#F4F1F8',
            shellShade: '#CFC6DE',
            accent: 'var(--solis-accent, #7C63A8)',
            accentSoft: 'var(--solis-nav-active, #ECE6F6)',
            visor: '#211B2E',
            eye: '#D8C7FF',
            cheek: '#F2B8C6',
          }
        : {
            shellLight: '#FFFDFB',
            shellMid: '#F2EBF9',
            shellShade: '#C9B8E2',
            accent: '#8B72BE',
            accentSoft: '#E9DFF6',
            visor: '#261C3B',
            eye: '#E5D6FF',
            cheek: '#F5B8CE',
          };

  const uid = `buddy-${themePreset}-${size}`;

  return (
    <motion.div
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      animate={
        floating
          ? {
              y: [0, -4, 0],
              rotate:
                expression === 'thinking'
                  ? [-2, 3, -2]
                  : expression === 'happy'
                    ? [0, -3, 3, 0]
                    : [0, 0.8, 0, -0.8, 0],
            }
          : undefined
      }
      transition={{
        duration: expression === 'thinking' ? 2.2 : expression === 'happy' ? 1.4 : 3.4,
        repeat: Infinity,
        ease: 'easeInOut',
      }}
    >
      {/* Soft ambient aura when listening or speaking */}
      {(expression === 'listening' || expression === 'speaking') && (
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{
            background:
              expression === 'listening'
                ? 'radial-gradient(circle, rgba(139,114,190,0.45) 0%, rgba(139,114,190,0) 72%)'
                : 'radial-gradient(circle, rgba(190,152,235,0.5) 0%, rgba(190,152,235,0) 72%)',
          }}
          animate={{ scale: [0.95, 1.28, 0.95], opacity: [0.6, 0.95, 0.6] }}
          transition={{ duration: expression === 'speaking' ? 0.9 : 1.5, repeat: Infinity }}
        />
      )}

      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 drop-shadow-[0_6px_14px_rgba(75,46,131,0.22)]"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`${uid}-head`} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor={palette.shellLight} />
            <stop offset="65%" stopColor={palette.shellMid} />
            <stop offset="100%" stopColor={palette.shellShade} />
          </radialGradient>
          <linearGradient id={`${uid}-visor`} x1="18" y1="26" x2="62" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B2D59" />
            <stop offset="100%" stopColor={palette.visor} />
          </linearGradient>
        </defs>

        {/* Ground shadow */}
        <ellipse cx="40" cy="72" rx="18" ry="4" fill="rgba(46,31,71,0.12)" />

        {/* Antenna */}
        <path d="M40 16V9" stroke={palette.shellShade} strokeWidth="3" strokeLinecap="round" />
        <motion.circle
          cx="40"
          cy="7"
          r="4.2"
          fill={palette.accent}
          animate={
            expression === 'thinking' || expression === 'listening'
              ? { scale: [1, 1.28, 1], opacity: [0.85, 1, 0.85] }
              : { scale: [1, 1.08, 1] }
          }
          transition={{ duration: 1.4, repeat: Infinity }}
        />
        <circle cx="38.5" cy="5.7" r="1.3" fill="rgba(255,255,255,0.75)" />

        {/* Cute ear pods */}
        <rect x="8" y="33" width="8" height="16" rx="4" fill={palette.accent} />
        <rect x="64" y="33" width="8" height="16" rx="4" fill={palette.accent} />
        <rect x="10" y="36" width="2.5" height="6" rx="1.2" fill="rgba(255,255,255,0.45)" />
        <rect x="66" y="36" width="2.5" height="6" rx="1.2" fill="rgba(255,255,255,0.45)" />

        {/* Little floating scarf/body pill */}
        <rect x="27" y="57" width="26" height="11" rx="5.5" fill={`url(#${uid}-head)`} stroke={palette.accentSoft} strokeWidth="1.5" />
        <circle cx="40" cy="62.5" r="2.6" fill={palette.accent} opacity="0.85" />

        {/* Main 3D rounded head */}
        <rect
          x="14"
          y="16"
          width="52"
          height="44"
          rx="20"
          fill={`url(#${uid}-head)`}
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="1.8"
        />

        {/* Glossy forehead highlight */}
        <ellipse cx="31" cy="22" rx="9" ry="2.8" fill="rgba(255,255,255,0.75)" transform="rotate(-8 31 22)" />

        {/* Screen visor */}
        <rect x="20" y="26" width="40" height="26" rx="11" fill={`url(#${uid}-visor)`} />
        <path
          d="M25 30C30 27.8 42 27.5 49 29.5"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Soft blush cheeks */}
        <ellipse cx="26.5" cy="44.5" rx="3.4" ry="1.9" fill={palette.cheek} opacity={expression === 'happy' ? 0.65 : 0.38} />
        <ellipse cx="53.5" cy="44.5" rx="3.4" ry="1.9" fill={palette.cheek} opacity={expression === 'happy' ? 0.65 : 0.38} />

        {/* Eyes by expression */}
        {expression === 'happy' ? (
          <>
            <path d="M27.5 39C29 35.8 33 35.8 34.5 39" stroke={palette.eye} strokeWidth="2.8" strokeLinecap="round" />
            <path d="M45.5 39C47 35.8 51 35.8 52.5 39" stroke={palette.eye} strokeWidth="2.8" strokeLinecap="round" />
            <path d="M36 44C38 46.8 42 46.8 44 44" stroke={palette.eye} strokeWidth="2.2" strokeLinecap="round" />
          </>
        ) : expression === 'thinking' ? (
          <>
            <motion.circle
              cx="31"
              cy="38.5"
              r="2.6"
              fill={palette.eye}
              animate={{ opacity: [0.4, 1, 0.4], y: [0, -1.5, 0] }}
              transition={{ duration: 1, repeat: Infinity, delay: 0 }}
            />
            <motion.circle
              cx="40"
              cy="38.5"
              r="2.6"
              fill={palette.eye}
              animate={{ opacity: [0.4, 1, 0.4], y: [0, -1.5, 0] }}
              transition={{ duration: 1, repeat: Infinity, delay: 0.2 }}
            />
            <motion.circle
              cx="49"
              cy="38.5"
              r="2.6"
              fill={palette.eye}
              animate={{ opacity: [0.4, 1, 0.4], y: [0, -1.5, 0] }}
              transition={{ duration: 1, repeat: Infinity, delay: 0.4 }}
            />
          </>
        ) : expression === 'speaking' ? (
          <>
            <ellipse cx="31" cy="36.5" rx="3.4" ry="4" fill={palette.eye} />
            <ellipse cx="49" cy="36.5" rx="3.4" ry="4" fill={palette.eye} />
            <circle cx="30" cy="35" r="1.2" fill="#FFFFFF" />
            <circle cx="48" cy="35" r="1.2" fill="#FFFFFF" />
            <motion.rect
              x="35"
              y="43.5"
              width="10"
              height="3.8"
              rx="1.9"
              fill={palette.eye}
              animate={{ scaleY: [0.55, 1.35, 0.7, 1.2, 0.55] }}
              transition={{ duration: 0.65, repeat: Infinity }}
              style={{ originX: '40px', originY: '45.4px' }}
            />
          </>
        ) : expression === 'listening' ? (
          <>
            <motion.ellipse
              cx="31"
              cy="38"
              rx="3.8"
              ry="4.8"
              fill={palette.eye}
              animate={{ scale: [1, 1.09, 1] }}
              transition={{ duration: 1.1, repeat: Infinity }}
            />
            <motion.ellipse
              cx="49"
              cy="38"
              rx="3.8"
              ry="4.8"
              fill={palette.eye}
              animate={{ scale: [1, 1.09, 1] }}
              transition={{ duration: 1.1, repeat: Infinity }}
            />
            <circle cx="29.8" cy="36.2" r="1.4" fill="#FFFFFF" />
            <circle cx="47.8" cy="36.2" r="1.4" fill="#FFFFFF" />
            <circle cx="40" cy="45" r="2" fill={palette.eye} opacity="0.85" />
          </>
        ) : (
          <>
            <motion.ellipse
              cx="31"
              cy="38"
              rx="3.4"
              ry="4.3"
              fill={palette.eye}
              animate={{ scaleY: [1, 1, 1, 0.14, 1, 1] }}
              transition={{ duration: 4.5, repeat: Infinity, times: [0, 0.44, 0.48, 0.5, 0.53, 1] }}
              style={{ originY: '38px' }}
            />
            <motion.ellipse
              cx="49"
              cy="38"
              rx="3.4"
              ry="4.3"
              fill={palette.eye}
              animate={{ scaleY: [1, 1, 1, 0.14, 1, 1] }}
              transition={{ duration: 4.5, repeat: Infinity, times: [0, 0.44, 0.48, 0.5, 0.53, 1] }}
              style={{ originY: '38px' }}
            />
            <circle cx="29.8" cy="36.2" r="1.25" fill="#FFFFFF" />
            <circle cx="47.8" cy="36.2" r="1.25" fill="#FFFFFF" />
            <path d="M37.5 44.5Q40 46.5 42.5 44.5" stroke={palette.eye} strokeWidth="1.9" strokeLinecap="round" opacity="0.85" />
          </>
        )}
      </svg>
    </motion.div>
  );
}

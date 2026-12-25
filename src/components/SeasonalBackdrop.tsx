import { useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { SEASON_CONFIGS, resolveActiveSeason } from '../lib/theme';

interface ParticleSpec {
  id: number;
  left: string;
  size: number;
  delay: string;
  duration: string;
  opacity: number;
  drift: string;
  rotate: number;
}

export function SeasonalBackdrop() {
  const { settings } = useAuth();
  const season = resolveActiveSeason(settings);

  const particles = useMemo<ParticleSpec[]>(() => {
    // Deterministic gentle positions so decorations never flicker across renders
    const list: ParticleSpec[] = [];
    for (let i = 0; i < 12; i++) {
      const seed = (i * 37 + 13) % 100;
      list.push({
        id: i,
        left: `${(seed * 0.92 + 4).toFixed(1)}%`,
        size: 6 + (i % 4) * 3,
        delay: `${-(i * 2.1)}s`,
        duration: `${16 + (i % 5) * 4}s`,
        opacity: 0.2 + (i % 3) * 0.08,
        drift: `${(i % 2 === 0 ? 1 : -1) * (18 + (i % 4) * 8)}px`,
        rotate: (i * 45) % 360,
      });
    }
    return list;
  }, []);

  if (!season) return null;
  const cfg = SEASON_CONFIGS[season];

  return (
    <div
      aria-hidden="true"
      className="seasonal-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Ultra-soft ambient corner wash */}
      <div
        className="absolute -top-24 -right-24 w-[420px] h-[420px] rounded-full blur-3xl opacity-70"
        style={{ background: `radial-gradient(circle, ${cfg.light.glow} 0%, transparent 70%)` }}
      />
      <div
        className="absolute -bottom-28 -left-20 w-[360px] h-[360px] rounded-full blur-3xl opacity-55"
        style={{ background: `radial-gradient(circle, ${cfg.light.glow} 0%, transparent 72%)` }}
      />

      {season === 'summer' ? (
        // Warm soft sunlit rays instead of falling flakes
        <div
          className="absolute top-0 right-12 w-72 h-72 rounded-full blur-3xl seasonal-sun-pulse"
          style={{ background: 'radial-gradient(circle, rgba(251,191,36,0.16) 0%, transparent 72%)' }}
        />
      ) : (
        particles.map((p) => {
          const color = cfg.particleColors[p.id % cfg.particleColors.length];
          return (
            <span
              key={p.id}
              className="seasonal-particle absolute -top-6 block"
              style={{
                left: p.left,
                width: `${p.size}px`,
                height: season === 'winter' ? `${p.size}px` : `${Math.round(p.size * 1.25)}px`,
                backgroundColor: color,
                opacity: p.opacity,
                borderRadius:
                  season === 'winter'
                    ? '9999px'
                    : season === 'spring'
                      ? '70% 30% 60% 40% / 50% 60% 40% 50%'
                      : '80% 10% 80% 10% / 60% 20% 60% 20%',
                animationDelay: p.delay,
                animationDuration: p.duration,
                ['--drift' as string]: p.drift,
                transform: `rotate(${p.rotate}deg)`,
              }}
            />
          );
        })
      )}
    </div>
  );
}

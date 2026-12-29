import { KIT, inkOn } from '../lib/color.js';
import { useEffect, useRef, useState } from 'react';

const initialsOf = (name) => (name || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/**
 * Drawn player for everybody without a free photo: team kit, and gear that shows the role
 * (helmet and bat, cap and ball, gloves, or bat and ball). Deliberately no face, so it never passes for a portrait.
 */
function DefaultAvatar({ player, size }) {
  const kit = KIT[player?.previousTeam] || '#64748b';
  const role = player?.role;
  const helmet = role === 'BAT' || role === 'WK';
  const detail = size >= 60;
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
      <rect width="100" height="100" fill={kit} />
      <rect width="100" height="100" fill="#fff" opacity=".72" />
      <circle cx="50" cy="44" r="36" fill="#fff" opacity=".45" />
      {detail && (role === 'BAT' || role === 'AR') && <g transform="rotate(24 82 60)"><rect x="76" y="16" width="13" height="48" rx="4" fill="#e9c98f" /><path d="M82.5 16v48" stroke="#c99f5c" strokeWidth="1.5" /><rect x="80" y="63" width="5" height="24" rx="2" fill="#26304d" /></g>}
      <path d="M10 100C11 77 26 69 41 67H59C74 69 89 77 90 100z" fill={kit} />
      <path d="M59 67C74 69 89 77 90 100H70C71 86 67 74 59 67z" fill="#000" opacity=".16" />
      <path d="M41 67L50 78L59 67z" fill="#fff" />
      <path d="M43 54H57V67L50 75L43 67z" fill="#8d9ab8" />
      <ellipse cx="50" cy="40" rx="16.5" ry="19" fill="#a9b5cf" />
      {helmet ? (
        <>
          <path d="M31 40C29 17 71 17 69 40L70 45H61V38H31z" fill={kit} />
          <path d="M50 22.5C66 21 71 31 69 40L70 45H61V38H55C56 32 54 26 50 22.5z" fill="#000" opacity=".16" />
          <path d="M30 38H60" stroke="#fff" strokeWidth="3" />
          <path d="M34 46H60M35 52H60M44 39V56M53 39V57" stroke="#26304d" strokeWidth="1.8" fill="none" />
        </>
      ) : (
        <>
          <path d="M32 36C32 16 68 16 68 36z" fill={kit} />
          <path d="M50 21C64 20 68 27 68 36H56C57 30 55 25 50 21z" fill="#000" opacity=".16" />
          <path d="M26 38C32 32 58 32 68 36V38.5C54 36.5 38 37 27 41z" fill="#26304d" />
        </>
      )}
      {detail && role === 'WK' && <g fill="#fff" stroke="#26304d" strokeWidth="1.5"><path d="M8 92V76q0-6 5-6t5 5q1-6 6-5t4 8l-2 14z" /><path d="M92 92V76q0-6-5-6t-5 5q-1-6-6-5t-4 8l2 14z" /></g>}
      {detail && (role === 'BOWL' || role === 'AR') && <g transform="translate(19 80)"><circle r="10" fill="#d8232f" /><path d="M-3-9q5 9 0 18M3-9q-5 9 0 18" stroke="#fff" strokeWidth="1.3" fill="none" strokeDasharray="2 1.5" /></g>}
      {size >= 40 && <text x="50" y="95" textAnchor="middle" fontSize="15" fontWeight="700" fontFamily="Oswald, sans-serif" fill={inkOn(kit)}>{initialsOf(player?.name)}</text>}
    </svg>
  );
}

/**
 * Player image with loading and error handling. Shows the licensed photo (photoUrl) when it loads;
 * while loading, and whenever there is no photo or it fails, shows the default avatar.
 * State is tracked per URL, so reusing the component for another player (e.g. the next auction lot)
 * never carries over a previous player's error or loaded state.
 */
export default function PlayerAvatar({ player, size = 56, className = '', rounded = 'rounded-2xl' }) {
  const url = player?.photoUrl || '';
  const [status, setStatus] = useState({ url, state: url ? 'loading' : 'none' });
  const imgRef = useRef(null);
  const current = status.url === url ? status.state : url ? 'loading' : 'none';

  useEffect(() => {
    setStatus({ url, state: url ? 'loading' : 'none' });
  }, [url]);
  useEffect(() => {
    // Cached images can finish before React attaches onLoad.
    const img = imgRef.current;
    if (img?.complete) setStatus({ url, state: img.naturalWidth > 0 ? 'loaded' : 'error' });
  }, [url]);

  const showImg = url && current !== 'error';
  const label = player?.name ? `${player.name}${current === 'loaded' && player.photoCredit ? ` — photo: ${player.photoCredit}` : ''}` : 'Player';
  return (
    <div
      role="img"
      aria-label={label}
      title={current === 'loaded' && player?.photoCredit ? `Photo: ${player.photoCredit}` : player?.name}
      data-avatar={current === 'loaded' ? 'photo' : current === 'loading' ? 'loading' : 'fallback'}
      style={{ width: size, height: size }}
      className={`relative shrink-0 overflow-hidden bg-slate-800 shadow-inner ring-1 ring-white/10 ${rounded} ${className}`}
    >
      {current !== 'loaded' && <DefaultAvatar player={player} size={size} />}
      {current === 'loading' && <div className="absolute inset-0 animate-pulse bg-white/10" aria-hidden />}
      {showImg && (
        <img
          ref={imgRef}
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setStatus({ url, state: 'loaded' })}
          onError={() => setStatus({ url, state: 'error' })}
          className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-300 ${current === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}

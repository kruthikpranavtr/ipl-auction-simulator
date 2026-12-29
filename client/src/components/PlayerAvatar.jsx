import { useEffect, useRef, useState } from 'react';

const ROLE_GRAD = {
  BAT: 'from-sky-500/90 to-blue-800',
  BOWL: 'from-emerald-500/90 to-teal-800',
  AR: 'from-amber-400/90 to-orange-700',
  WK: 'from-fuchsia-500/90 to-purple-800',
};

const initialsOf = (name) => (name || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Default avatar: role-tinted card with a player silhouette and initials. */
function DefaultAvatar({ player, size }) {
  return (
    <>
      <div className={`absolute inset-0 bg-gradient-to-br ${ROLE_GRAD[player?.role] || 'from-slate-500 to-slate-800'}`} />
      <svg viewBox="0 0 64 64" className="absolute inset-x-0 bottom-0 mx-auto h-[86%] w-[86%] text-white/25" aria-hidden>
        <circle cx="32" cy="22" r="12" fill="currentColor" />
        <path d="M8 64c0-14 10.7-24 24-24s24 10 24 24z" fill="currentColor" />
      </svg>
      {size >= 40 && (
        <span className="absolute inset-0 grid place-items-center font-display font-bold text-white drop-shadow" style={{ fontSize: size * 0.32 }}>
          {initialsOf(player?.name)}
        </span>
      )}
    </>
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

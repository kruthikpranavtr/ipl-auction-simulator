// The public GitHub Pages site is built with VITE_BROWSER_MODE=true because it has no server
export const BROWSER_MODE = import.meta.env.VITE_BROWSER_MODE === 'true';
// Friends mode works everywhere except in a page embedded in another site, where browsers block the connection
export const FRIENDS = import.meta.env.VITE_EMBEDDED !== 'true';

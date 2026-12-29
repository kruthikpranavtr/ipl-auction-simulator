/** Only addresses inside this site: "//evil.example", "/\\evil.example" and full addresses go to the start page. */
export const safePath = (next) => (typeof next === 'string' && next.length < 300 && /^\/(?![/\\])[^\\\s]*$/.test(next) && !next.includes('//') ? next : '/');

export const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

export const secret = prefix => prefix + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(30))))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** A string from someone else: always a string, trimmed, no control characters, at most [n] long. */
export const clip = (s, n) => (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

export class Fail extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

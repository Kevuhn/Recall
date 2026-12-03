/**
 * Server origin. Empty means same origin, which is the normal setup: the Vite
 * dev proxy locally, CloudFront in production. Set VITE_SERVER_URL only when
 * the server lives on a different origin.
 */
export const SERVER_URL: string = import.meta.env.VITE_SERVER_URL ?? '';

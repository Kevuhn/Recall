import { newId } from './id';

/**
 * Private random key for this tab and room. The server uses it to give people
 * their host role or drawing permission back after a refresh or a dropped connection.
 */
export function sessionKeyFor(roomId: string): string {
  const name = `recall:session:${roomId}`;
  const saved = sessionStorage.getItem(name);
  if (saved) return saved;
  const key = newId();
  sessionStorage.setItem(name, key);
  return key;
}

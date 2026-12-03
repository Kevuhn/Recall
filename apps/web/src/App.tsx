import { lazy, Suspense, useState } from 'react';
import { LandingPage } from './features/landing/LandingPage';

// The board pulls in Konva and pdf.js; load it only once someone joins a room.
const BoardPage = lazy(() => import('./features/board/BoardPage').then((m) => ({ default: m.BoardPage })));

interface Session {
  roomId: string;
  username: string;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);

  if (!session) {
    return <LandingPage onJoin={(roomId, username) => setSession({ roomId, username })} />;
  }
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center text-slate-500">Loading board…</div>}>
      <BoardPage
        key={`${session.roomId}:${session.username}`}
        roomId={session.roomId}
        username={session.username}
        onLeave={() => setSession(null)}
      />
    </Suspense>
  );
}

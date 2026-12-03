import { useState, type FormEvent } from 'react';
import { LIMITS } from '@recall/shared';
import { Logo } from '../../components/Logo';
import { newRoomCode } from '../../lib/id';

const NAME_KEY = 'recall:username';

interface Props {
  onJoin: (roomId: string, username: string) => void;
}

export function LandingPage({ onJoin }: Props) {
  const [username, setUsername] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [roomId, setRoomId] = useState(() => new URLSearchParams(window.location.search).get('room') ?? '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = username.trim();
    const room = roomId.trim();
    if (!name || !room) return;
    localStorage.setItem(NAME_KEY, name);
    onJoin(room, name);
  };

  const inputClass =
    'w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-slate-900 transition-all duration-200 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100';

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xl">
        <div className="mb-6 flex justify-center">
          <Logo size={32} />
        </div>
        <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-slate-900">Recall</h1>
        <p className="mb-8 text-slate-500">Collaborative real-time whiteboard</p>

        <form onSubmit={submit} className="space-y-4 text-left">
          <div>
            <label htmlFor="username" className="mb-1 ml-1 block text-sm font-medium text-slate-700">
              Your name
            </label>
            <input
              id="username"
              type="text"
              placeholder="e.g. Ms. Rivera"
              value={username}
              maxLength={LIMITS.usernameLength}
              onChange={(e) => setUsername(e.target.value)}
              className={inputClass}
              required
            />
          </div>

          <div>
            <div className="mb-1 ml-1 flex items-baseline justify-between">
              <label htmlFor="room-id" className="block text-sm font-medium text-slate-700">
                Room ID
              </label>
              <button
                type="button"
                onClick={() => setRoomId(newRoomCode())}
                className="text-sm font-medium text-blue-600 hover:text-blue-700"
              >
                Create a new room
              </button>
            </div>
            <input
              id="room-id"
              type="text"
              placeholder="Enter a room ID to join"
              value={roomId}
              maxLength={LIMITS.roomIdLength}
              onChange={(e) => setRoomId(e.target.value)}
              className={`${inputClass} font-mono`}
              required
            />
          </div>

          <button
            type="submit"
            className="w-full transform rounded-xl bg-blue-600 px-4 py-3 font-bold text-white shadow-lg shadow-blue-200 transition duration-200 hover:-translate-y-0.5 hover:bg-blue-700 hover:shadow-blue-300 active:translate-y-0 active:shadow-md"
          >
            Enter room
          </button>
        </form>

        <p className="mt-6 text-xs text-slate-400">The first person in a room becomes its host.</p>
      </div>
    </div>
  );
}

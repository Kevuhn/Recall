import { useState } from 'react';
import { Check, Download, FileText, Image as ImageIcon, Link, Lock, LockOpen, LogOut, PenTool, UserX, X } from 'lucide-react';
import type { PageRect, User } from '@recall/shared';
import { Logo } from '../../../components/Logo';

interface Props {
  roomId: string;
  myId: string | undefined;
  hostId: string | null;
  isHost: boolean;
  locked: boolean;
  users: User[];
  allowedDrawers: string[];
  pages: PageRect[];
  onTogglePermission: (userId: string) => void;
  onRemoveUser: (userId: string) => void;
  onSetLocked: (locked: boolean) => void;
  onGoToPage: (rect: PageRect) => void;
  onRemovePage: (pageId: string) => void;
  onDownload: () => void;
  onLeave: () => void;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-400">{children}</div>;
}

export function Sidebar(props: Props) {
  const { roomId, myId, hostId, isHost, locked, users, allowedDrawers, pages } = props;
  const [copied, setCopied] = useState(false);

  const copyInvite = async () => {
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({ room: roomId }).toString();
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this invite link:', url.toString());
    }
  };

  return (
    <aside className="z-20 flex w-[260px] flex-shrink-0 flex-col overflow-hidden border-l border-gray-200 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-gray-100 p-6">
        <div className="flex items-center gap-3">
          <Logo size={20} />
          <span className="text-xl font-bold tracking-tight text-slate-900">Recall</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={props.onDownload}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
            title="Save as PDF"
          >
            <Download size={20} />
          </button>
          <button
            onClick={props.onLeave}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
            title="Leave room"
          >
            <LogOut size={20} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        <section className="mb-8">
          <SectionLabel>Session</SectionLabel>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <div className="mb-1 text-xs font-medium uppercase text-slate-500">Room ID</div>
            <div className="break-all font-mono text-lg font-bold leading-tight text-blue-600">{roomId}</div>
            <button
              onClick={copyInvite}
              className="mt-3 flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-600"
            >
              {copied ? <Check size={14} /> : <Link size={14} />}
              {copied ? 'Link copied' : 'Copy invite link'}
            </button>
            {isHost ? (
              <button
                onClick={() => props.onSetLocked(!locked)}
                aria-pressed={locked}
                title={locked ? 'Let new people join' : 'Stop new people joining. Anyone already here can still reconnect.'}
                className={`mt-2 flex items-center gap-1.5 text-sm font-medium ${
                  locked ? 'text-amber-600 hover:text-amber-700' : 'text-slate-600 hover:text-blue-600'
                }`}
              >
                {locked ? <Lock size={14} /> : <LockOpen size={14} />}
                {locked ? 'Room locked (unlock)' : 'Lock room'}
              </button>
            ) : (
              locked && (
                <div className="mt-2 flex items-center gap-1.5 text-sm font-medium text-amber-600">
                  <Lock size={14} /> Room locked
                </div>
              )
            )}
          </div>
        </section>

        <section className="mb-8">
          <SectionLabel>Participants ({users.length})</SectionLabel>
          <ul className="space-y-2">
            {users.map((user) => {
              const isMe = user.id === myId;
              const userIsHost = user.id === hostId;
              const userCanDraw = allowedDrawers.includes(user.id);
              return (
                <li key={user.id} className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-slate-50">
                  <div
                    className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm ${
                      isMe ? 'bg-blue-600 ring-2 ring-blue-100' : 'bg-slate-400'
                    }`}
                  >
                    {user.username.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col items-start overflow-hidden">
                    <span className={`w-full truncate text-sm font-semibold ${isMe ? 'text-blue-600' : 'text-slate-700'}`}>
                      {user.username} {isMe && '(You)'}
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      {userIsHost && (
                        <span className="rounded bg-amber-50 px-1 py-0.5 text-[10px] font-bold uppercase leading-none text-amber-600">
                          Host
                        </span>
                      )}
                      {userCanDraw && !userIsHost && (
                        <span className="rounded bg-purple-50 px-1 py-0.5 text-[10px] font-bold uppercase leading-none text-purple-600">
                          Drawer
                        </span>
                      )}
                    </div>
                  </div>
                  {isHost && !isMe && (
                    <button
                      onClick={() => props.onTogglePermission(user.id)}
                      className={`rounded-md p-1.5 transition-colors ${
                        userCanDraw
                          ? 'bg-purple-50 text-purple-600 hover:bg-purple-100'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                      }`}
                      title={userCanDraw ? 'Revoke drawing permission' : 'Grant drawing permission'}
                    >
                      <PenTool size={14} />
                    </button>
                  )}
                  {isHost && !isMe && (
                    <button
                      onClick={() => {
                        if (window.confirm(`Remove ${user.username} from the room?`)) props.onRemoveUser(user.id);
                      }}
                      className="-ml-2 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                      title={`Remove ${user.username}`}
                    >
                      <UserX size={14} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <SectionLabel>Pages ({pages.length})</SectionLabel>
          <ul className="space-y-1">
            {pages.map((rect) => {
              const bg = rect.page.background;
              return (
                <li key={rect.page.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <button onClick={() => props.onGoToPage(rect)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm text-slate-700">
                    {bg?.kind === 'pdf' ? (
                      <FileText size={14} className="flex-shrink-0 text-slate-400" />
                    ) : bg?.kind === 'image' ? (
                      <ImageIcon size={14} className="flex-shrink-0 text-slate-400" />
                    ) : (
                      <span className="w-[14px] flex-shrink-0" />
                    )}
                    <span className="truncate">
                      Page {rect.index + 1}
                      {bg?.kind === 'pdf' && <span className="text-slate-400"> · PDF p.{bg.pageNumber}</span>}
                    </span>
                  </button>
                  {isHost && pages.length > 1 && (
                    <button
                      onClick={() => {
                        if (window.confirm(`Remove page ${rect.index + 1} and the drawings on it?`)) props.onRemovePage(rect.page.id);
                      }}
                      className="rounded p-1 text-slate-300 opacity-0 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      title="Remove page"
                    >
                      <X size={14} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </aside>
  );
}

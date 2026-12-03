import type { ReactNode } from 'react';
import {
  Circle as CircleIcon,
  Eraser,
  Eye,
  EyeOff,
  FilePlus,
  Hand,
  MonitorUp,
  Pencil,
  Redo,
  Square,
  Trash2,
  Undo,
} from 'lucide-react';
import type { Tool } from '@recall/shared';

interface Props {
  role: 'Host' | 'Drawer' | 'Viewer';
  canDraw: boolean;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  color: string;
  onColorChange: (color: string) => void;
  strokeWidth: number;
  onStrokeWidthChange: (width: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onAddPage: () => void;
  importButton: ReactNode;
  /** Viewer controls; omitted for the host, who is the view everyone follows. */
  follow?: { isLinked: boolean; onToggle: () => void; onSync: () => void };
}

const TOOLS: { tool: Tool; label: string; icon: ReactNode }[] = [
  { tool: 'pan', label: 'Pan (or hold Space)', icon: <Hand size={20} /> },
  { tool: 'pencil', label: 'Pencil', icon: <Pencil size={20} /> },
  { tool: 'rect', label: 'Rectangle', icon: <Square size={20} /> },
  { tool: 'circle', label: 'Circle', icon: <CircleIcon size={20} /> },
  { tool: 'eraser', label: 'Eraser', icon: <Eraser size={20} /> },
];

const ROLE_STYLE = {
  Host: 'bg-blue-100 text-blue-700',
  Drawer: 'bg-purple-100 text-purple-700',
  Viewer: 'bg-gray-100 text-gray-700',
};

function Divider() {
  return <div className="mx-1 h-6 w-px bg-gray-300" />;
}

export function Toolbar(props: Props) {
  const { role, canDraw, tool, follow } = props;
  return (
    <div className="absolute left-1/2 top-4 z-10 flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 shadow-md">
      <span className={`rounded px-2 py-1 text-sm font-semibold ${ROLE_STYLE[role]}`}>{role}</span>

      {canDraw && (
        <>
          <Divider />
          {TOOLS.map((t) => (
            <button
              key={t.tool}
              onClick={() => props.onToolChange(t.tool)}
              className={`rounded p-2 ${tool === t.tool ? 'bg-blue-100 text-blue-600' : 'hover:bg-gray-100'}`}
              title={t.label}
              aria-pressed={tool === t.tool}
            >
              {t.icon}
            </button>
          ))}
          <Divider />
          <button onClick={props.onUndo} className="rounded p-2 text-gray-700 hover:bg-gray-100" title="Undo (Ctrl+Z)">
            <Undo size={20} />
          </button>
          <button onClick={props.onRedo} className="rounded p-2 text-gray-700 hover:bg-gray-100" title="Redo (Ctrl+Y)">
            <Redo size={20} />
          </button>
          <Divider />
          <input
            type="color"
            value={props.color}
            onChange={(e) => props.onColorChange(e.target.value)}
            className="h-8 w-8 cursor-pointer rounded"
            title="Colour"
          />
          <input
            type="range"
            min={1}
            max={20}
            value={props.strokeWidth}
            onChange={(e) => props.onStrokeWidthChange(Number(e.target.value))}
            className="w-24"
            title="Stroke width"
          />
          <Divider />
          {props.importButton}
          <button onClick={props.onAddPage} className="rounded p-2 text-gray-700 hover:bg-gray-100" title="Add blank page">
            <FilePlus size={20} />
          </button>
          <button
            onClick={() => {
              if (window.confirm('Clear all drawings? (You can undo this.)')) props.onClear();
            }}
            className="rounded p-2 text-red-600 hover:bg-red-50"
            title="Clear drawings"
          >
            <Trash2 size={20} />
          </button>
        </>
      )}

      {follow && (
        <>
          <Divider />
          <button
            onClick={follow.onToggle}
            className={`flex items-center gap-2 rounded-md px-3 py-1.5 transition ${
              follow.isLinked ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {follow.isLinked ? <Eye size={18} /> : <EyeOff size={18} />}
            {follow.isLinked ? 'Following host' : 'Free view'}
          </button>
          {!follow.isLinked && (
            <button onClick={follow.onSync} className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
              <MonitorUp size={16} /> Snap to host
            </button>
          )}
        </>
      )}
    </div>
  );
}

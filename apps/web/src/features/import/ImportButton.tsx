import { useRef, useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { ACCEPTED_FILES, ImportError, importFile } from './importFile';

interface Props {
  onNotice: (message: string) => void;
}

export function ImportButton({ onNotice }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const pages = await importFile(file, setBusy);
      onNotice(`Imported ${pages} page${pages === 1 ? '' : 's'} from ${file.name}`);
    } catch (err) {
      onNotice(err instanceof ImportError ? err.message : 'Import failed. Try again.');
      if (!(err instanceof ImportError)) console.error(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <input ref={input} type="file" accept={ACCEPTED_FILES} className="hidden" onChange={onChange} />
      <button
        onClick={() => input.current?.click()}
        disabled={!!busy}
        className="flex items-center gap-1.5 rounded px-2 py-2 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-60"
        title="Import PDF or image (for slides, Save as PDF first)"
      >
        {busy ? <Loader2 size={20} className="animate-spin" /> : <FileUp size={20} />}
        <span className="hidden lg:inline">{busy ?? 'Import'}</span>
      </button>
    </>
  );
}

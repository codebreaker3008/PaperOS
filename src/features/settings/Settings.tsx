import { useEffect, useRef, useState } from 'react';
import { Download, Upload, Trash2, Sun, Moon } from 'lucide-react';
import { useSettings, toast } from '@/stores/ui';
import { clearAllData, exportBackup, importBackup } from '@/db/repo';
import { db } from '@/db/db';
import { downloadText, formatBytes } from '@/lib/files';
import { Button, Dialog, PageHeader, Panel, Tabs } from '@/components/ui';

export default function Settings() {
  const s = useSettings();
  const [quota, setQuota] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [scanCount, setScanCount] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = async () => {
    const e = await navigator.storage?.estimate?.();
    const persisted = (await navigator.storage?.persisted?.()) ?? false;
    setQuota({ usage: e?.usage ?? 0, quota: e?.quota ?? 0, persisted });
    setScanCount(await db.scans.count());
  };
  useEffect(() => {
    refresh();
  }, []);
  return (
    <>
      <PageHeader title="Settings" description="Preferences and data stored in this browser." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Appearance">
          <div className="space-y-3 text-[13px]">
            <div className="flex items-center justify-between">
              <span>Theme</span>
              <Tabs label="Theme" value={s.theme} onChange={s.setTheme} items={[{ id: 'dark', label: 'Dark', icon: <Moon className="size-3.5" /> }, { id: 'light', label: 'Light', icon: <Sun className="size-3.5" /> }]} />
            </div>
            <label className="flex items-center justify-between">
              <span>
                Reduce motion
                <span className="block text-[12px] text-muted">Also follows your system setting automatically.</span>
              </span>
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={s.reducedMotion} onChange={(e) => s.setReducedMotion(e.target.checked)} />
            </label>
            <p className="text-[12px] text-faint">Printed cards always use the parchment palette, whatever the theme.</p>
          </div>
        </Panel>
        <Panel title="Camera">
          <p className="text-[13px] text-muted">Choose a camera in Scan &amp; Compile; PaperOS remembers it. {s.cameraId ? 'A preferred camera is saved.' : 'Using the default camera.'}</p>
          {s.cameraId && (
            <Button size="sm" className="mt-2" onClick={() => s.setCameraId('')}>
              Use default camera
            </Button>
          )}
        </Panel>
        <Panel title="Storage &amp; backup">
          <div className="space-y-3 text-[13px]">
            {quota && (
              <p className="text-muted">
                {formatBytes(quota.usage)} used of {formatBytes(quota.quota)}. {quota.persisted ? 'Storage is persistent.' : 'The browser may clear this storage under pressure.'} {scanCount} scan photo{scanCount === 1 ? '' : 's'} stored.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button icon={<Download className="size-3.5" />} onClick={async () => downloadText(`paperos-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportBackup()), 'application/json')}>
                Export backup
              </Button>
              <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const r = await importBackup(await f.text());
                  toast('success', `Restored ${r.programs} programs`);
                  refresh();
                } catch (err) {
                  toast('error', 'Backup not restored', err instanceof Error ? err.message : String(err));
                }
              }} />
              <Button icon={<Upload className="size-3.5" />} onClick={() => fileRef.current?.click()}>
                Restore backup
              </Button>
              {!quota?.persisted && navigator.storage?.persist && (
                <Button onClick={async () => (await navigator.storage.persist(), refresh())}>Ask for persistent storage</Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              <Button variant="ghost" onClick={async () => (await db.scans.clear(), await db.sourcemaps.clear(), refresh(), toast('success', 'Scan photos deleted'))}>
                Delete scan photos
              </Button>
              <Button variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm(true)}>
                Delete all data
              </Button>
            </div>
            <p className="text-[12px] text-faint">Backups include programs, versions, datasets, forms, submissions and decks. Scan photos and run history are not included.</p>
          </div>
        </Panel>
        <Panel title="Paper Assistant (AI)">
          <p className="text-[13px] text-muted">Not enabled in this build. A safe integration would need a server to keep an API key secret; PaperOS deliberately has no server, and every feature works without AI.</p>
        </Panel>
      </div>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete all PaperOS data?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={async () => (await clearAllData(), setConfirm(false), refresh(), toast('success', 'All data deleted'))}>
              Delete everything
            </Button>
          </>
        }
      >
        <p className="text-[13px]">Programs, versions, runs, datasets, forms, submissions, decks and scan photos in this browser will be permanently deleted. Export a backup first if you might need them.</p>
      </Dialog>
    </>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Camera, ImageUp, ScanLine, Images, CircleX, TriangleAlert, Info, ArrowUp, ArrowDown, Play, Bug, Save, GitCompare, RotateCcw, Sun, Focus, Video, VideoOff, CheckCircle2 } from 'lucide-react';
import { reconstruct, type Detection, type ScanOptions, type ScanReport } from '@/core/optical/reconstruct';
import { compile } from '@/core/compiler/compile';
import { makeId, newProgram, type Program } from '@/core/language/types';
import { diffPrograms, type ProgramDiff } from '@/core/versioning/diff';
import { db, type ProgramRow } from '@/db/db';
import { createProgram, createRevision, saveProgram } from '@/db/repo';
import { detectInWorker, visionBusy } from '@/lib/workers';
import { imageDataFromBlob, formatDuration } from '@/lib/files';
import { useCamera } from '@/hooks/useCamera';
import { useSettings, toast } from '@/stores/ui';
import { Badge, Button, Dialog, IconButton, Select, Tabs, cx } from '@/components/ui';
import { DiagnosticsList, instructionSummary } from '@/components/program';
import { DiffList } from '@/features/version-history/DiffList';
import { Overlay, itemsFromCards } from './Overlay';
import { SAMPLE_IMAGES, fetchSample } from './samples';

interface Shot {
  url: string;
  blob: Blob;
  width: number;
  height: number;
  detections: Detection[];
  ms: number;
  sample: boolean;
  label: string;
}

type Source = 'photo' | 'camera';

export default function Scan() {
  const nav = useNavigate();
  const { cameraId, setCameraId } = useSettings();
  const [source, setSource] = useState<Source>('photo');
  const [shots, setShots] = useState<Shot[]>([]);
  const [opts, setOpts] = useState<ScanOptions>({});
  const [busy, setBusy] = useState('');
  const [selected, setSelected] = useState<string>();
  const [page, setPage] = useState(0);
  const [existing, setExisting] = useState<ProgramRow | null>(null);
  const [compare, setCompare] = useState<ProgramDiff | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cam = useCamera(cameraId || undefined);
  const [live, setLive] = useState<{ report: ScanReport; w: number; h: number; stable: number; key: string } | null>(null);

  const allDetections = useMemo(() => shots.flatMap((s, k) => s.detections.map((d) => ({ ...d, imageIndex: k }))), [shots]);
  const report = useMemo(() => (shots.length ? reconstruct(allDetections, opts) : null), [allDetections, opts, shots.length]);
  const draft: Program | null = useMemo(() => {
    if (!report || !report.instructions.length) return null;
    const p = newProgram(report.programName || `Scanned: ${shots[0]?.label ?? 'photo'}`.slice(0, 80), report.instructions);
    if (report.programId) p.id = report.programId;
    return p;
  }, [report, shots]);
  const compiled = useMemo(() => (draft ? compile(draft) : null), [draft]);
  const isForm = report && report.cards.length === 0 && report.manifests.length === 0 && allDetections.some((d) => d.text.startsWith('PF1:'));
  const calibration = report?.cards.every((c) => c.payload?.instruction.id.startsWith('cal')) && report.cards.length > 0;

  useEffect(() => {
    setExisting(null);
    if (report?.programId) db.programs.get(report.programId).then((r) => setExisting(r ?? null));
  }, [report?.programId]);

  const addImage = useCallback(async (blob: Blob, label: string, sample: boolean, append: boolean) => {
    setBusy('Reading codes…');
    try {
      const { data, blob: stored } = await imageDataFromBlob(blob);
      const { detections, ms } = await detectInWorker(data, 0, true);
      const shot: Shot = { url: URL.createObjectURL(stored), blob: stored, width: data.width, height: data.height, detections, ms, sample, label };
      setShots((s) => (append ? [...s, shot] : (s.forEach((x) => URL.revokeObjectURL(x.url)), [shot])));
      setPage(append ? shots.length : 0);
      setOpts({});
      setSelected(undefined);
    } catch (e) {
      toast('error', 'Could not read the image', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy('');
    }
  }, [shots.length]);

  // Live preview: decode a frame whenever the reader is idle; require two equal readings to call it stable.
  useEffect(() => {
    if (source !== 'camera' || cam.state !== 'live') return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      if (!visionBusy()) {
        const f = await cam.grab(1280);
        if (f && !stop) {
          try {
            const { detections } = await detectInWorker(f.data, 0, false);
            const r = reconstruct(detections);
            const key = r.instructions.map((i) => i.id).join(',') + '|' + r.issues.map((i) => i.code).join(',');
            setLive((prev) => ({ report: r, w: f.data.width, h: f.data.height, key, stable: prev && prev.key === key ? prev.stable + 1 : 0 }));
          } catch {
            /* keep previewing */
          }
        }
      }
      if (!stop) setTimeout(tick, 450);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [source, cam.state, cam]);

  useEffect(() => {
    if (source !== 'camera') {
      cam.stop();
      setLive(null);
    }
  }, [source, cam]);

  const capture = async () => {
    const f = await cam.grab(2600);
    if (!f) return;
    await addImage(f.blob, `Camera capture ${new Date().toLocaleTimeString()}`, false, report?.mode === 'sheet');
    setSource('photo');
  };

  const persistScan = async (programId: string) => {
    if (!report) return;
    const shot = shots[0];
    const scanId = makeId('s');
    try {
      await db.scans.put({ id: scanId, createdAt: new Date().toISOString(), image: shot.blob, width: shot.width, height: shot.height, mode: report.mode, cardCount: report.instructions.length, programId, sample: shot.sample, label: shot.label });
      // Source map only references image 0 for multi-page scans; others are kept as positions.
      await db.sourcemaps.put({ programId, scanId, map: report.sourceMap, updatedAt: new Date().toISOString() });
    } catch {
      toast('warning', 'Scan image not stored', 'Physical highlighting in the debugger will be unavailable.');
    }
  };

  const saveNew = async (goDebug: boolean) => {
    if (!draft) return;
    const taken = await db.programs.get(draft.id);
    const p: Program = taken ? { ...draft, id: makeId('p'), name: `${draft.name} (scanned copy)`, instructions: draft.instructions } : draft;
    await createProgram(p, 'scan', `Scanned from ${shots[0]?.label ?? 'photo'}`);
    await persistScan(p.id);
    toast('success', `Created “${p.name}” from ${p.instructions.length} cards`);
    nav(goDebug || !compiled?.ok ? `/app/debug/${p.id}` : `/app/studio/${p.id}`);
  };

  const updateExisting = async () => {
    if (!draft || !existing) return;
    await createRevision(existing.program, 'snapshot', 'Before applying a scan', true);
    const p = await saveProgram({ ...existing.program, instructions: draft.instructions });
    await createRevision(p, 'scan', `Updated from scan (${shots[0]?.label ?? 'photo'})`, true);
    await persistScan(p.id);
    setCompare(null);
    toast('success', `Updated “${p.name}”`, 'The previous version is kept in version history.');
    nav(`/app/history/${p.id}`);
  };

  const shot = shots[page];
  const reviewCards = report?.cards.filter((c) => c.payload) ?? [];
  const ordered = [...reviewCards].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  const moveCard = (key: string, d: -1 | 1) => {
    const keys = ordered.filter((c) => c.status === 'ok' || c.status === 'duplicate').map((c) => c.key);
    const k = keys.indexOf(key);
    const j = k + d;
    if (k < 0 || j < 0 || j >= keys.length) return;
    [keys[k], keys[j]] = [keys[j], keys[k]];
    setOpts((o) => ({ ...o, manualOrder: keys }));
  };

  const errorsCount = (report?.issues.filter((i) => i.severity === 'error').length ?? 0) + (compiled?.diagnostics.filter((d) => d.severity === 'error').length ?? 0);

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-1.5">
        <h1 className="font-display text-[15px] font-semibold whitespace-nowrap max-md:sr-only">Scan &amp; Compile</h1>
        <Tabs<Source>
          label="Image source"
          value={source}
          onChange={setSource}
          className="ml-2"
          items={[
            { id: 'photo', label: 'Photo', icon: <ImageUp className="size-3.5" /> },
            { id: 'camera', label: 'Live camera', icon: <Camera className="size-3.5" /> },
          ]}
        />
        <div className="flex-1" />
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          for (let k = 0; k < files.length; k++) await addImage(files[k], files[k].name, false, k > 0 || (report?.mode === 'sheet' && shots.length > 0));
        }} />
        <Button size="sm" icon={<ImageUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>
          Upload photo{report?.mode === 'sheet' ? ' / add page' : ''}
        </Button>
        {shots.length > 0 && (
          <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => (shots.forEach((s) => URL.revokeObjectURL(s.url)), setShots([]), setOpts({}))}>
            Clear
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 max-lg:flex-none max-lg:flex-col">
        {/* Image workspace */}
        <div className="relative flex min-h-[300px] min-w-0 flex-1 flex-col bg-bg max-lg:flex-none">
          {source === 'camera' ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-10 items-center gap-2 border-b border-line px-3">
                {cam.state !== 'live' ? (
                  <Button size="sm" variant="primary" icon={<Video className="size-3.5" />} onClick={cam.start} busy={cam.state === 'starting'}>
                    Start camera
                  </Button>
                ) : (
                  <Button size="sm" icon={<VideoOff className="size-3.5" />} onClick={cam.stop}>
                    Stop camera
                  </Button>
                )}
                {cam.devices.length > 1 && (
                  <Select aria-label="Camera" value={cameraId} onChange={(e) => setCameraId(e.target.value)} className="w-52">
                    <option value="">Default camera</option>
                    {cam.devices.map((d, k) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Camera ${k + 1}`}
                      </option>
                    ))}
                  </Select>
                )}
                {live && (
                  <span aria-live="polite" className="text-[12px] text-muted">
                    {live.report.instructions.length} cards · {live.stable >= 2 ? <Badge tone="exec">Stable</Badge> : <Badge tone="warn">Hold still…</Badge>}
                  </span>
                )}
                <div className="flex-1" />
                <Button size="sm" variant="exec" icon={<Focus className="size-3.5" />} disabled={cam.state !== 'live'} onClick={capture}>
                  Capture for review
                </Button>
              </div>
              <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3">
                <div className="relative max-h-full max-w-full">
                  <video ref={cam.videoRef} playsInline muted className={cx('max-h-[calc(100vh-170px)] max-w-full rounded', cam.state !== 'live' && 'hidden')} />
                  {live && cam.state === 'live' && <Overlay width={live.w} height={live.h} items={itemsFromCards(live.report.cards)} />}
                </div>
                {cam.state !== 'live' && (
                  <div className="max-w-md text-center text-[13px] text-muted">
                    {cam.error ? <p className="mb-2 text-warn">{cam.error}</p> : <p className="mb-2">The live preview reads cards continuously. Nothing runs until you capture, review and press Run.</p>}
                    <CameraTips />
                  </div>
                )}
              </div>
            </div>
          ) : shot ? (
            <div className="flex min-h-0 flex-1 flex-col">
              {shots.length > 1 && (
                <div className="flex h-9 items-center gap-1 border-b border-line px-2">
                  {shots.map((_, k) => (
                    <Button key={k} size="sm" variant={k === page ? 'secondary' : 'ghost'} onClick={() => setPage(k)}>
                      Page photo {k + 1}
                    </Button>
                  ))}
                </div>
              )}
              <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
                <div className="relative inline-block max-w-full">
                  <img src={shot.url} alt={`Captured image: ${shot.label}`} className="block max-h-[calc(100vh-150px)] max-w-full rounded" />
                  {report && <Overlay width={shot.width} height={shot.height} items={itemsFromCards(report.cards, page)} selected={selected} onPick={setSelected} />}
                </div>
              </div>
              <p className="border-t border-line px-3 py-1.5 text-[11.5px] text-faint">
                {shot.label} {shot.sample && <Badge tone="accent">synthetic sample image</Badge>} · {shot.width}×{shot.height}px · {shot.detections.length} codes read in {formatDuration(shot.ms)}
              </p>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6">
              <div className="text-center">
                <ScanLine className="mx-auto mb-2 size-9 text-accent" aria-hidden />
                <p className="font-display text-[17px] font-semibold">Turn a photo of cards into a program</p>
                <p className="mx-auto mt-1 max-w-md text-[13px] text-muted">Lay cards in rows — left to right, top to bottom — and photograph them. Program sheets can span several photos.</p>
              </div>
              <div className="flex gap-2">
                <Button variant="primary" icon={<ImageUp className="size-4" />} onClick={() => fileRef.current?.click()}>
                  Upload a photo
                </Button>
                <Button icon={<Camera className="size-4" />} onClick={() => setSource('camera')}>
                  Use camera
                </Button>
              </div>
              <div className="w-full max-w-2xl">
                <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-muted">
                  <Images className="size-3.5" aria-hidden /> No printer? Try a sample image (synthetic renders of printed cards)
                </p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {SAMPLE_IMAGES.filter((s) => s.mode !== 'form').map((s) => (
                    <li key={s.file}>
                      <button type="button" onClick={async () => addImage(await fetchSample(s.file), s.title, true, false)} className="flex w-full gap-3 rounded-md border border-line bg-surface p-2 text-left hover:border-accent">
                        <img src={s.file} alt="" className="h-14 w-20 shrink-0 rounded object-cover" loading="lazy" />
                        <span>
                          <span className="block text-[13px] font-medium">{s.title}</span>
                          <span className="block text-[11.5px] text-muted">{s.description}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {busy && (
            <div role="status" className="absolute inset-0 flex items-center justify-center bg-bg/70 text-[13px]">
              <span className="rounded-md border border-line bg-surface px-3 py-2">{busy}</span>
            </div>
          )}
        </div>

        {/* Review panel */}
        <aside aria-label="Recognition review" className="flex w-[380px] shrink-0 flex-col border-l border-line bg-surface max-lg:w-full max-lg:border-t max-lg:border-l-0">
          {!report ? (
            <div className="p-4 text-[13px] text-muted">
              <p className="mb-2 font-medium text-text">How scanning works</p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>Codes on each card are found and checked (CRC-32).</li>
                <li>Cards are ordered in rows, left to right.</li>
                <li>The compiler checks the program and maps any error to its card.</li>
                <li>You review, then save or run. Nothing runs automatically.</li>
              </ol>
            </div>
          ) : isForm ? (
            <div className="p-4 text-[13px]">
              <p className="font-medium">This looks like a PaperForms page.</p>
              <p className="mt-1 text-muted">Forms are read in PaperForms, where each answer can be verified.</p>
              <Link to="/app/forms" className="mt-2 inline-block text-accent underline">
                Open PaperForms
              </Link>
            </div>
          ) : (
            <>
              <div className="border-b border-line p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold">
                    {report.mode === 'sheet' ? 'Program sheet' : 'Loose cards'} · {report.instructions.length} instruction{report.instructions.length === 1 ? '' : 's'}
                  </p>
                  {errorsCount ? <Badge tone="error">✕ {errorsCount} to fix</Badge> : report.needsReview ? <Badge tone="warn">Review order</Badge> : <Badge tone="exec">✓ Ready</Badge>}
                </div>
                {report.package && (
                  <p className="mt-1 text-[12px] text-muted">
                    Package {report.package.packageId} · pages {report.package.pagesFound.join(', ') || '—'} of {report.package.pages} · {report.package.verified ? <span className="text-exec">checksum verified</span> : 'not verified'}
                  </p>
                )}
                {existing && <p className="mt-1 text-[12px] text-info">These cards were printed from “{existing.program.name}”, which is on this device.</p>}
                {calibration && <p className="mt-1 text-[12px] text-info">Calibration page: read {report.cards.map((c) => c.payload!.instruction.id.replace('cal', '') + ' mm').join(', ')}.</p>}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {report.issues.length > 0 && (
                  <ul className="space-y-1.5 border-b border-line p-3" aria-label="Recognition issues">
                    {report.issues.map((i, k) => (
                      <li key={k} className="flex gap-2 text-[12.5px]">
                        {i.severity === 'error' ? <CircleX className="mt-0.5 size-4 shrink-0 text-error" aria-label="Error" /> : i.severity === 'warning' ? <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-label="Warning" /> : <Info className="mt-0.5 size-4 shrink-0 text-info" aria-label="Info" />}
                        <span>
                          {i.message}
                          {i.hint && <span className="block text-muted">{i.hint}</span>}
                          {i.code === 'DUPLICATE_CARD' && i.cardKeys?.[1] && (
                            <span className="mt-1 flex gap-1.5">
                              <Button size="sm" onClick={() => setOpts((o) => ({ ...o, duplicates: { ...o.duplicates, [i.cardKeys![1]]: 'renumber' } }))}>
                                Use as separate card
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setOpts((o) => ({ ...o, duplicates: { ...o.duplicates, [i.cardKeys![1]]: 'ignore' } }))}>
                                Ignore the copy
                              </Button>
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="p-3">
                  <p className="mb-1 flex items-center justify-between text-[12px] font-semibold text-muted">
                    Reading order
                    {opts.manualOrder && (
                      <button type="button" className="font-normal text-accent underline" onClick={() => setOpts((o) => ({ ...o, manualOrder: undefined }))}>
                        Reset to detected order
                      </button>
                    )}
                  </p>
                  <ol className="space-y-0.5">
                    {ordered.map((c) => (
                      <li key={c.key} className={cx('flex items-center gap-1.5 rounded px-1 py-0.5 text-[12.5px]', selected === c.key && 'bg-surface-3', c.status !== 'ok' && 'opacity-60')} onMouseEnter={() => setSelected(c.key)}>
                        <span className="w-5 text-right font-mono text-[11px] text-faint">{c.status === 'ok' ? (c.order ?? 0) + 1 : '–'}</span>
                        <span className={cx('size-2 shrink-0 rounded-full', c.status !== 'ok' ? 'bg-error' : c.flags.length ? 'bg-warn' : 'bg-exec')} aria-hidden />
                        <span className="font-mono font-semibold">{c.payload!.instruction.op}</span>
                        <span className="min-w-0 flex-1 truncate text-muted">{instructionSummary(c.payload!.instruction)}</span>
                        {c.flags.length > 0 && <span className="text-[10.5px] text-warn">{c.flags.join(', ').toLowerCase().replace(/_/g, ' ')}</span>}
                        {c.status !== 'ok' && <span className="text-[10.5px] text-error">{c.status}</span>}
                        {report.mode === 'cards' && c.status === 'ok' && (
                          <>
                            <IconButton label={`Move ${c.payload!.instruction.op} earlier`} className="size-6" onClick={() => moveCard(c.key, -1)}>
                              <ArrowUp className="size-3" />
                            </IconButton>
                            <IconButton label={`Move ${c.payload!.instruction.op} later`} className="size-6" onClick={() => moveCard(c.key, 1)}>
                              <ArrowDown className="size-3" />
                            </IconButton>
                          </>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
                {compiled && (
                  <div className="border-t border-line p-3">
                    <p className="mb-1 text-[12px] font-semibold text-muted">Compiler check</p>
                    <DiagnosticsList
                      diagnostics={compiled.diagnostics}
                      instructions={compiled.program.instructions}
                      onSelect={(id) => setSelected(reviewCards.find((c) => c.payload!.instruction.id === id)?.key)}
                      empty="The reconstructed program is valid."
                    />
                  </div>
                )}
              </div>
              <div className="space-y-2 border-t border-line p-3">
                {existing ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="primary" icon={<GitCompare className="size-3.5" />} disabled={!draft || report.blocking} onClick={() => setCompare(diffPrograms(existing.program.instructions, draft!.instructions))}>
                      Compare &amp; update
                    </Button>
                    <Button icon={<Save className="size-3.5" />} disabled={!draft || report.blocking} onClick={() => saveNew(false)}>
                      Save as copy
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="primary" icon={<Save className="size-3.5" />} disabled={!draft || report.blocking} onClick={() => saveNew(false)}>
                      Save &amp; edit
                    </Button>
                    <Button icon={compiled?.ok ? <Play className="size-3.5" /> : <Bug className="size-3.5" />} disabled={!draft || report.blocking} onClick={() => saveNew(true)}>
                      {compiled?.ok ? 'Save & debug' : 'Debug errors'}
                    </Button>
                  </div>
                )}
                <p className="text-[11.5px] text-faint">
                  {report.blocking ? 'Fix the recognition errors above first — recapture, or resolve duplicates.' : report.needsReview ? 'Check the reading order before saving.' : 'The program will not run until you press Run.'}
                </p>
              </div>
            </>
          )}
        </aside>
      </div>

      <Dialog
        open={!!compare}
        onClose={() => setCompare(null)}
        wide
        title={`Scanned cards vs. “${existing?.program.name ?? ''}”`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCompare(null)}>
              Cancel
            </Button>
            <Button onClick={() => (setCompare(null), saveNew(false))}>Save as separate copy</Button>
            <Button variant="primary" disabled={compare?.added === 0 && compare?.removed === 0 && compare?.moved === 0 && compare?.modified === 0} onClick={updateExisting}>
              Update program
            </Button>
          </>
        }
      >
        {compare && (
          <>
            <p className="mb-3 text-[13px] text-muted">
              Updating keeps the current version as a save point, so you can restore it later. {compare.semanticallyEqual && <span className="text-exec">The two versions behave identically.</span>}
            </p>
            <DiffList diff={compare} />
          </>
        )}
      </Dialog>
    </div>
  );
}

function CameraTips() {
  return (
    <ul className="mx-auto max-w-sm space-y-1 text-left text-[12.5px] text-muted">
      <li className="flex gap-2">
        <Sun className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Even light, no glare on the codes.
      </li>
      <li className="flex gap-2">
        <Focus className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Hold the camera above the table; every code fully in frame.
      </li>
      <li className="flex gap-2">
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden /> With a 1080p webcam, about 9–12 cards per capture read reliably in our synthetic tests; photograph larger programs as sheets.
      </li>
    </ul>
  );
}

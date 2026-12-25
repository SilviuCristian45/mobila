'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { MAX_IMPORT_BYTES } from '@/domain';
import { APP_NAME, APP_TAGLINE, APP_VERSION_LABEL } from '@/lib/app-info';
import { asset, editorHref } from '@/lib/asset';
import { downloadTextFile, rawBackupFileName } from '@/lib/download';
import {
  describeImportFailure,
  describeMutationFailure,
  describeStorageFailure,
} from '@/lib/messages';
import { useProjectList } from '@/lib/project-runtime/hooks';
import { useRuntimeState } from '@/lib/project-runtime/ProjectProvider';
import type { ProjectRuntime } from '@/lib/project-runtime/browser-runtime';
import { readTextFile } from '@/lib/readFile';
import type { ProjectMeta } from '@/state/types';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { CraftsmanProfileModal } from '@/ui/CraftsmanProfileModal';
import { CraftsmanRatesModal } from '@/ui/CraftsmanRatesModal';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { Alert, Spinner } from '@/ui/feedback';
import { IconPlan2D, IconPlus, IconSearch, IconUpload } from '@/ui/icons';
import { NameDialog } from '@/ui/NameDialog';
import { SiteModeToggle } from '@/ui/SiteModeToggle';
import { ThemeToggle } from '@/ui/ThemeToggle';
import { BackupSyncModal } from './BackupSyncModal';
import { ProjectCard } from './ProjectCard';
import { RecoveryDialog } from './RecoveryDialog';
import { StorageFooter } from './StorageFooter';
import { PROJECT_TEMPLATES, exportTemplateJson, type ProjectTemplate } from './templates';

const DEFAULT_NEW_NAME = 'Proiect nou';
const MAX_NAME = 200;

type Dialog =
  | { kind: 'create' }
  | { kind: 'rename'; project: ProjectMeta }
  | { kind: 'delete'; project: ProjectMeta }
  | { kind: 'recover'; project: ProjectMeta }
  | null;

export function Dashboard() {
  const runtime = useRuntimeState();
  const [profileOpen, setProfileOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  return (
    <div className="min-h-dvh bg-canvas">
      <div className="border-b border-stone-200 bg-surface">
        <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={asset('/icon-192.png')}
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl shadow-xs"
            />
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
                <span>{APP_NAME}</span>
                <a
                  href={asset('/despre/#istoric-versiuni')}
                  data-testid="app-version-badge"
                  title="Vezi istoricul versiunilor"
                  className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-teal-800 transition-colors hover:bg-teal-100"
                >
                  {APP_VERSION_LABEL}
                </a>
              </h1>
              <p className="text-xs text-stone-600 sm:text-sm">
                {APP_TAGLINE} Datele rămân pe acest dispozitiv.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => setProfileOpen(true)}
              data-testid="open-craftsman-profile"
              title="Configurează numele firmei, logo-ul, CUI și datele de contact pentru oferte PDF"
            >
              Profil Firmă
            </Button>
            <Button
              size="sm"
              onClick={() => setRatesOpen(true)}
              data-testid="open-craftsman-rates"
              title="Configurează tarifele tale de manoperă (m², punct electric/sanitar, corp mobilă)"
            >
              Tarifele Mele
            </Button>
            <SiteModeToggle />
            <ThemeToggle />
          </div>
        </header>
      </div>

      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6" data-testid="dashboard">
        {runtime.phase === 'initializing' ? (
          <Spinner label="Se inițializează stocarea locală…" />
        ) : null}
        {runtime.phase === 'unavailable' ? <UnavailableNotice failure={runtime.failure} /> : null}
        {runtime.phase === 'ready' ? <ProjectsView runtime={runtime.runtime} /> : null}
      </main>
      {profileOpen ? <CraftsmanProfileModal onClose={() => setProfileOpen(false)} /> : null}
      {ratesOpen ? <CraftsmanRatesModal onClose={() => setRatesOpen(false)} /> : null}
    </div>
  );
}

function UnavailableNotice({ failure }: { failure: Parameters<typeof describeStorageFailure>[0] }) {
  const d = describeStorageFailure(failure);
  return (
    <Alert tone="error" title={d.title} testId="storage-unavailable">
      <p>{d.detail}</p>
      <p className="mt-2">
        Încearcă o fereastră normală (nu privată), permite datele de site pentru această pagină sau
        folosește alt browser.
      </p>
    </Alert>
  );
}

interface ImportNotice {
  key: number;
  fileName: string;
  tone: 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
  issues: string[];
}

const IMPORT_MAX_MB = Math.round(MAX_IMPORT_BYTES / (1024 * 1024));
const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

function ProjectsView({ runtime }: { runtime: ProjectRuntime }) {
  const { manager } = runtime;
  const fileInput = useRef<HTMLInputElement | null>(null);
  const noticeKey = useRef(0);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [imports, setImports] = useState<ImportNotice[]>([]);
  const { state, reload } = useProjectList(manager);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'name' | 'rooms'>('updated');
  const [notice, setNotice] = useState<string | null>(null);
  const [rawNotice, setRawNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  async function exportRaw(project: ProjectMeta) {
    const r = await manager.exportRaw(project.id);
    if (!r.ok) {
      setRawNotice({
        tone: 'error',
        text: `Nu am putut exporta datele proiectului „${project.name}”: ${describeMutationFailure(r.error)}`,
      });
      return;
    }
    const fileName = rawBackupFileName(project.name);
    downloadTextFile(fileName, r.value.text);
    setRawNotice({
      tone: 'success',
      text: `Am descărcat ${fileName}: un backup brut al proiectului „${project.name}”, cu datele exact așa cum sunt stocate (nevalidate). Proiectul nu a fost modificat. Fișierul nu e în formatul .roomcraft.json și versiunea curentă a aplicației nu îl poate deschide neapărat; păstrează-l până actualizezi aplicația.`,
    });
  }

  async function importFiles(files: File[]) {
    if (files.length === 0 || importing) return;
    setImporting(true);
    const out: ImportNotice[] = [];
    let imported = false;
    for (const file of files) {
      const key = ++noticeKey.current;
      const fileName = file.name;
      const read = await readTextFile(file, MAX_IMPORT_BYTES);
      if (!read.ok) {
        const d =
          read.reason === 'size'
            ? describeImportFailure('size', [], IMPORT_MAX_MB)
            : {
                title: 'Nu am putut citi fișierul',
                detail: 'Browserul nu a putut citi fișierul ales. Încearcă din nou.',
                issues: [] as string[],
              };
        out.push({ key, fileName, tone: 'error', ...d });
        continue;
      }
      const r = await manager.importFile(read.text);
      if (!r.ok) {
        out.push({
          key,
          fileName,
          tone: 'error',
          ...describeImportFailure(r.error.stage, r.error.errors, IMPORT_MAX_MB),
        });
        continue;
      }
      imported = true;
      const { name, remapped, warnings } = r.value;
      const notes = [
        remapped
          ? 'În această aplicație exista deja un proiect cu același identificator: ai primit o copie nouă, iar proiectul existent nu a fost modificat.'
          : null,
        warnings.length > 0
          ? `Proiectul s-a deschis cu ${warnings.length} ${warnings.length === 1 ? 'avertisment' : 'avertismente'} de coerență; verifică-l la deschidere.`
          : null,
      ].filter((x): x is string => x !== null);
      out.push({
        key,
        fileName,
        tone: warnings.length > 0 ? 'warning' : 'success',
        title: `Am importat „${name}”`,
        detail: notes.join(' ') || undefined,
        issues: [],
      });
    }
    setImports((prev) => [...out, ...prev]);
    setImporting(false);
    if (imported) {
      void runtime.requestPersistence();
      reload();
    }
  }

  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(true);
  };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    void importFiles(Array.from(e.dataTransfer.files));
  };

  async function create(name: string): Promise<string | null> {
    const r = await manager.create(name);
    if (!r.ok) return describeMutationFailure(r.error);
    void runtime.requestPersistence();
    runtime.navigate(editorHref(r.value.id));
    return null;
  }
  async function createFromTemplate(tpl: ProjectTemplate): Promise<void> {
    if (importing) return;
    setImporting(true);
    try {
      const r = await manager.importFile(exportTemplateJson(tpl));
      if (!r.ok) {
        setNotice(`Nu s-a putut crea din șablonul „${tpl.name}”.`);
        return;
      }
      void runtime.requestPersistence();
      runtime.navigate(editorHref(r.value.id));
    } finally {
      setImporting(false);
    }
  }
  async function rename(project: ProjectMeta, name: string): Promise<string | null> {
    const r = await manager.rename(project.id, name);
    if (!r.ok) return describeMutationFailure(r.error);
    setNotice(`Proiectul a fost redenumit în „${name}”.`);
    reload();
    return null;
  }
  async function remove(project: ProjectMeta): Promise<string | null> {
    const r = await manager.remove(project.id);
    if (!r.ok) return describeMutationFailure(r.error);
    setNotice(`Proiectul „${project.name}” a fost șters.`);
    reload();
    return null;
  }

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
      className="relative"
      data-testid="projects-dropzone"
      data-dragging={dragging}
    >
      {dragging ? (
        <div
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-600 bg-teal-50/92 text-base font-semibold text-teal-900 backdrop-blur-xs"
          data-testid="drop-overlay"
        >
          <IconUpload size={28} />
          Lasă fișierul aici ca să importi proiectul
        </div>
      ) : null}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-stone-900">Proiectele mele</h2>
          {state.phase === 'ready' && state.projects.length > 0 ? (
            <p className="text-xs text-stone-500 tabular-nums">
              {state.projects.length}{' '}
              {state.projects.length === 1 ? 'proiect salvat local' : 'proiecte salvate local'} ·
              trage un fișier .roomcraft.json oriunde pe pagină pentru import
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".json,application/json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="import-input"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              void importFiles(files);
            }}
          />
          <Button
            onClick={() => setBackupOpen(true)}
            title="Backup & restaurare în Google Drive sau într-un folder local"
            data-testid="open-backup-sync"
          >
            Backup Cloud / Folder
          </Button>
          <Button
            onClick={() => fileInput.current?.click()}
            disabled={importing}
            title="Importă un proiect din fișiere .roomcraft.json (sau trage fișierele pe această pagină)"
            data-testid="import-button"
          >
            <IconUpload size={15} />
            {importing ? 'Se importă…' : 'Importă proiect'}
          </Button>
          <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
            + Proiect nou
          </Button>
        </div>
      </div>

      {/* Șabloane rapide de pornire */}
      <section aria-label="Șabloane de proiecte" className="mb-6" data-testid="project-templates">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
            Pornește dintr-un șablon gata făcut
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {PROJECT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={importing}
              onClick={() => void createFromTemplate(tpl)}
              data-testid={`template-${tpl.id}`}
              className="group flex flex-col items-start gap-1 rounded-xl border border-stone-200 bg-surface p-3 text-left transition-all hover:border-teal-600 hover:shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60"
            >
              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                {tpl.badge}
              </span>
              <span className="text-xs font-semibold text-stone-900 group-hover:text-teal-900">
                {tpl.name}
              </span>
              <span className="text-[11px] leading-snug text-stone-500">{tpl.subtitle}</span>
            </button>
          ))}
        </div>
      </section>

      {imports.length > 0 ? (
        <div className="mb-4 space-y-2" data-testid="import-results">
          {imports.map((n) => (
            <Alert
              key={n.key}
              tone={n.tone}
              title={`${n.title} (${n.fileName})`}
              testId={`import-notice-${n.tone}`}
            >
              {n.detail ? <p>{n.detail}</p> : null}
              {n.issues.length > 0 ? (
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {n.issues.map((i, k) => (
                    <li key={k}>{i}</li>
                  ))}
                </ul>
              ) : null}
            </Alert>
          ))}
          <Button size="sm" onClick={() => setImports([])} data-testid="import-dismiss">
            Închide mesajele de import
          </Button>
        </div>
      ) : null}

      {rawNotice ? (
        <div className="mb-4">
          <Alert tone={rawNotice.tone} title={rawNotice.text} testId="raw-export-notice" />
        </div>
      ) : null}

      {notice ? (
        <div className="mb-4">
          <Alert tone="success" title={notice} testId="notice" />
        </div>
      ) : null}

      {state.phase === 'loading' ? <Spinner label="Se încarcă proiectele…" /> : null}

      {state.phase === 'error' ? (
        <Alert
          tone="error"
          title={describeStorageFailure(state.failure).title}
          testId="list-error"
          actions={<Button onClick={reload}>Reîncearcă</Button>}
        >
          {describeStorageFailure(state.failure).detail}
        </Alert>
      ) : null}

      {state.phase === 'ready' && state.projects.length === 0 ? (
        <div
          data-testid="empty-state"
          className="rounded-2xl border-2 border-dashed border-stone-300 bg-surface px-6 py-14 text-center shadow-2xs"
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
            <IconPlan2D size={24} />
          </div>
          <p className="text-lg font-semibold text-stone-900">Încă nu ai niciun proiect</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
            Creează primul proiect pentru a desena camere și zone exterioare la dimensiuni reale, a
            configura mobilă la comandă și a estima costurile.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
              <IconPlus size={15} />
              Creează primul proiect
            </Button>
            <Button onClick={() => fileInput.current?.click()} disabled={importing}>
              <IconUpload size={15} />
              Importă un proiect
            </Button>
          </div>
        </div>
      ) : null}

      {state.phase === 'ready' && state.projects.length > 0
        ? (() => {
            const q = searchQuery.trim().toLowerCase();
            const filtered = state.projects
              .filter((p) => !q || p.name.toLowerCase().includes(q))
              .slice()
              .sort((a, b) => {
                if (sortBy === 'name') return a.name.localeCompare(b.name, 'ro');
                if (sortBy === 'rooms') return b.counts.rooms - a.counts.rooms;
                return b.updatedAt.localeCompare(a.updatedAt);
              });
            return (
              <div className="space-y-4">
                {state.projects.length >= 2 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 sm:max-w-xs">
                      <IconSearch
                        size={14}
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-400"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Caută în proiectele tale…"
                        aria-label="Caută proiecte după nume"
                        data-testid="dashboard-search"
                        className="h-9 w-full rounded-xl border border-stone-200 bg-surface pr-3 pl-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-xs text-stone-600">
                      <label
                        htmlFor="dashboard-sort"
                        className="text-[11px] font-medium text-stone-500"
                      >
                        Sortare:
                      </label>
                      <select
                        id="dashboard-sort"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as 'updated' | 'name' | 'rooms')}
                        data-testid="dashboard-sort"
                        className="h-9 rounded-xl border border-stone-200 bg-surface px-2.5 text-xs font-medium text-stone-800 focus:border-teal-600 focus:outline-none"
                      >
                        <option value="updated">Modificat recent</option>
                        <option value="name">Nume (A–Z)</option>
                        <option value="rooms">Cele mai multe camere</option>
                      </select>
                    </div>
                  </div>
                ) : null}

                {filtered.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-surface px-6 py-10 text-center text-sm text-stone-600">
                    Niciun proiect nu se potrivește cu „{searchQuery}”.
                  </div>
                ) : (
                  <ul
                    className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                    aria-label="Lista proiectelor"
                  >
                    {filtered.map((p) => (
                      <li key={`${p.id}:${p.revision}`}>
                        <ErrorBoundary
                          label={`cardul proiectului ${p.id}`}
                          fallback={({ reset }) => (
                            <article
                              data-testid="project-card-error"
                              className="rounded-2xl border border-red-300 bg-red-50 p-5 text-sm text-red-900"
                            >
                              <p className="font-medium">Acest proiect nu a putut fi afișat</p>
                              <p className="mt-1">
                                Datele lui nu au fost modificate. Celelalte proiecte funcționează
                                normal.
                              </p>
                              <Button className="mt-3" onClick={reset}>
                                Încearcă din nou
                              </Button>
                            </article>
                          )}
                        >
                          <ProjectCard
                            project={p}
                            manager={manager}
                            onRename={() => setDialog({ kind: 'rename', project: p })}
                            onDelete={() => setDialog({ kind: 'delete', project: p })}
                            onRecover={() => setDialog({ kind: 'recover', project: p })}
                            onExportRaw={() => void exportRaw(p)}
                          />
                        </ErrorBoundary>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })()
        : null}

      <StorageFooter runtime={runtime} />
      <p className="mt-4 text-xs text-stone-500">
        <a
          className="underline hover:text-stone-900"
          href={asset('/despre/')}
          data-testid="about-link"
        >
          Despre, licențe și confidențialitate
        </a>
      </p>

      {dialog?.kind === 'create' ? (
        <NameDialog
          title="Proiect nou"
          label="Numele proiectului"
          submitLabel="Creează"
          initialValue={DEFAULT_NEW_NAME}
          maxLength={MAX_NAME}
          onSubmit={create}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'rename' ? (
        <NameDialog
          title="Redenumește proiectul"
          label="Numele proiectului"
          submitLabel="Redenumește"
          initialValue={dialog.project.name}
          maxLength={MAX_NAME}
          onSubmit={(name) => rename(dialog.project, name)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <ConfirmDialog
          title="Ștergi proiectul?"
          description={`Proiectul „${dialog.project.name}” va fi șters definitiv de pe acest dispozitiv, împreună cu copiile lui de siguranță. Acțiunea nu poate fi anulată. Dacă vrei să-l păstrezi, deschide-l mai întâi și exportă o copie.`}
          confirmLabel="Șterge definitiv"
          onConfirm={() => remove(dialog.project)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'recover' ? (
        <RecoveryDialog
          manager={manager}
          project={dialog.project}
          onRestored={() => {
            setNotice(
              `Proiectul „${dialog.project.name}” a fost restaurat dintr-o copie de siguranță.`,
            );
            reload();
          }}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {backupOpen ? (
        <BackupSyncModal
          manager={manager}
          projects={state.phase === 'ready' ? state.projects : []}
          onImported={() => reload()}
          onClose={() => setBackupOpen(false)}
        />
      ) : null}
    </div>
  );
}

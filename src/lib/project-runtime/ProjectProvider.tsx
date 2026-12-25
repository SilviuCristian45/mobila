'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { APP_VERSION } from '@/lib/app-info';
import { editorHref } from '@/lib/asset';
import {
  isTauriDesktop,
  subscribeDesktopSaved,
  tauriOpenExternalUrl,
  tauriReadProjectFile,
  tauriRevealInFolder,
  tauriTakePendingOpenFiles,
  type DesktopSavedEvent,
} from '@/lib/desktop-bridge';
import {
  checkDesktopUpdate,
  dismissDesktopUpdate,
  type DesktopUpdateInfo,
} from '@/lib/desktop-updater';
import type { StorageFailure } from '@/persistence/types';
import {
  createBrowserRuntime,
  RuntimeUnavailableError,
  type ProjectRuntime,
} from './browser-runtime';

export type RuntimeState =
  | { phase: 'initializing' }
  | { phase: 'ready'; runtime: ProjectRuntime }
  | { phase: 'unavailable'; failure: StorageFailure };

const RuntimeContext = createContext<RuntimeState | null>(null);

export interface ProjectProviderProps {
  children: ReactNode;
  /**
   * Fabrica de runtime. Implicit: adaptorul pentru browser. Se apelează DOAR într-un efect (client), deci prerandarea
   * statică nu atinge niciodată API-uri de browser. Testele o înlocuiesc cu una peste fake-indexeddb.
   */
  createRuntime?: () => Promise<ProjectRuntime>;
}

const defaultCreate = (): Promise<ProjectRuntime> => createBrowserRuntime();

export function ProjectProvider({ children, createRuntime = defaultCreate }: ProjectProviderProps) {
  const [state, setState] = useState<RuntimeState>({ phase: 'initializing' });

  useEffect(() => {
    let cancelled = false;
    let created: ProjectRuntime | null = null;
    createRuntime().then(
      (runtime) => {
        created = runtime;
        if (cancelled) void runtime.dispose();
        else setState({ phase: 'ready', runtime });
      },
      (e: unknown) => {
        if (cancelled) return;
        const failure: StorageFailure =
          e instanceof RuntimeUnavailableError
            ? e.failure
            : {
                kind: 'unavailable',
                message: e instanceof Error ? e.message : 'Inițializarea stocării a eșuat.',
              };
        setState({ phase: 'unavailable', failure });
      },
    );
    return () => {
      cancelled = true;
      if (created) void created.dispose();
    };
  }, [createRuntime]);

  return (
    <RuntimeContext.Provider value={state}>
      {children}
      <DesktopIntegrations runtime={state.phase === 'ready' ? state.runtime : null} />
    </RuntimeContext.Provider>
  );
}

/**
 * Integrări desktop Tauri (zero cost în browser):
 * 1. Toast „Salvat” cu buton „Deschide în folder” (Explorer / Finder) după orice export.
 * 2. Deschidere automată a fișierelor `.roomcraft.json` lansate cu dublu-clic din Explorer / Finder.
 */
function DesktopIntegrations({ runtime }: { runtime: ProjectRuntime | null }) {
  const [savedToast, setSavedToast] = useState<DesktopSavedEvent | null>(null);
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateInfo | null>(null);
  const openingRef = useRef(false);

  useEffect(() => {
    if (!isTauriDesktop()) return;
    let cancelled = false;
    void checkDesktopUpdate(APP_VERSION).then((info) => {
      if (!cancelled && info) setUpdateInfo(info);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isTauriDesktop()) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeDesktopSaved((info) => {
      setSavedToast(info);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setSavedToast(null), 8000);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!runtime || !isTauriDesktop()) return;
    const activeRuntime = runtime;
    let cancelled = false;

    async function drainPendingFiles() {
      if (openingRef.current || cancelled) return;
      openingRef.current = true;
      try {
        const paths = await tauriTakePendingOpenFiles();
        let lastOpenedId: string | null = null;
        for (const p of paths) {
          if (cancelled) break;
          try {
            const file = await tauriReadProjectFile(p);
            const imported = await activeRuntime.manager.importFile(file.content);
            if (imported.ok) {
              lastOpenedId = imported.value.id;
            }
          } catch {
            // ignoră fișierele invalide sau inaccesibile
          }
        }
        if (lastOpenedId && !cancelled) {
          void activeRuntime.requestPersistence();
          activeRuntime.navigate(editorHref(lastOpenedId));
        }
      } catch {
        // ignoră dacă backend-ul nu răspunde
      } finally {
        openingRef.current = false;
      }
    }

    void drainPendingFiles();
    const onFocus = () => void drainPendingFiles();
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
    };
  }, [runtime]);

  if (!savedToast && !updateInfo) return null;

  return (
    <>
      {updateInfo ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="desktop-update-banner"
          className="fixed bottom-4 left-4 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-teal-700/30 bg-surface px-3.5 py-2.5 text-xs text-stone-800 shadow-lg"
        >
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-teal-900">
              Actualizare disponibilă: v{updateInfo.latestVersion}
            </p>
            <p className="text-[11px] text-stone-500">
              Versiune nouă RoomCraft Desktop pe GitHub Releases.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void tauriOpenExternalUrl(updateInfo.downloadUrl).catch(() => {})}
            className="shrink-0 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-teal-800"
          >
            Descarcă
          </button>
          <button
            type="button"
            aria-label="Ascunde notificarea de actualizare"
            onClick={() => {
              dismissDesktopUpdate(updateInfo.latestVersion);
              setUpdateInfo(null);
            }}
            className="shrink-0 rounded-md px-1.5 py-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            ✕
          </button>
        </div>
      ) : null}
      {savedToast ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="desktop-saved-toast"
          className="fixed right-4 bottom-4 z-50 flex max-w-md items-center gap-3 rounded-xl border border-teal-700/25 bg-surface px-3.5 py-2.5 text-xs text-stone-800 shadow-lg"
        >
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800"
          >
            ✓
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-stone-900">Salvat: {savedToast.fileName}</p>
            <p className="truncate text-[11px] text-stone-500" title={savedToast.path}>
              {savedToast.path}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void tauriRevealInFolder(savedToast.path).catch(() => {})}
            className="shrink-0 rounded-lg border border-teal-700/30 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900 transition-colors hover:bg-teal-100"
          >
            Deschide în folder
          </button>
          <button
            type="button"
            aria-label="Închide notificarea"
            onClick={() => setSavedToast(null)}
            className="shrink-0 rounded-md px-1.5 py-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            ✕
          </button>
        </div>
      ) : null}
    </>
  );
}

export function useRuntimeState(): RuntimeState {
  const ctx = useContext(RuntimeContext);
  if (!ctx) throw new Error('useRuntimeState trebuie folosit sub <ProjectProvider>.');
  return ctx;
}

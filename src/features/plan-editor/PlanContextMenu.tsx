'use client';

import { useEffect, useRef } from 'react';
import {
  IconCatalog,
  IconCopy,
  IconDoor,
  IconFit,
  IconMaterials,
  IconRooms,
  IconRotateCcw,
  IconRotateCw,
  IconTrash,
  IconWall,
  IconWindow,
} from '@/ui/icons';
import type { Selection } from './types';

export interface ContextMenuState {
  x: number;
  y: number;
}

interface MenuItem {
  id: string;
  label: string;
  shortcut?: string;
  tone?: 'default' | 'danger';
  icon?: React.ReactNode;
  onClick: () => void;
}

/**
 * Meniu contextual la Click-Dreapta pe planșa 2D: oferă acțiuni directe pe selecția curentă
 * (obiect, perete, cameră) sau pe spațiul liber, fără drumuri inutile spre Inspector.
 */
export function PlanContextMenu({
  menu,
  onClose,
  editable,
  selectedObjectId,
  selection,
  scope,
  onRotateObject,
  onDuplicateObject,
  onAddOpening,
  onOpenMaterials,
  onOpenCatalog,
  onStartRoom,
  onStartWall,
  onFitView,
  onDelete,
}: {
  menu: ContextMenuState | null;
  onClose: () => void;
  editable: boolean;
  selectedObjectId: string | null;
  selection: Selection;
  scope: 'interior' | 'exterior';
  onRotateObject: (deltaDeg: number) => void;
  onDuplicateObject: () => void;
  onAddOpening: (wallId: string, type: 'door' | 'window') => void;
  onOpenMaterials: () => void;
  onOpenCatalog: () => void;
  onStartRoom: () => void;
  onStartWall: () => void;
  onFitView: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const items: MenuItem[] = [];

  if (selectedObjectId) {
    if (editable) {
      items.push(
        {
          id: 'rotate-cw',
          label: 'Rotește +90°',
          shortcut: 'R',
          icon: <IconRotateCw size={13} />,
          onClick: () => onRotateObject(90),
        },
        {
          id: 'rotate-ccw',
          label: 'Rotește −90°',
          icon: <IconRotateCcw size={13} />,
          onClick: () => onRotateObject(-90),
        },
        {
          id: 'duplicate',
          label: 'Duplică obiectul',
          shortcut: 'Ctrl+D',
          icon: <IconCopy size={13} />,
          onClick: onDuplicateObject,
        },
      );
    }
    items.push({
      id: 'materials',
      label: 'Materiale & finisaje',
      icon: <IconMaterials size={13} />,
      onClick: onOpenMaterials,
    });
    if (editable) {
      items.push({
        id: 'delete',
        label: 'Șterge obiectul',
        shortcut: 'Del',
        tone: 'danger',
        icon: <IconTrash size={13} />,
        onClick: onDelete,
      });
    }
  } else if (selection?.kind === 'wall') {
    if (editable) {
      items.push(
        {
          id: 'add-door',
          label: 'Adaugă ușă pe perete',
          icon: <IconDoor size={13} />,
          onClick: () => onAddOpening(selection.id, 'door'),
        },
        {
          id: 'add-window',
          label: 'Adaugă fereastră pe perete',
          icon: <IconWindow size={13} />,
          onClick: () => onAddOpening(selection.id, 'window'),
        },
      );
    }
    items.push({
      id: 'materials',
      label: 'Finisaje perete',
      icon: <IconMaterials size={13} />,
      onClick: onOpenMaterials,
    });
    if (editable) {
      items.push({
        id: 'delete',
        label: 'Șterge peretele',
        shortcut: 'Del',
        tone: 'danger',
        icon: <IconTrash size={13} />,
        onClick: onDelete,
      });
    }
  } else if (selection?.kind === 'room') {
    items.push({
      id: 'materials',
      label: 'Finisaj podea / cameră',
      icon: <IconMaterials size={13} />,
      onClick: onOpenMaterials,
    });
    if (editable) {
      items.push({
        id: 'delete',
        label: 'Șterge camera',
        shortcut: 'Del',
        tone: 'danger',
        icon: <IconTrash size={13} />,
        onClick: onDelete,
      });
    }
  } else {
    if (editable) {
      items.push(
        {
          id: 'add-room',
          label: scope === 'exterior' ? 'Adaugă zonă exterioară' : 'Adaugă o cameră',
          icon: <IconRooms size={13} />,
          onClick: onStartRoom,
        },
        {
          id: 'draw-wall',
          label: 'Desenează perete nou',
          shortcut: 'W',
          icon: <IconWall size={13} />,
          onClick: onStartWall,
        },
        {
          id: 'open-catalog',
          label: 'Deschide Catalogul',
          icon: <IconCatalog size={13} />,
          onClick: onOpenCatalog,
        },
      );
    }
    items.push({
      id: 'fit-view',
      label: 'Potrivește în fereastră',
      shortcut: '0',
      icon: <IconFit size={13} />,
      onClick: onFitView,
    });
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Acțiuni rapide plan"
      data-testid="plan-context-menu"
      style={{ left: menu.x, top: menu.y }}
      className="fixed z-40 min-w-[200px] rounded-xl border border-stone-200 bg-surface/98 p-1.5 text-xs shadow-xl backdrop-blur-md"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          data-testid={`ctx-${item.id}`}
          onClick={() => {
            onClose();
            item.onClick();
          }}
          className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left font-medium transition-colors ${
            item.tone === 'danger'
              ? 'text-red-700 hover:bg-red-50'
              : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {item.icon}
            {item.label}
          </span>
          {item.shortcut ? (
            <kbd className="rounded border border-stone-200 bg-surface-subtle px-1 py-0.5 font-mono text-[10px] text-stone-400">
              {item.shortcut}
            </kbd>
          ) : null}
        </button>
      ))}
    </div>
  );
}

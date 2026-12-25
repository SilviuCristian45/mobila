'use client';

import { useState } from 'react';
import {
  DEFAULT_CRAFTSMAN_RATES,
  readCraftsmanRates,
  writeCraftsmanRates,
  type CraftsmanRates,
} from '@/lib/craftsman-rates';
import { Button } from './Button';
import { Modal } from './Modal';

const FIELDS: ReadonlyArray<{
  key: keyof CraftsmanRates;
  label: string;
  unit: string;
}> = [
  { key: 'paintAndPuttyPerM2', label: 'Manoperă glet + amorsă + lavabilă', unit: 'RON / m²' },
  { key: 'parquetInstallPerM2', label: 'Manoperă montaj parchet + plintă', unit: 'RON / m²' },
  { key: 'tileInstallPerM2', label: 'Manoperă placare gresie & faianță', unit: 'RON / m²' },
  { key: 'electricalPerPoint', label: 'Manoperă instalație electrică', unit: 'RON / punct' },
  { key: 'plumbingPerPoint', label: 'Manoperă instalație sanitară / termică', unit: 'RON / punct' },
  { key: 'furniturePerCabinet', label: 'Manoperă montaj mobilă la comandă', unit: 'RON / corp' },
  { key: 'transportFlat', label: 'Transport materiale & manipulare', unit: 'RON / proiect' },
];

export function CraftsmanRatesModal({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState<CraftsmanRates>(() => readCraftsmanRates());

  const handleSave = () => {
    writeCraftsmanRates(form);
    onClose();
  };

  return (
    <Modal
      title="Tarifele Mele de Manoperă"
      description="Salvează o singură dată prețurile tale reale de manoperă. Le poți aplica cu un singur clic în Bugetul oricărui proiect."
      onClose={onClose}
      maxWidthClass="max-w-lg"
      testId="craftsman-rates-modal"
    >
      <div className="space-y-3 text-xs">
        <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-surface">
          {FIELDS.map((f) => (
            <label
              key={f.key}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
            >
              <span className="font-medium text-stone-800">{f.label}</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  step={5}
                  value={form[f.key]}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setForm((prev) => ({
                      ...prev,
                      [f.key]: Number.isFinite(n) && n >= 0 ? n : 0,
                    }));
                  }}
                  data-testid={`rate-${f.key}`}
                  className="h-8 w-24 rounded-lg border border-stone-200 bg-surface-subtle px-2 text-right text-xs font-semibold tabular-nums text-stone-900"
                />
                <span className="w-20 text-[11px] text-stone-500">{f.unit}</span>
              </div>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1">
          <Button size="sm" onClick={() => setForm(DEFAULT_CRAFTSMAN_RATES)}>
            Resetează valorile implicite
          </Button>
          <div className="flex gap-2">
            <Button onClick={onClose}>Anulează</Button>
            <Button variant="primary" onClick={handleSave} data-testid="rates-save-button">
              Salvează tarifele
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

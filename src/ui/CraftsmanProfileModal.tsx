'use client';

import { useRef, useState } from 'react';
import {
  DEFAULT_CRAFTSMAN_PROFILE,
  MAX_LOGO_BYTES,
  readCraftsmanProfile,
  writeCraftsmanProfile,
  type CraftsmanProfile,
} from '@/lib/craftsman-profile';
import { Button } from './Button';
import { Modal } from './Modal';

export function CraftsmanProfileModal({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState<CraftsmanProfile>(() => readCraftsmanProfile());
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const patch = <K extends keyof CraftsmanProfile>(key: K, value: CraftsmanProfile[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleLogoFile = (file: File | undefined) => {
    setLogoError(null);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoError('Alege o imagine (PNG, JPG, WebP sau SVG).');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError('Logo-ul trebuie să aibă maxim 250 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        patch('logoDataUrl', reader.result);
      }
    };
    reader.onerror = () => setLogoError('Nu s-a putut citi fișierul logo.');
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    writeCraftsmanProfile({
      ...form,
      companyName: form.companyName.trim() || DEFAULT_CRAFTSMAN_PROFILE.companyName,
    });
    onClose();
  };

  return (
    <Modal
      title="Profil Firmă / Meșter (pentru Oferte & Devize)"
      description="Datele de mai jos apar automat în antetul ofertelor comerciale PDF, prezentărilor pentru clienți și listelor printate. Se salvează 100% local."
      onClose={onClose}
      maxWidthClass="max-w-xl"
      testId="craftsman-profile-modal"
    >
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-surface-subtle p-3">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-surface">
            {form.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={form.logoDataUrl}
                alt="Logo firmă"
                className="max-h-12 max-w-12 object-contain"
              />
            ) : (
              <span className="text-[10px] font-semibold text-stone-400">LOGO</span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold text-stone-800">Logo Firmă / Atelier</p>
            <p className="text-[11px] text-stone-500">PNG, JPG, WebP sau SVG (max. 250 KB)</p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                onChange={(e) => {
                  handleLogoFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <Button size="xs" onClick={() => fileRef.current?.click()}>
                Încarcă logo
              </Button>
              {form.logoDataUrl ? (
                <Button size="xs" onClick={() => patch('logoDataUrl', '')}>
                  Elimină logo
                </Button>
              ) : null}
            </div>
            {logoError ? <p className="text-[11px] text-red-700">{logoError}</p> : null}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-medium text-stone-700">Nume firmă / Atelier</span>
            <input
              type="text"
              value={form.companyName}
              onChange={(e) => patch('companyName', e.target.value)}
              placeholder="ex. Atelier Mobilă & Finisaje SRL"
              data-testid="profile-company-name"
              className="h-9 w-full rounded-lg border border-stone-200 bg-surface px-2.5 text-xs text-stone-900"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-stone-700">Nume meșter / persoană contact</span>
            <input
              type="text"
              value={form.craftsmanName}
              onChange={(e) => patch('craftsmanName', e.target.value)}
              placeholder="ex. Ion Popescu"
              className="h-9 w-full rounded-lg border border-stone-200 bg-surface px-2.5 text-xs text-stone-900"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-stone-700">CUI / CIF (opțional)</span>
            <input
              type="text"
              value={form.cui}
              onChange={(e) => patch('cui', e.target.value)}
              placeholder="ex. RO12345678"
              className="h-9 w-full rounded-lg border border-stone-200 bg-surface px-2.5 text-xs text-stone-900"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-stone-700">Telefon / WhatsApp</span>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => patch('phone', e.target.value)}
              placeholder="ex. 07xx xxx xxx"
              className="h-9 w-full rounded-lg border border-stone-200 bg-surface px-2.5 text-xs text-stone-900"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-stone-700">Email</span>
            <input
              type="email"
              value={form.email}
              onChange={(e) => patch('email', e.target.value)}
              placeholder="ex. contact@atelier.ro"
              className="h-9 w-full rounded-lg border border-stone-200 bg-surface px-2.5 text-xs text-stone-900"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-stone-700">Oraș / Zonă</span>
            <input
              type="text"
              value={form.city}
              onChange={(e) => patch('city', e.target.value)}
              placeholder="ex. Cluj-Napoca / București"
              className="h-9 w-full rounded-lg border border-stone-200 bg-surface px-2.5 text-xs text-stone-900"
            />
          </label>
        </div>

        <div className="grid gap-2.5 rounded-xl border border-stone-200 bg-surface-subtle p-3 sm:grid-cols-3">
          <label className="flex items-center gap-2 font-medium text-stone-800">
            <input
              type="checkbox"
              checked={form.vatPayer}
              onChange={(e) => patch('vatPayer', e.target.checked)}
              className="h-4 w-4 accent-teal-700"
            />
            <span>Plătitor de TVA</span>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-stone-700">Cota TVA (%)</span>
            <input
              type="number"
              min={0}
              max={30}
              disabled={!form.vatPayer}
              value={form.vatPercent}
              onChange={(e) => patch('vatPercent', Number(e.target.value) || 0)}
              className="h-8 w-full rounded-lg border border-stone-200 bg-surface px-2 text-xs tabular-nums disabled:opacity-50"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-stone-700">
              Valabilitate ofertă (zile)
            </span>
            <input
              type="number"
              min={1}
              max={180}
              value={form.offerValidityDays}
              onChange={(e) =>
                patch('offerValidityDays', Math.max(1, Number(e.target.value) || 15))
              }
              className="h-8 w-full rounded-lg border border-stone-200 bg-surface px-2 text-xs tabular-nums"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="font-medium text-stone-700">Termen estimat de execuție</span>
          <input
            type="text"
            value={form.executionTerms}
            onChange={(e) => patch('executionTerms', e.target.value)}
            className="h-9 w-full rounded-lg border border-stone-200 bg-surface px-2.5 text-xs text-stone-900"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-medium text-stone-700">Notă subsol ofertă</span>
          <textarea
            rows={2}
            value={form.footerNote}
            onChange={(e) => patch('footerNote', e.target.value)}
            className="w-full rounded-lg border border-stone-200 bg-surface p-2 text-xs text-stone-900"
          />
        </label>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button onClick={onClose}>Anulează</Button>
          <Button variant="primary" onClick={handleSave} data-testid="profile-save-button">
            Salvează profilul
          </Button>
        </div>
      </div>
    </Modal>
  );
}

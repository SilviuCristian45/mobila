import type { Metadata } from 'next';
import licenses from '@/lib/third-party-licenses.json';
import { APP_NAME, APP_VERSION, RELEASE_NOTES } from '@/lib/app-info';
import { dashboardHref } from '@/lib/asset';
import { ThemeToggle } from '@/ui/ThemeToggle';

export const metadata: Metadata = {
  title: `Despre, licențe și confidențialitate — ${APP_NAME}`,
  description: 'Ce face aplicația, ce se întâmplă cu datele tale și ce biblioteci folosește.',
};

interface Pkg {
  name: string;
  version: string;
  license: string;
}
const PACKAGES = licenses as Pkg[];
const byLicense = (): Array<[string, number]> => {
  const counts = new Map<string, number>();
  for (const p of PACKAGES) counts.set(p.license, (counts.get(p.license) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

const H2 = 'mt-10 text-2xl font-semibold tracking-tight text-stone-900';
const P = 'mt-3 max-w-3xl text-stone-700';

/** Pagina statică „Despre / Licențe / Confidențialitate” (ROADMAP Etapa 8): fără stocare, fără cereri către terți. */
export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6" data-testid="about-page">
      <div className="flex items-center justify-between gap-4">
        <a className="text-teal-800 underline" href={dashboardHref()} data-testid="about-back">
          ← Înapoi la proiecte
        </a>
        <ThemeToggle />
      </div>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-stone-900">
        Despre, licențe și confidențialitate
      </h1>

      <section aria-labelledby="despre">
        <h2 id="despre" className={H2}>
          Despre {APP_NAME}
        </h2>
        <p className={P}>
          {APP_NAME} este o aplicație web de proiectare 2D/3D pentru amenajări interioare și
          exterioare, construcții multi-etaj, instalații (MEP), mobilă la comandă și estimare de
          buget. Rulează complet în browser, fără cont și fără instalare. Versiune curentă:{' '}
          <span
            className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-800"
            data-testid="about-version"
          >
            {APP_VERSION}
          </span>
          .
        </p>
        <p className={P}>
          Estimările de cost sunt <strong>orientative</strong>, nu ofertă. Prețurile din catalog
          sunt demonstrative (arbitrare, nu prețuri de piață) și sunt marcate ca atare în aplicație
          și în fișierele exportate. Aplicația nu înlocuiește un proiect de specialitate.
        </p>
      </section>

      <section aria-labelledby="istoric-versiuni" data-testid="about-changelog">
        <h2 id="istoric-versiuni" className={H2}>
          Istoric versiuni
        </h2>
        <p className={P}>
          {APP_NAME} folosește versionare semantică (<code>MAJOR.MINOR.PATCH</code>). Lista completă
          a modificărilor se găsește și în <code>CHANGELOG.md</code>.
        </p>
        <ol className="mt-4 max-w-3xl space-y-4">
          {RELEASE_NOTES.map((rel) => (
            <li
              key={rel.version}
              className="rounded-xl border border-stone-200 bg-surface p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold text-stone-900">
                  v{rel.version} — {rel.title}
                </h3>
                <time className="text-xs text-stone-500 tabular-nums">{rel.date}</time>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-700">
                {rel.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="confidentialitate">
        <h2 id="confidentialitate" className={H2}>
          Confidențialitate — Politică de confidențialitate (Privacy Policy)
        </h2>
        <p className="mt-2 text-xs text-stone-500">
          Ultima actualizare / Last updated: 2026-12-02 · Operator: {APP_NAME} (Contact:{' '}
          <code>silviudinca412@gmail.com</code>)
        </p>

        <h3 className="mt-5 text-lg font-semibold text-stone-900">
          1. Date stocate local (fără cont și fără server)
        </h3>
        <ul className="mt-2 max-w-3xl list-disc space-y-2 pl-6 text-stone-700">
          <li>
            <strong>Proiectele se salvează doar pe acest dispozitiv</strong>, în baza de date a
            browserului (IndexedDB). Aplicația nu are cont propriu, nu are backend și nu trimite
            proiectele, planurile 2D/3D sau bugetele tale către serverele noastre.
          </li>
          <li>
            <strong>Preferințe locale</strong> (<code>localStorage</code>): tema vizuală,
            scurtăturile (<code>rc:shortcuts</code>), setările de autosave (<code>rc:autosave:…</code>
            ), data ultimei copii de siguranță (<code>rc:backup:…</code>) și bifele listei de
            cumpărături DIY (<code>rc:diy-shopping:…</code>).
          </li>
          <li>
            <strong>Fără cookie-uri de urmărire, fără analitice, fără reclame</strong>: în utilizarea
            normală, aplicația rulează 100% local și nu face cereri către terți.
          </li>
          <li>
            <strong>Găzduire statică:</strong> fișierele aplicației sunt livrate static (Vercel); ca
            orice server web, infrastructura de găzduire poate păstra jurnale tehnice standard (IP și
            ora cererii).
          </li>
        </ul>

        <h3 className="mt-6 text-lg font-semibold text-stone-900">
          2. Backup opțional în Google Drive &amp; Folder Local
        </h3>
        <ul className="mt-2 max-w-3xl list-disc space-y-2 pl-6 text-stone-700">
          <li>
            <strong>Google Drive (strict opțional, activat doar la click):</strong> dacă alegi să te
            conectezi cu Google Drive, aplicația solicită exclusiv permisiunea minimă{' '}
            <code>drive.file</code>. Aceasta permite aplicației {APP_NAME} să creeze și să acceseze{' '}
            <strong>numai</strong> folderul <code>RoomCraft Backups</code> și fișierele{' '}
            <code>.roomcraft.json</code> create de aplicație. Nu putem vedea, citi sau modifica
            niciun alt fișier din Google Drive-ul tău.
          </li>
          <li>
            <strong>Ce date Google sunt accesate și cum sunt folosite:</strong> token-ul temporar de
            acces OAuth este păstrat exclusiv în memoria RAM a browserului (expiră automat după ~1
            oră și nu este trimis niciodată către un server al nostru). Adresa de email și numele
            contului Google sunt afișate doar în interfață pentru a-ți confirma contul conectat.
          </li>
          <li>
            <strong>Folder Local (File System Access API):</strong> dacă alegi un folder de pe PC
            (ex. Google Drive Desktop, OneDrive), browserul păstrează local referința folderului în
            IndexedDB și scrie fișierele <code>.roomcraft.json</code> direct pe discul tău.
          </li>
          <li>
            <strong>Partajare &amp; transfer către terți:</strong> nu vindem, nu închiriem și nu
            transferăm datele tale (inclusiv datele din Google Drive) către niciun terț și nu le
            folosim pentru publicitate sau antrenarea de modele AI/ML.
          </li>
          <li>
            <strong>Ștergere și revocare:</strong> poți șterge proiectele locale din Dashboard sau
            din setările browserului, te poți deconecta din Google Drive cu un click în aplicație,
            poți șterge folderul <code>RoomCraft Backups</code> din Drive și poți revoca accesul
            oricând din setările contului Google (<code>myaccount.google.com/permissions</code>).
          </li>
        </ul>

        <h3 className="mt-6 text-lg font-semibold text-stone-900">
          3. Privacy Policy Summary (English — Google API Compliance)
        </h3>
        <div className="mt-2 max-w-3xl space-y-2.5 rounded-xl border border-stone-200 bg-surface p-4 text-sm text-stone-700">
          <p>
            <strong>Overview:</strong> {APP_NAME} is a client-side, local-first 2D/3D home design
            and DIY planning web application. We do not operate a backend database, do not require
            account registration, and do not collect personal data, analytics, or advertising
            identifiers. All design projects, floor plans, custom furniture cut lists, and budgets
            are stored strictly locally in your browser&apos;s IndexedDB and localStorage.
          </p>
          <p>
            <strong>Google User Data Accessed:</strong> When you explicitly choose to connect the
            optional Google Drive Backup feature, {APP_NAME} requests only the restricted,
            per-file scope <code>drive.file</code> via Google Identity Services (client-side OAuth
            2.0). Through this scope, the application accesses: (1) your Google account display name
            and email address solely to show which account is connected in the UI, and (2) files
            created by {APP_NAME} inside your dedicated <code>RoomCraft Backups</code> folder in
            Google Drive. {APP_NAME} cannot view, list, read, or modify any other files in your
            Google Drive.
          </p>
          <p>
            <strong>How We Use Google User Data:</strong> Google Drive access is used exclusively to
            upload, update, list, and download your own <code>.roomcraft.json</code> project backup
            files directly between your web browser and your own Google Drive account at your
            request (manual backup, restore, or optional user-enabled auto-backup on save).
          </p>
          <p>
            <strong>Data Storage, Security &amp; Retention:</strong> OAuth access tokens are stored
            exclusively in volatile browser memory (RAM), expire automatically after approximately
            one hour, and are cleared immediately when you click Disconnect or close the tab. No
            Google user data or project files ever pass through or are stored on any server operated
            by {APP_NAME}. Backup files stored in your Google Drive remain under your full ownership
            and retention control.
          </p>
          <p>
            <strong>Data Sharing &amp; Limited Use Disclosure:</strong> {APP_NAME} does not sell,
            rent, transfer, or disclose any user data or Google user data to third parties, and does
            not use Google user data for advertising, profiling, or training AI/ML models.{' '}
            {APP_NAME}&apos;s use and transfer to any other app of information received from Google
            APIs will adhere to the <strong>Google API Services User Data Policy</strong>, including
            the <strong>Limited Use</strong> requirements.
          </p>
          <p>
            <strong>Deletion, Revocation &amp; Contact:</strong> You may delete local projects at
            any time from the dashboard or browser site settings, delete backups directly in your
            Google Drive, disconnect inside {APP_NAME}, or revoke access at{' '}
            <code>myaccount.google.com/permissions</code>. For privacy questions or data inquiries,
            contact <code>silviudinca412@gmail.com</code>.
          </p>
        </div>

        <h3 className="mt-6 text-lg font-semibold text-stone-900">
          4. Copii de siguranță manuale și mutarea între dispozitive
        </h3>
        <p className={P}>
          Datele locale sunt legate de <strong>adresa site-ului</strong> și de browser: alt
          dispozitiv, alt browser sau alt domeniu înseamnă un spațiu de stocare gol. Dacă datele
          site-ului se șterg (sau browserul eliberează spațiu), proiectele se pierd. Poți face
          backup oricând prin <em>Exportă copie</em> (<code>.roomcraft.json</code>), prin{' '}
          <em>Google Drive</em> sau într-un <em>Folder Local</em> și le poți importa pe orice alt
          dispozitiv din lista de proiecte.
        </p>
      </section>

      <section aria-labelledby="licente">
        <h2 id="licente" className={H2}>
          Licențe și atribuiri
        </h2>
        <p className={P}>
          {APP_NAME} este construit cu biblioteci open-source (React, Next.js, Three.js, Dexie, Zod,
          Zustand, Immer și altele). Mai jos sunt dependențele din arborele de producție, fără
          uneltele de build; unele pot să nu ajungă în pachetul final, în funcție de ce se folosește
          efectiv. Textele integrale ale licențelor se află în pachetele respective, iar lista
          completă (inclusiv uneltele de build) este în fișierul <code>THIRD_PARTY_NOTICES.md</code>{' '}
          din codul sursă.
        </p>
        <p className={P} data-testid="about-license-summary">
          {PACKAGES.length} pachete:{' '}
          {byLicense()
            .map(([license, n]) => `${n} × ${license}`)
            .join(', ')}
          .
        </p>
        <details
          className="mt-3 max-w-3xl rounded-xl border border-stone-200 bg-surface p-4"
          data-testid="about-packages"
        >
          <summary className="cursor-pointer text-sm font-semibold text-stone-900">
            Lista pachetelor și a licențelor
          </summary>
          <ul className="mt-3 columns-1 gap-6 text-sm text-stone-700 sm:columns-2">
            {PACKAGES.map((p) => (
              <li key={`${p.name}@${p.version}`} className="break-inside-avoid">
                {p.name} <span className="text-stone-500">{p.version}</span> — {p.license}
              </li>
            ))}
          </ul>
        </details>
        <p className={P}>
          Obiectele din catalog, finisajele și texturile procedurale au fost create pentru acest
          proiect; nu provin din surse terțe și nu folosesc imagini, fonturi sau modele 3D externe.
        </p>
      </section>

      <p className="mt-12 text-sm text-stone-500">
        <a className="text-teal-800 underline" href={dashboardHref()}>
          ← Înapoi la proiecte
        </a>
      </p>
    </main>
  );
}

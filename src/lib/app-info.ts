/** Identitatea aplicației și metadatele de versiune (SemVer: MAJOR.MINOR.PATCH). */
export const APP_NAME = 'RoomCraft';

export const APP_TAGLINE =
  'Studio de proiectare 2D/3D, amenajări interior & exterior, instalații, mobilă la comandă și buget.';

/** Versiunea aplicației, injectată din `package.json` la build (Next.js `env`) cu fallback sincronizat. */
export const APP_VERSION: string = process.env.NEXT_PUBLIC_APP_VERSION ?? '1.1.1';

export const APP_VERSION_LABEL = `v${APP_VERSION}`;

export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  highlights: readonly string[];
}

export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    version: '1.1.1',
    date: '2026-12-26',
    title: 'Aliniere magnetică 0°/90° la mutarea nodurilor & Balcoane',
    highlights: [
      'Aliniere magnetică pe axele X/Y la mutarea nodurilor cu ghidaje vizuale, pentru îndreptarea rapidă a pereților la 0°/90°.',
      'Balcoane semirotunde, dreptunghiulare și deschise cu drag-and-drop, rotație cu R, redimensionare și închidere/deschidere cu geamuri dintr-un clic.',
      'Lipire magnetică (weld) la unirea colțurilor și auto-ajustare a golurilor pe pereții scurți.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-25',
    title: 'Aplicație Desktop (Win/Mac/Linux), Tur Meșter 3rd-Person & Unelte Șantier',
    highlights: [
      'Aplicație desktop cross-platform ultra-lightweight (Tauri v2 / Rust) pentru Windows, macOS și Linux, cu dialoguri native de salvare, asociere fișiere .roomcraft.json și auto-updater prin GitHub Releases.',
      'Tur Meșter 3rd-Person în 3D: omuleț cu șapcă roșie (~1,75 m) controlat cu WASD + Shift + Space și cameră din mouse, pentru prezentări clare către clienți.',
      'Detectare automată a camerelor din pereți uniți: orice contur închis poate fi declarat instant ca Bucătărie, Baie, Living, Dormitor etc.',
      'Profil Firmă / Meșter (logo, CUI, telefon, TVA) + Tarifele Mele de manoperă aplicabile cu 1 clic în Buget.',
      'Calculator rapid de consumabile de șantier (glet, lavabilă, parchet, gresie, adeziv, plintă), listă pe raioane Dedeman/Leroy + export WhatsApp, Ofertă PDF + Grafic Gantt, Mod Șantier și etichete termice 100×50 mm.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-01',
    title: 'Prima versiune stabilă RoomCraft',
    highlights: [
      'Editor 2D multi-etaj (Subsol, Parter, Etaje, Mansardă) cu fantomă de aliniere (onion-skin), riglă liberă (M) și schiță de fundal calibrabilă.',
      'Vizualizator 3D interactiv cu umbre dinamice, simulare solară (Zi / Apus / Noapte), lumini automate pe corpuri și mod Plimbare (WASD).',
      'Bibliotecă procedurală completă: mobilier interior, construcție exterioară (uși, ferestre, acoperișuri) și instalații MEP (electrice, termice, HVAC, sanitare, energie verde).',
      'Straturi MEP, rutare automată 2D, verificări de siguranță (zone umede IP, necesar termic) și sincronizare trasee în buget.',
      'Configurator dedicat pentru mobilă la comandă cu fișă de debitare (CSV / Excel) și export 3D (GLB / OBJ / STL).',
      'Export planșe 2D cotate (SVG / Print PDF) pe specialități, poză HD PNG 3D, șabloane de proiect și buget pe 5 etape de șantier.',
    ],
  },
];

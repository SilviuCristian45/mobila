# Changelog

Toate modificările notabile ale **RoomCraft** sunt documentate în acest fișier.

Formatul urmează [Keep a Changelog](https://keepachangelog.com/ro/1.1.0/), iar proiectul respectă [Semantic Versioning 2.0.0](https://semver.org/):

- **MAJOR (`X.0.0`)** — schimbări incompatibile de format/arhitectură sau rescrieri majore
- **MINOR (`x.Y.0`)** — funcționalități noi compatibile înapoi
- **PATCH (`x.y.Z`)** — remedieri de bug-uri și ajustări minore

## [Unreleased]

## [1.1.1] — 2026-12-26

### Adăugat & Remediat

- **Aliniere magnetică 0°/90° și ghidaje vizuale la mutarea nodurilor**: tragerea unui nod aliniază automat pe X și Y cu pereții conectați (îndreptând pereții la drept, inclusiv în afara grilei) și secundar cu alte noduri de pe nivel, cu ghidaje punctate; `Shift` constrânge strict ortogonal, iar `Alt` permite poziționare liberă.
- **Balcoane curbe, dreptunghiulare și deschise**: redimensionare, rotație cu `R`, drag-and-drop, închidere/deschidere cu geamuri panoramice dintr-un clic și lipire magnetică (weld) a nodurilor cu auto-ajustare a golurilor.

## [1.1.0] — 2026-12-25

### Adăugat (Desktop & Unelte pentru Meșteri)

- **Aplicație Desktop cross-platform (Windows, macOS, Linux — Tauri v2 / Rust)**: instalere native ultra-lightweight (~2,5 MB Windows `.exe`, ~3 MB `.msi`, `.dmg` macOS, `.AppImage`/`.deb` Linux), consum ~115 MB RAM, dialoguri native OS de salvare, asociere fișiere `.roomcraft.json` cu dublu-clic + single-instance, memorie fereastră, buton „Deschide în folder” și verificare automată actualizări pe GitHub Releases.
- **Tur Meșter 3rd-Person (3D)**: omuleț cu șapcă roșie la scară reală (~1,75 m) controlat cu `WASD` / săgeți, `Shift` (alergare), `Space` (săritură) și cameră liberă din mouse + scroll, ideal pentru prezentarea proiectelor către clienți non-tehnici.
- **Declară cameră din pereți uniți**: detectare automată a oricărui contur închis din pereți (dreptunghi, L, poligon sau pereți despărțitori) cu declarare rapidă ca Bucătărie, Baie, Living, Dormitor etc.
- **Profil Firmă & Tarifele Mele**: logo, CUI, telefon, TVA și tarife personale de manoperă aplicabile cu 1 clic în Buget.
- **Consumabile Șantier, Raioane Dedeman/Leroy, Ofertă PDF + Grafic Gantt, Mod Șantier & Etichete Termice 100×50 mm**: calcul la ambalaj real (saci/găleți/cutii/bare), listă pe raioane cu export WhatsApp, ofertă A4 cu grafic pe zile lucrătoare, contrast ridicat pentru șantier și etichete termice de debitare.

### Adăugat (Pachet DIY)

- **Atelier Proiect — Debitare Multi-Corp & Etichete A4**: optimizare 2D comună pe coli pentru toate corpurile de mobilă la comandă din proiect (cu calcul al colilor economisite), export `CSV`/`XLSX` multi-corp și etichete printabile A4 cu direcția fibrei și diagrama canturilor (`0.4`/`2` mm).
- **Audit automat DIY & Overlay Ergonomie 2D**: detectare offline de coliziuni 3D, uși blocate, zone de degajare ergonomice (overlay 2D verde/roșu), lumină naturală (`≥ 1:8`), confort scări (formula Blondel `2h + l`) și verificări practice (calorifere obturate, prize).
- **Elevație perete 2D cotată**: vedere frontală per perete (fața stângă/dreaptă) cu goluri, benzi de finisaj, stereotomie plăci și tabel cu cotele exacte de montaj (`X` de la stânga, `H` față de podea), cu export `SVG` și Print/PDF.
- **Gol automat în planșeu 3D pentru scări inter-etaj**: decupare automată a casei scării în placa nivelului superior.
- **Mod Split-View (`2D + 3D`)**: editare în planul 2D cu actualizare instantanee în vizualizarea 3D simultan.
- **Export CAD `DXF` 2D & Dosar Complet DIY (PDF)**: export `.dxf` R12 pe straturi (`PERETI`, `CAMERE`, `GOLURI`, `MOBILIER`, `INSTALATII`, `COTE`) și dosar printabil complet de șantier.
- **Listă de cumpărături DIY („Estimat vs. Real”)**: bifare achiziții pe etape de șantier, introducere preț real plătit și magazin, calcul economii/depășiri și printare listă de cumpărături.
- **Opțiune Autosave per proiect & Salvare manuală (`Ctrl+S`)**: comutator Salvare automată Pornit/Oprit păstrat per proiect, alegere frecvență (`0,8s` / `5s` / `30s` / `1m`), buton rapid „Salvează” când Autosave e oprit și scurtătură `Ctrl+S`.
- **Backup Dual — Google Drive Cloud & Folder Local (Zero-Config)**: conectare opțională la Google Drive (OAuth GIS client-side, scope minim `drive.file`, folder `RoomCraft Backups/`) și/sau alegere folder local de pe PC (File System Access API pentru Google Drive Desktop / OneDrive / USB), backup 1-click sau simultan în ambele destinații, restaurare din Dashboard și auto-backup la salvare. Vezi ghidul din `docs/GOOGLE_DRIVE_SETUP.md`.
- **Gizmo 3D de Scalare stil Unity (`W` Mută / `R` Scalează)**: cuburi colorate pe axele locale X (Lățime), Y (Înălțime), Z (Adâncime) + cub central alb pentru scalare uniformă proporțională, preview 3D live cu HUD de dimensiuni (`mm`), respectarea limitelor din catalog, adaptare automată a ansamblurilor de mobilă la comandă și Undo/Redo atomic.

## [1.0.0] — 2026-12-01

### Adăugat

- **Multi-etaj real**: Subsol, Parter, Etaje și Mansardă cu elevații reale 3D, selector de niveluri în 2D, filtru pe etaj în 3D și fantomă semi-transparentă (onion-skin) a nivelului inferior.
- **Bibliotecă procedurală extinsă (Exterior & Instalații MEP)**:
  - Uși exterioare (modernă, dublă cu sticlă, glisantă terasă, rustică), ferestre (standard 2 canate, panoramică, cu arcadă, bay window, mansardă/baie) și acoperișuri (2 ape, 4 ape, plat cu atic, 1 apă).
  - Instalații electrice, termice, climatizare (HVAC), sanitare și energie verde (panouri fotovoltaice, pompă de căldură, stație EV).
- **Straturi & Trasee de Instalații (MEP Routing)**: filtrare pe 6 straturi, rutare automată ortogonală 2D, verificări de siguranță (zone umede IP baie, necesar termic, tablou electric) și sincronizare 1-click a lungimilor (`ml`) în buget.
- **Vizualizare 3D avansată**: umbre dinamice, simulare solară (oră 6–22 + busolă N/E/S/V), mod Zi / Apus / Noapte cu lumini automate pe corpuri de iluminat și plimbare la înălțimea ochilor (`WASD`).
- **Șabloane de proiect & Schiță de fundal**: 4 șabloane gata făcute în Dashboard + import `PNG/JPG/SVG` cu calibrare pe scară (`mm`) și opacitate în editorul 2D.
- **Export profesional**: planșe 2D cotate (`SVG` / Print PDF) pe 4 specialități (Arhitectură, Electric, Termic/Sanitar, Mobilare), poză HD `PNG` din 3D, export 3D (`GLB/OBJ/STL`), fișă de debitare mobilă la comandă (`CSV/XLSX`) și deviz grupat pe 5 etape de șantier.
- **UX Editor**: decupare automată a golului în perete pentru uși și ferestre 3D, riglă liberă 2D (`M`) și bibliotecă locală de preseturi reutilizabile.
- **Identitate & Versionare**: eliminarea etichetei „nume provizoriu” și introducerea sistemului SemVer (`package.json` → `NEXT_PUBLIC_APP_VERSION`, `CHANGELOG.md`, `pnpm version:patch|minor|major`).

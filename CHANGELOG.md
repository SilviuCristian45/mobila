# Changelog

Toate modificările notabile ale **RoomCraft** sunt documentate în acest fișier.

Formatul urmează [Keep a Changelog](https://keepachangelog.com/ro/1.1.0/), iar proiectul respectă [Semantic Versioning 2.0.0](https://semver.org/):
- **MAJOR (`X.0.0`)** — schimbări incompatibile de format/arhitectură sau rescrieri majore
- **MINOR (`x.Y.0`)** — funcționalități noi compatibile înapoi
- **PATCH (`x.y.Z`)** — remedieri de bug-uri și ajustări minore

## [Unreleased]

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

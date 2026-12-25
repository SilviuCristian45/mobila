<div align="center">

<img src="./public/icon-192.png" alt="RoomCraft Logo" width="88" height="88" />

# RoomCraft

**Studio 2D / 3D gratuit și 100% offline pentru proiectare rezidențială, amenajări interior & exterior, instalații MEP, mobilă la comandă și devize de șantier.**

[![Release](https://img.shields.io/github/v/release/SilviuCristian45/mobila?label=Versiune&color=0f766e)](https://github.com/SilviuCristian45/mobila/releases/latest)
[![Desktop](https://img.shields.io/badge/Desktop-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-1c1917?logo=tauri&logoColor=white)](https://github.com/SilviuCristian45/mobila/releases)
[![Size](<https://img.shields.io/badge/Installer-~2.5%20MB%20(Rust%20%2F%20Tauri%20v2)-b45309>)](https://github.com/SilviuCristian45/mobila/releases)
[![RAM](https://img.shields.io/badge/Consum%20RAM-~115%20MB-059669)](#aplicație-desktop-windows-macos-linux)
[![CI](https://github.com/SilviuCristian45/mobila/actions/workflows/ci.yml/badge.svg)](https://github.com/SilviuCristian45/mobila/actions/workflows/ci.yml)

**Fără cont · Fără abonament · Datele rămân 100% pe dispozitivul tău**

[Descarcă Desktop (Win / Mac / Linux)](https://github.com/SilviuCristian45/mobila/releases) · [Funcționalități](#-funcționalități-principale) · [Capturi de ecran](#-capturi-de-ecran) · [Dezvoltare locală](#-dezvoltare-locală)

---

![Demo RoomCraft — 2D, Split 2D+3D, Tur Meșter 3rd-Person, Mobilă la comandă și Buget](./docs/media/roomcraft-demo.gif)

</div>

---

## De ce RoomCraft?

Construit special pentru **meșteri, constructori, instalatori, tâmplari și proprietari** care vor o unealtă rapidă, clară și complet gratuită:

- **Ultra-lightweight pe Desktop (Rust / Tauri v2)**: installer de **~2,5 MB** și consum de **~115 MB RAM** (de 5× mai puțin decât Electron), folosind WebView-ul nativ al sistemului de operare.
- **100% local & offline**: funcționează direct pe șantier fără internet, cu salvare automată în baza de date locală + backup opțional în folder local (Google Drive Desktop / OneDrive / stick USB) sau Google Drive Cloud.
- **Prezentare ușoară către clienți non-tehnici**: modul **🧢 Tur Meșter (3rd-Person)** îți permite să plimbi un omuleț cu șapcă roșie (la scară reală ~1,75 m) prin proiect cu `WASD` + mouse, exact ca într-un joc video.

---

## 📥 Aplicație Desktop (Windows, macOS, Linux)

Descarcă ultima versiune precompilată din [**GitHub Releases**](https://github.com/SilviuCristian45/mobila/releases):

| Platformă                         | Pachet                             | Dimensiune estimată |
| --------------------------------- | ---------------------------------- | ------------------- |
| **Windows (x64)**                 | `.exe` (NSIS Setup) / `.msi` (WiX) | ~2,5 – 3,1 MB       |
| **macOS (Apple Silicon & Intel)** | `.dmg`                             | ~4 – 6 MB           |
| **Linux (x64)**                   | `.AppImage` / `.deb` / `.rpm`      | ~4 – 6 MB           |

**Integrări native desktop incluse:**

- Dublu-clic direct pe orice fișier `.roomcraft.json` din Windows Explorer / Finder (cu single-instance).
- Dialoguri native OS „Save As” pentru toate exporturile (`.xlsx`, `.csv`, `.svg`, `.dxf`, `.png`, `.glb`, `.obj`, `.stl`) + notificare cu buton **„Deschide în folder”**.
- Memorie automată pentru poziția, dimensiunea și starea maximizată a ferestrei.
- Verificare automată discretă de actualizări pe GitHub Releases.

---

## ✨ Funcționalități principale

### 📐 Plan 2D & Inginerie Construcții

- **Editor 2D multi-etaj** (Subsol, Parter, Etaje, Mansardă) cu fantomă de aliniere (_onion-skin_), Ortho 90°, ghidaje inteligente, riglă liberă (`M`) și schiță de fundal calibrabilă.
- **Declară cameră din pereți uniți**: desenezi liber pereți în orice formă (dreptunghi, L, poligon sau pereți despărțitori), iar RoomCraft detectează automat conturul închis și îți permite să îl declari instant ca _Bucătărie, Baie, Living, Dormitor, Hol_ etc.
- **Build Exterior & Acoperișuri**: 11 tipuri de acoperișuri 3D parametrice (2 ape, 4 ape, plat cu atic, mansardat, piramidal, cruce, lucarnă), uși, ferestre, garduri, terase și curți.
- **Instalații MEP**: straturi electrice, sanitare, termice, HVAC și energie verde, rutare 2D și verificări de siguranță.
- **Inginerie Construcții**: tablou de tâmplărie, scară parametrică (formula Blondel), secțiune verticală `A–A'` (`SVG`) și **Calculator rapid de consumabile de șantier** (amorsă, glet, lavabilă, parchet, gresie/faianță, adeziv, chit, plintă — rotunjite la saci, găleți, cutii și bare).

### 🧊 Vizualizare 3D & 🧢 Tur Meșter (3rd-Person)

- **Mod Split-View (`2D + 3D`)** în timp real + **Vizualizare 3D** cu umbre dinamice, simulare solară (_Zi / Apus / Noapte_), lumini automate pe corpuri, secțiune 3D orizontală și Gizmo 3D stil Unity (`W` Mută / `R` Scalează).
- **🧢 Tur Meșter (3rd-Person)**: omuleț animat cu șapcă roșie (~1,75 m) controlat cu `WASD` / Săgeți, `Shift` (alergare), `Space` (săritură) și mouse (cameră + zoom).
- **Export 3D**: `GLB`, `OBJ`, `STL` și capturi HD `PNG`.

### 🪚 Mobilă la Comandă & Atelier

- Configurator parametric de corpuri cu previzualizare 3D izolată, **optimizare 2D pe coli (Nesting)** multi-corp, **fișă de debitare (`CSV` / `Excel`)**, hartă de găurire **Sistem 32 / DXF CNC** și ghid de asamblare pas-cu-pas.
- **Etichete de debitare printabile** cu cod QR, direcția fibrei și diagrama canturilor ABS (`0.4` / `2 mm`) — atât în format **A4**, cât și **Imprimantă Termică (`100×50 mm`)**.

### 💰 Buget, Devize & Unelte de Șantier

- **Profil Firmă / Meșter** (logo, CUI, telefon, TVA, valabilitate) + **Tarifele Mele de Manoperă** aplicabile cu 1 clic în Buget.
- **Ofertă PDF Generală + Grafic de Șantier pe zile (Gantt SVG)** cu antetul firmei tale, gata de trimis clientului.
- **Listă de cumpărături „Estimat vs. Real”** grupată **Pe Etape** sau **Pe Raioane (Dedeman / Leroy Merlin)** cu export 1-clic pentru **WhatsApp**.
- **🦺 Mod Șantier**: contrast ridicat și butoane mari pentru lucru pe laptop în lumină puternică sau touchscreen.

---

## 📸 Capturi de ecran

|              Dashboard & Șabloane rapide              |              Plan 2D & Cote automate              |
| :---------------------------------------------------: | :-----------------------------------------------: |
| ![Dashboard RoomCraft](./docs/media/01-dashboard.png) | ![Plan 2D RoomCraft](./docs/media/02-plan-2d.png) |

|           Mod Split-View (2D + 3D live)           |           🧢 Tur Meșter 3rd-Person (WASD + Mouse)           |
| :-----------------------------------------------: | :---------------------------------------------------------: |
| ![Split 2D + 3D](./docs/media/03-split-2d-3d.png) | ![Tur Meșter 3rd-Person](./docs/media/04-tur-mester-3d.png) |

|              Configurator Mobilă la Comandă              |         Buget, Tarife & Ofertă PDF + Gantt         |
| :------------------------------------------------------: | :------------------------------------------------: |
| ![Mobilă la comandă](./docs/media/05-mobila-comanda.png) | ![Buget și Deviz](./docs/media/06-buget-deviz.png) |

---

## 🛠️ Dezvoltare locală

### Cerințe

- **Node.js ≥ 22.12** & **pnpm 10.34.9** (`corepack enable`)
- Pentru aplicația desktop: **Rust stabil (`rustup`)** + C++ Build Tools (Windows) / Xcode CLT (macOS) / `libwebkit2gtk-4.1-dev` (Linux).

### Comenzi principale

```bash
# Instalare dependențe
pnpm install --frozen-lockfile

# Pornire server web de dezvoltare
pnpm dev

# Pornire aplicație desktop (Tauri v2 / Rust) în mod dezvoltare
pnpm desktop:dev

# Export static web (în out/)
pnpm build

# Compilare binar desktop & instalere native (src-tauri/target/release/bundle/)
pnpm desktop:build

# Verificare completă (Prettier + ESLint + TypeScript + Dependency Cruiser + Licențe + Vitest + Build)
pnpm verify
```

### Structura proiectului

```text
├── src/
│   ├── domain/          # Nucleu TypeScript pur (geometrie, buget, consumabile, raioane, Gantt, CNC, detecție camere)
│   ├── catalog/         # Catalog procedural de mobilier, construcții, acoperișuri și instalații MEP
│   ├── materials/       # Catalog materiale și texturi procedurale tileable
│   ├── persistence/     # Dexie / IndexedDB, Web Locks și recuperare sigură
│   ├── state/           # Sesiune de proiect, Undo/Redo atomic, Autosave, selectori memoizați
│   ├── features/        # Plan 2D, Viewer 3D + Tur Meșter, Mobilă la comandă, Buget, Proiecte
│   ├── lib/             # Desktop bridge Tauri, auto-updater, Profil Firmă, Tarife, Mod Șantier, Backup
│   └── ui/              # Componente UI generice accesibile
├── src-tauri/           # Backend nativ Rust (Tauri v2) — dialoguri OS, fs, single-instance, window state
├── tests/               # Teste unitare, teste UI și porți de arhitectură / puritate / licențe
├── e2e/                 # Teste Playwright (Chromium, Firefox, WebKit)
└── .github/workflows/   # CI + Desktop Release automat (Windows, macOS, Linux)
```

### Versionare (SemVer)

```bash
pnpm version:patch   # 1.1.0 → 1.1.1
pnpm version:minor   # 1.1.0 → 1.2.0
pnpm version:major   # 1.1.0 → 2.0.0
```

Publicarea unui tag `vX.Y.Z` (`git tag -a vX.Y.Z -m "Release vX.Y.Z" && git push origin main --follow-tags`) pornește automat build-urile native pentru **Windows, macOS și Linux** în GitHub Actions.

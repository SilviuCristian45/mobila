# Configurare Backup Google Drive & Folder Local — RoomCraft

RoomCraft oferă **două variante de backup** (utilizatorul poate alege una dintre ele sau **ambele simultan**):

1. **Folder Local (Zero-Config)** — funcționează **imediat, fără nicio configurare din partea ta**. Pe Chrome/Edge desktop, utilizatorul apasă **„Alege folder de backup”** și selectează folderul lui local `Google Drive`, `OneDrive`, `Dropbox` sau orice folder de pe PC.
2. **Google Drive Cloud (OAuth 2.0 direct din browser)** — funcționează de pe orice dispozitiv (inclusiv telefon/tabletă) fără backend. Pentru ca această variantă să fie activă pentru utilizatorii tăi, ai de făcut **o singură configurare gratuită** în Google Cloud Console (~5 minute), detaliată mai jos.

---

## Ce am configurat deja în cod (gata făcut)

- Autentificare client-side **Google Identity Services (GIS)** încărcată leneș (doar când utilizatorul apasă *„Conectează Google Drive”*).
- Permisiune minimă **`https://www.googleapis.com/auth/drive.file`** — RoomCraft creează și accesează exclusiv folderul **`RoomCraft Backups/`** și fișierele `.roomcraft.json` create de aplicație.
- Headerele din `vercel.json` sunt deja actualizate (`Content-Security-Policy` pentru `accounts.google.com` & `www.googleapis.com` și `Cross-Origin-Opener-Policy: same-origin-allow-popups`).
- Interfață completă de backup & restaurare în **Dashboard** (*„Backup Cloud / Folder”*) și în **Editor** (*„Cloud / Drive”*), cu opțiune de **Auto-backup la salvare**.

---

## Pașii pe care îi mai ai tu de făcut (Google Cloud Console)

### Pasul 1 — Creează un proiect Google Cloud
1. Intră pe [https://console.cloud.google.com/](https://console.cloud.google.com/) cu contul tău Google.
2. Sus în stânga, apasă pe selectorul de proiecte → **New Project**.
3. Nume: `RoomCraft` → **Create** → selectează proiectul creat.

### Pasul 2 — Activează Google Drive API
1. Din meniul din stânga: **APIs & Services** → **Library**.
2. Caută **`Google Drive API`**.
3. Deschide-l și apasă **Enable**.

### Pasul 3 — Configurează OAuth Consent Screen (Ecranul de consimțământ)
1. Din meniul din stânga: **Google Auth Platform** (sau **APIs & Services → OAuth consent screen**).
2. Dacă e prima dată, apasă **Get Started**:
   - **App name**: `RoomCraft`
   - **User support email**: adresa ta de email
   - **Audience (User Type)**: **External**
   - **Developer contact email**: adresa ta de email
   - Salvează / **Create**.
3. Adaugă permisiunea (Scope):
   - Mergi la **Data Access** (sau **Scopes**) → **Add or remove scopes**.
   - Caută și bifează **DOAR**:
     ```text
     https://www.googleapis.com/auth/drive.file
     ```
   - Apasă **Update** → **Save**.
4. *(Pentru testare imediată)* Mergi la **Audience** → **Test users** → **Add users** și adaugă adresa ta de Gmail (plus alte adrese de test, până la 100 de conturi cât timp aplicația e în modul *Testing*).

### Pasul 4 — Creează OAuth 2.0 Web Client ID
1. Mergi la **Clients** (sau **APIs & Services → Credentials → + Create Credentials → OAuth client ID**).
2. **Application type**: **Web application**.
3. **Name**: `RoomCraft Web`.
4. La **Authorized JavaScript origins**, adaugă originile de pe care rulează aplicația (fără `/` la final!):
   - Pentru dezvoltare locală:
     ```text
     http://localhost:3000
     ```
   - Pentru producție (înlocuiește cu domeniul tău real de Vercel / domeniu propriu):
     ```text
     https://room-craft-gamma.vercel.app
     ```
5. **Authorized redirect URIs**: lasă **gol** (GIS Token Model folosește popup, nu redirect URI).
6. Apasă **Create** și copiază **Client ID**-ul generat (arată ca `1234567890-xxxxxxxxxxxx.apps.googleusercontent.com`).
   > **Notă de securitate**: `Client ID` este **public** (este normal să fie în browser). Nu ai nevoie și **nu folosi** `Client Secret` în frontend!

### Pasul 5 — Adaugă Client ID-ul în proiect

#### A. Local (pe PC-ul tău)
Creează fișierul `.env.local` în rădăcina proiectului (`D:\mobila\.env.local` — este deja ignorat de Git):
```env
NEXT_PUBLIC_GOOGLE_CLIENT_ID=1234567890-xxxxxxxxxxxx.apps.googleusercontent.com
```
Repornește serverul (`pnpm dev`).

#### B. Pe Vercel (producție)
1. Intră în proiectul tău pe [Vercel](https://vercel.com/) → **Settings** → **Environment Variables**.
2. Adaugă:
   - **Key**: `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
   - **Value**: `1234567890-xxxxxxxxxxxx.apps.googleusercontent.com`
   - **Environments**: Production + Preview (și Development dacă vrei).
3. Apasă **Save**, apoi fă un **Redeploy** (fiind o variabilă `NEXT_PUBLIC_*` într-un export static, se injectează la build!).

> **Sfat rapid pentru testare fără rebuild**: cât timp `NEXT_PUBLIC_GOOGLE_CLIENT_ID` nu este setat, în fereastra *Backup Cloud / Folder* din aplicație apare și un câmp discret **„Configurare Google Client ID (opțional local)”** unde îl poți testa instant direct în browser.

---

## Pasul 6 — Publicarea pentru toți utilizatorii DIY (când lansezi public)

Cât timp aplicația este în **Testing** în Google Cloud Console, se pot conecta doar adresele adăugate la *Test users* (până la 100 de persoane).

Când vrei să se poată conecta **oricine** are cont Google:
1. În Google Cloud Console → **Google Auth Platform → Audience** → apasă **Publish App**.
2. Deoarece `drive.file` este un scope sensibil (dar non-restricted — nu necesită audit plătit!), Google îți va cere o **verificare gratuită** a aplicației:
   - Link către pagina **Despre / Confidențialitate** a aplicației tale (ex. `https://domeniul-tau.vercel.app/despre/` — verifică să fie accesibilă public).
   - O scurtă explicație (1 paragraf): aplicația salvează și restaurează exclusiv fișierele `.roomcraft.json` create de utilizator în folderul `RoomCraft Backups`.
   - Un mic video screen-recording (30–60 sec) în care arăți click pe *Conectează Google Drive*, acordarea permisiunii și apariția fișierului `.roomcraft.json` în Drive.
3. Aprobarea Google durează de obicei **2–5 zile lucrătoare** și este 100% gratuită.

---

## Depanare rapidă

| Mesaj / Problemă | Cauză și soluție |
| --- | --- |
| `Error 400: redirect_uri_mismatch` sau `origin_mismatch` | Domeniul exact (cu `http://` sau `https://`, portul, fără `/` la final) nu este trecut la **Authorized JavaScript origins** în Google Cloud Console. Așteaptă ~5 minute după salvare. |
| `Access blocked: RoomCraft has not completed the Google verification process` | Aplicația e în modul *Testing* și contul Google cu care încerci nu este în lista **Test users**. Adaugă emailul în *Test users* sau finalizează Pasul 6. |
| Popup-ul se închide sau nu revine în aplicație | Verifică să fie activ header-ul `Cross-Origin-Opener-Policy: same-origin-allow-popups` din `vercel.json` (deja configurat). |
| „Folder Local indisponibil în acest browser” | Firefox și Safari nu implementează încă `showDirectoryPicker`. Utilizatorii de pe aceste browsere folosesc **Google Drive Cloud** sau butonul clasic **Exportă copie**. |

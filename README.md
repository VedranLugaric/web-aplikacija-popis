# Popis za kupovinu

Web aplikacija za zajedničke popise, napravljena prvenstveno za mobitel, a prilagođena i za računalo.
Korisnik vodi **osobne popise** (koje može podijeliti) i popise unutar **grupa** (npr. „Obitelj”).
Svaki popis je jedne od dvije **vrste**: *Za kupovinu* ili *Općenito*. Promjene drugih članova vide se odmah (realtime).

- **Uživo:** https://vedranlugaric.github.io/web-aplikacija-popis/
- **Tehnologija:** React 18 + Vite (frontend), Supabase (prijava, Postgres s RLS-om, spremište slika, realtime, pg_cron).
- **Jezik sučelja:** hrvatski.

> Ova datoteka se ažurira sa svakom promjenom aplikacije, tako da uvijek opisuje trenutne mogućnosti, podatke i varijable.

---

## Sadržaj

1. [Pokretanje i objava](#1-pokretanje-i-objava)
2. [Glavni pojmovi](#2-glavni-pojmovi)
3. [Račun](#3-račun)
4. [Početni ekran](#4-početni-ekran)
   - [Moji popisi](#41-moji-popisi)
   - [Grupe](#42-grupe)
5. [Vrste popisa](#5-vrste-popisa)
6. [Ekran popisa](#6-ekran-popisa)
7. [Stavka](#7-stavka)
8. [Ovlasti](#8-ovlasti)
9. [Automatski procesi i realtime](#9-automatski-procesi-i-realtime)
10. [Izgled i animacije](#10-izgled-i-animacije)
11. [Podaci u bazi](#11-podaci-u-bazi)
12. [Konstante i varijable u kodu](#12-konstante-i-varijable-u-kodu)
13. [Struktura projekta](#13-struktura-projekta)

---

## 1. Pokretanje i objava

```
npm install
npm run dev
```

- **Objava:** svaki push na `main` automatski objavljuje stranicu na GitHub Pages (`.github/workflows/deploy.yml`).
- **Lokalni dev server:** konfiguracija `popis` u `.claude/launch.json` (port 5174).
- **Baza:** shema je u `supabase/schema.sql`, a promjene u `supabase/migrations/` (pokreću se redom u Supabase SQL editoru).
- U kodu je samo **publishable** ključ Supabasea; sve ovlasti provodi baza (RLS).

---

## 2. Glavni pojmovi

Od većih jedinica prema manjima:

```
Korisnik (račun)
 ├── Moji popisi ── svaki osobni popis je u svojoj skrivenoj "osobnoj grupi"
 │                  (vlasnik + osobe s kojima je podijeljen)
 └── Grupe ──────── grupa ima članove i više popisa
                     └── Popis (vrsta: Za kupovinu | Općenito)
                          └── Stavka
```

| Pojam | Opis |
|---|---|
| **Korisnik** | račun s e-mailom, lozinkom i imenom za prikaz |
| **Grupa** | zajednički prostor (npr. „Obitelj”); svi članovi vide i uređuju sve njezine popise |
| **Osobna grupa** | skrivena grupa iza svakog osobnog popisa; sadrži vlasnika i osobe s kojima je popis podijeljen |
| **Popis** | ima naziv i vrstu; pripada grupi ili je osoban |
| **Stavka** | jedan red na popisu (npr. „Mlijeko”, „Platiti režije”) |
| **Košarica / Odrađeno** | dio popisa s označenim stavkama |
| **Smeće** | obrisani popisi koji se još 1 dan mogu vratiti |

---

## 3. Račun

### Prijava i registracija
| Radnja | Opis |
|---|---|
| **Prijava** | e-mail + lozinka |
| **Novi račun** | ime (do 50 znakova), e-mail, lozinka (najmanje **8** znakova); ako treba, stiže e-mail za potvrdu |
| **Zaboravljena lozinka** | šalje e-mail s poveznicom; nakon klika otvara se ekran **Nova lozinka** |
| **Odjava** | gumb u zaglavlju početnog ekrana |

Ako je korisnik otvorio **poveznicu za poziv** (`?pozivnica=KOD`), kod se pamti dok se ne prijavi ili registrira, a onda ga aplikacija sama pridruži grupi ili podijeljenom popisu.

### Izbornik računa (dodir na ime u zaglavlju)
- **Promjena lozinke:** nova lozinka i ponovni upis (najmanje 8 znakova, moraju se podudarati).
- **Brisanje računa:** uz potvrdu, nepovratno.
  - Brišu se osobni popisi i grupe u kojima je korisnik sam, zajedno sa slikama.
  - Grupe koje dijeli s drugima ostaju. Vlasnik postaje član koji je najdulje u grupi.

---

## 4. Početni ekran

Zaglavlje: **Popisi**, ime korisnika (otvara izbornik računa) i **Odjava**.
Dvije kartice: **Moji popisi** i **Grupe**. Zadnja odabrana kartica se pamti.
Na računalu (≥ 1024 px) popisi su lijevo, a obrazac za novi popis ili grupu desno.

### 4.1 Moji popisi

Osobni popisi korisnika i popisi koje su drugi podijelili s njim.

**Kartica popisa** prikazuje:
- naziv;
- broj otvorenih stavki („5 za kupiti”, „Sve kupljeno”, „3 za odraditi”, „Sve odrađeno”);
- dijeljenje: „podijeljen (N)” za svoj popis, „podijeljen s vama” za tuđi;
- boju lijevog ruba: zelena = Za kupovinu, crna = Općenito.

**Radnje:**
| Radnja | Tko | Opis |
|---|---|---|
| **Novi popis** | svi | naziv (do 60 znakova) + vrsta; nakon kreiranja popis se odmah otvara |
| **Filtriraj po vrsti** | svi | gumbi „Za kupovinu” / „Općenito” s brojem popisa; oba ili nijedan = svi popisi |
| **Premjesti u grupu** | vlasnik | popis prelazi u odabranu grupu (vidi niže) |
| **U smeće** (✕) | vlasnik | popis ide u smeće, može se vratiti 1 dan |
| **Makni** (✕) | osoba s kojom je podijeljen | popis nestaje iz njezinih popisa; ostali ga i dalje vide |
| **Smeće** | vlasnik | gumb na dnu, vidi se samo kad u smeću nešto ima: **Vrati** ili **Obriši** (trajno, sa slikama) |

**Dijeljenje osobnog popisa** (izbornik popisa → *Podijeli popis*):
- poveznica za poziv: **Kopiraj** i **Podijeli** (sustavni izbornik za dijeljenje na mobitelu);
- vlasnik može poništiti staru poveznicu i napraviti novu;
- popis „Tko vidi popis” s ulogama;
- za svaku osobu vlasnik bira **Uređuje** ili **Samo gleda** (zadano: samo gleda);
- vlasnik može osobu **ukloniti**, a osoba može sama **maknuti** popis iz svojih popisa.

**Premještanje u grupu:**
1. Odabir grupe u kojoj je korisnik član.
2. Za svaku osobu koja ima pristup popisu, a nije u toj grupi: **Dodaj u grupu** ili **Ne dodaj** (tada popis više ne vidi).
3. Popis i njegove slike prelaze u grupu, a osobni popis nestaje iz „Moji popisi”.

### 4.2 Grupe

**Kartica grupe** prikazuje naziv, broj članova i oznaku „vlasnik” ako je korisnik vlasnik.

**Radnje na početnom ekranu:** **Nova grupa** (naziv do 60 znakova). Kreator postaje vlasnik.

**Ekran grupe:**
- zaglavlje: natrag, naziv grupe i gumb **članovi** (s brojem članova);
- popisi grupe s filtrom po vrsti;
- obrazac **Novi popis** (naziv + vrsta);
- ✕ na kartici: popis ide u **smeće**;
- **Smeće** grupe: Vrati / Obriši.

**Članovi i postavke grupe:**
| Radnja | Tko |
|---|---|
| Kopiraj / Podijeli poveznicu za poziv | svi članovi |
| Poništi staru i napravi novu poveznicu | vlasnik |
| Ukloni člana | vlasnik |
| Izađi iz grupe | član (nije vlasnik) |
| Obriši grupu (sa svim popisima i slikama) | vlasnik |

Tko otvori poveznicu i prijavi se, postaje član grupe.

---

## 5. Vrste popisa

Vrsta se bira pri kreiranju popisa i **poslije se ne može mijenjati**.

| | **Za kupovinu** (`shopping`) | **Općenito** (`general`) |
|---|---|---|
| Namjena | kupovina u dućanu | zadaci, podsjetnici, sve ostalo |
| Boja ruba kartice | zelena | crna |
| Polja stavke | naziv, opis, **količina**, **dućan**, **cijena**, slika | naziv, opis, **rok**, slika |
| Označena stavka | „U košarici / kupljeno” | „Odrađeno” |
| Brojač | „N za kupiti” | „N za odraditi” |
| Cijene na vrhu | Cijena popisa, Cijena košarice | — |
| Filter po dućanu | da | — |
| Automatsko brisanje označenog | svaki dan u **ponoć** (hrvatsko vrijeme) | stavke odrađene prije više od **7 dana** brišu se **tek uz potvrdu** pri ulasku na popis |

**Općeniti popis – potvrda brisanja starog odrađenog:**
- pri ulasku na popis pojavi se upit „Ukloniti stare odrađene stavke?” s brojem stavki;
- **Ukloni** briše te stavke (sa slikama);
- **Odustani** ne briše ništa, a upit se ponovno pojavljuje tek za **1 dan**. Odgoda se pamti u bazi po korisniku, pa vrijedi na svim njegovim uređajima.

---

## 6. Ekran popisa

**Zaglavlje:** natrag, naziv popisa i izbornik (⋯).

**Izbornik popisa:**
| Stavka izbornika | Kada se vidi |
|---|---|
| Podijeli popis / S kim je podijeljen | osobni popis |
| Premjesti u grupu | osobni popis, samo vlasnik |
| Preimenuj popis | tko smije uređivati |
| Premjesti u smeće | grupni popis ili vlasnik osobnog |
| Zatvori | uvijek |

**Sadržaj ekrana, od vrha:**
1. Brojač otvorenih stavki („N za kupiti” / „N za odraditi”).
2. **Cijene** (samo Za kupovinu, ako neka stavka ima cijenu):
   - **Cijena popisa** = zbroj svih stavki s cijenom;
   - **Cijena košarice** = zbroj samo označenih;
   - cijena stavke se množi s brojem iz količine (bez broja = 1); zbroj se računa u centima.
3. **Filter po dućanu** (samo Za kupovinu, ako stavke imaju dućan):
   - „Svi”, svaki dućan s brojem otvorenih stavki i „Bez dućana”;
   - nova stavka dodana dok je odabran dućan dobiva taj dućan.
4. **Stavke:**
   - neoznačene: najnovije na vrhu;
   - zatim razdjelnik „U košarici / kupljeno (N kom)” ili „Odrađeno (N)”, izgleda kao otrgnuti rub računa;
   - označene: zadnje označena na vrhu košarice.
5. Napomena „Povucite stavku lijevo ili desno za brisanje.”
6. **Ukloni označene (N)** – briše sve označene uz potvrdu.

**Gumb +** (dolje desno; na računalu „+ Dodaj stavku”) otvara obrazac za novu stavku.

Na računalu (≥ 1024 px) stavke su u **dva stupca** bez rupa (masonry), a razdjelnik košarice ide preko cijele širine.

---

## 7. Stavka

### 7.1 Polja

| Polje | Vrsta popisa | Obavezno | Ograničenje | Napomena |
|---|---|---|---|---|
| **Naziv** | obje | da | 1–100 znakova | |
| **Opis** | obje | ne | do 500 znakova | |
| **Količina** | Za kupovinu | ne | do 50 znakova, broj ne smije biti manji od 1 | slobodan tekst („2 kom”, „1,5 kg”); samo broj se prikazuje kao „N kom” |
| **Dućan** | Za kupovinu | ne | do 60 znakova | izbor: „Bilo koji”, poznati dućani, dućani već upisani na tom popisu ili „+ Ostalo…” (vlastiti naziv); upis se usklađuje s postojećim („konzum” → „Konzum”) |
| **Cijena po komadu (€)** | Za kupovinu | ne | 0 – 99 999 999,99; najviše 2 decimale | upis „2,49” ili „2.49” |
| **Rok** | Općenito | ne | datum | istekao rok neodrađene stavke prikazuje se crveno |
| **Slika** | obje | ne | | prije spremanja se smanjuje na najviše 1000 px (JPEG, kvaliteta 0,75) |

Automatski se spremaju: autor (`created_by`), vrijeme kreiranja i izmjene, vrijeme označavanja (`bought_at`) i redoslijed (`sort_at`).

**Poznati dućani** (`src/stores.js`): Konzum, Lidl, Kaufland, Spar, Interspar, Plodine, Tommy, Studenac, Eurospin, Ribola, KTC, NTL, Boso, Trgovina Krk, Metro.

### 7.2 Prikaz stavke

- **Redak naziva:** naziv · količina · „|” · cijena „1,29 € / kom”.
- **Opis.**
- **Meta red:** 📅 rok „do 3. 12. 2026.”, 📍 dućan, 👤 autor.
- **Sličica** lijevo od kvačice; dodir otvara sliku preko cijelog ekrana.
- **Kvačica** za označavanje.
- Označena stavka ima isprekidani rub, prekrižen naziv i sivu sliku.

### 7.3 Radnje sa stavkom

| Radnja | Kako | Napomena |
|---|---|---|
| **Dodaj** | gumb + → obrazac → Spremi | |
| **Uredi** | dodir na stavku | isti obrazac; ima i „Obriši stavku” |
| **Označi / odznači** | kvačica | odmah prelazi u košaricu / odrađeno ili natrag na kraj neoznačenih |
| **Obriši** | povlačenje lijevo ili desno preko 35 % širine, ili „Obriši stavku” u obrascu | 4 sekunde se može **poništiti** („Poništi”) |
| **Dodaj / ukloni sliku** | u obrascu | |
| **Pogledaj sliku** | dodir na sličicu | |

Tko samo gleda (osobni popis bez dopuštenja), ne može označavati, uređivati ni brisati.

---

## 8. Ovlasti

Sve ovlasti provodi baza (Row Level Security), a sučelje skriva radnje koje korisnik ne smije.

| Radnja | Grupa | Osobni popis |
|---|---|---|
| Vidjeti popis i stavke | svi članovi | vlasnik i osobe s kojima je podijeljen |
| Dodavati, uređivati, označavati, brisati stavke | svi članovi | vlasnik i osobe s dopuštenjem „Uređuje” |
| Kreirati popis | svi članovi | — (svaki osobni popis je zaseban) |
| Popis u smeće / vratiti / trajno obrisati | svi članovi | vlasnik |
| Premjestiti u grupu | — | vlasnik |
| Pozivnica: dijeljenje | svi članovi | svi s pristupom |
| Pozivnica: nova (stara prestaje vrijediti) | vlasnik | vlasnik |
| Dopuštenje uređivanja | — | vlasnik |
| Ukloniti člana | vlasnik | vlasnik |
| Izaći / maknuti iz svojih popisa | član | osoba s kojom je podijeljen |
| Obrisati grupu | vlasnik | — |

---

## 9. Automatski procesi i realtime

### Zakazani poslovi u bazi (pg_cron)
| Posao | Kada | Što radi |
|---|---|---|
| `stavke-brisanje-kupljenih` | svaki puni sat | briše stavke **popisa za kupovinu** kupljene prije zadnje ponoći (Europe/Zagreb) |
| `popisi-brisanje-smeca` | svaki sat (7. minuta) | trajno briše popise u smeću dulje od 1 dana |
| `osobni-prazne-grupe` | svaki sat (17. minuta) | briše osobne grupe koje više nemaju popis ni slike za brisanje |

Aplikacija iste stvari radi i sama pri otvaranju ekrana, da se ne čeka posao u bazi.

### Okidači u bazi
- **Označavanje stavke:** baza sama postavlja `bought_at`; odznačena stavka dobiva `sort_at` tako da ide na kraj neoznačenih.
- **Slike stavki koje obriše baza** idu u red `orphan_images`, a aplikacija ih zatim makne iz spremišta.
- **Novi korisnik:** automatski dobiva profil s imenom iz registracije.
- **Uklanjanje člana:** baza šalje obavijest na privatni kanal `user:<id>`.

### Realtime (promjene drugih vide se odmah)
| Što | Gdje se vidi |
|---|---|
| Stavke: nove, izmijenjene, obrisane | ekran popisa |
| Popisi grupe: novi, preimenovani, u smeću | ekran grupe |
| Novi član | obavijest „Ime se pridružuje grupi.” / „Ime sada vidi ovaj popis.” |
| Promjena dopuštenja uređivanja | ekran popisa se osvježi |
| Uklonjen sam iz grupe / popisa | obavijest, a grupa se zatvara |
| Netko je izašao ili je uklonjen | popis članova se osvježi |

Podaci se ponovno učitaju i kad se aplikacija vrati u prvi plan.

### Obavijesti
Kratka poruka na dnu ekrana nestaje nakon **4 s** (ili dodirom). Primjeri: „Popis je u smeću.”, „Lozinka je promijenjena.”, „Poveznica je kopirana.”.

---

## 10. Izgled i animacije

- **Stil „papir i tinta”:** pozadina je zgužvani papir (fiksni sloj), a košarica izgleda kao otrgnuti račun.
- **Prilagodba širini:**
  - mobitel: jedan stupac, donji prozori (sheet);
  - ≥ 768 px: kartice u dva stupca, prozori u sredini ekrana;
  - ≥ 1024 px: obrazac desno, stavke popisa u dva stupca (masonry).
- **Prijelazi među ekranima:** dublje ulazi zdesna, natrag slijeva. Gumb „natrag” na mobitelu zatvara prozore i vraća korak.
- **Animacije:**

| Animacija | Opis |
|---|---|
| Ulazak stavki | stavke uliječu naizmjence slijeva i zdesna; ostale tek kad se do njih skrola |
| Premještanje (FLIP) | stavke i kartice glatko kliznu na novo mjesto; označena stavka prelazi preko ostalih i preko razdjelnika |
| Filtri | stavke ili kartice koje nestaju prvo odigraju izlaz |
| Sužavanje pri skrolanju | stavke u sredini ekrana se malo suze, više što je skrolanje brže; u dva stupca oba se sužavaju prema sredini stranice |
| Odskakivanje na rubovima | na vrhu i kraju popisa daljnje povlačenje malo odmakne sadržaj, koji zatim odskoči natrag |
| Povlačenje za brisanje | stavka prati prst, a ispod se vidi „Obriši” |

Ako je u sustavu uključeno **smanjenje animacija** (prefers-reduced-motion), animacije se ne prikazuju.

---

## 11. Podaci u bazi

Supabase projekt „GroceryList”. Sve tablice imaju uključen RLS.

### Tablice

**`profiles`** – profil korisnika
| Stupac | Tip | Napomena |
|---|---|---|
| `id` | uuid | = `auth.users.id` |
| `display_name` | text | 1–50 znakova |
| `created_at` | timestamptz | |

**`groups`** – grupa ili osobna grupa
| Stupac | Tip | Napomena |
|---|---|---|
| `id` | uuid | |
| `name` | text | 1–60 znakova |
| `kind` | text | `group` ili `personal` |
| `invite_code` | text | jedinstven kod za poveznicu |
| `owner_id` | uuid | vlasnik |
| `created_at` | timestamptz | |

**`group_members`** – članstvo
| Stupac | Tip | Napomena |
|---|---|---|
| `group_id`, `user_id` | uuid | primarni ključ |
| `role` | text | `owner` ili `member` |
| `can_edit` | boolean | dopuštenje uređivanja osobnog popisa (zadano `false`) |
| `joined_at` | timestamptz | |

**`lists`** – popis
| Stupac | Tip | Napomena |
|---|---|---|
| `id` | uuid | |
| `group_id` | uuid | grupa ili osobna grupa |
| `name` | text | 1–60 znakova |
| `kind` | text | `shopping` ili `general`; ne može se mijenjati |
| `deleted_at` | timestamptz | postavljeno = u smeću |
| `created_by`, `created_at` | | |

**`items`** – stavka
| Stupac | Tip | Napomena |
|---|---|---|
| `id` | uuid | |
| `group_id`, `list_id` | uuid | |
| `name` | text | 1–100 znakova |
| `description` | text | do 500 znakova |
| `quantity` | text | do 50 znakova |
| `store` | text | do 60 znakova |
| `price` | numeric(10,2) | ≥ 0, jedinična cijena u € |
| `due_date` | date | rok (općeniti popis) |
| `image_path` | text | `<group_id>/<id>.jpg` u spremištu |
| `bought` | boolean | označeno |
| `bought_at` | timestamptz | postavlja baza |
| `sort_at` | timestamptz | redoslijed neoznačenih; postavlja baza |
| `created_by`, `created_at`, `updated_at` | | |

**`cleanup_snooze`** – odgoda upita za brisanje starog odrađenog
| Stupac | Tip | Napomena |
|---|---|---|
| `user_id`, `list_id` | uuid | primarni ključ; svatko vidi samo svoje |
| `until` | timestamptz | do kada se upit ne prikazuje |

**`orphan_images`** – slike za brisanje iz spremišta (`path`, `group_id`).

### Funkcije (RPC)
| Funkcija | Opis |
|---|---|
| `create_group(group_name)` | nova grupa, pozivatelj je vlasnik |
| `create_personal_list(list_name, list_kind)` | novi osobni popis (s osobnom grupom) |
| `join_group(code)` | pridruživanje preko poveznice |
| `regenerate_invite(gid)` | nova pozivnica (vlasnik) |
| `set_member_can_edit(gid, uid, allow)` | dopuštenje uređivanja (vlasnik osobnog popisa) |
| `trash_list(lid)` / `restore_list(lid)` | u smeće / vrati iz smeća |
| `move_personal_list(lid, target, add_users)` | premještanje osobnog popisa u grupu |
| `groups_deleted_with_account()` | grupe koje nestaju s računom (da se prvo obrišu slike) |
| `delete_account()` | brisanje vlastitog računa |
| `is_member`, `can_edit` (+ `_path`) | provjere ovlasti za RLS i spremište |

### Spremište
Bucket **`item-images`**. Putanja slike počinje id-jem grupe, pa slike smiju čitati samo članovi te grupe, a mijenjati samo oni koji smiju uređivati.

### Migracije
| Br. | Sadržaj |
|---|---|
| `schema.sql` | profili, grupe, članovi, stavke, RLS, spremište |
| 002 | više popisa u grupi |
| 003 | smeće |
| 004 | kupljeno, redoslijed, `orphan_images` |
| 005 | osobni popisi |
| 006 | dopuštenje uređivanja |
| 007, 008 | premještanje u grupu |
| 009 | obavijest izbačenom |
| 010 | brisanje računa |
| 011 | obavijest članovima |
| 012 | kupljeno se briše u ponoć |
| 013 | vrsta popisa, rok stavke |
| 014 | cijena stavke |
| 015 | ponoćno brisanje samo za popise za kupovinu |
| 016 | odgoda upita za brisanje starog odrađenog |

Testovi baze su u `supabase/security-test.sql` i `supabase/test-*.sql`. Svaki završava s `raise exception 'REZULTAT…'`, pa se sve poništi.

---

## 12. Konstante i varijable u kodu

### Pravila i ograničenja
| Konstanta | Vrijednost | Datoteka | Značenje |
|---|---|---|---|
| `MIN_PASSWORD` | 8 | `Auth.jsx` | najmanja duljina lozinke |
| `TRASH_MS` / `TRASH_DAYS_MS` | 24 h | `Groups.jsx`, `GroupView.jsx` | koliko popis ostaje u smeću |
| `UNDO_MS` | 4000 ms | `ListView.jsx` | vrijeme za poništavanje brisanja stavke |
| `DAY` | 86 400 000 ms | `ListView.jsx` | 1 dan (odgoda upita, granica od 7 dana) |
| `SWIPE_RATIO` | 0,35 | `ListView.jsx` | koliki dio širine treba povući za brisanje |
| `STORES` | 15 dućana | `stores.js` | poznati dućani |
| `KINDS` | `shopping`, `general` | `ListKind.jsx` | vrste popisa |
| `IMAGE_BUCKET` | `item-images` | `supabase.js` | spremište slika |
| `resizeImage` | 1000 px, 0,75 | `storage.js` | najveća stranica i JPEG kvaliteta slike |
| `TTL` | 3600 s | `images.js` | trajanje potpisane poveznice na sliku |

### Animacije
| Konstanta | Vrijednost | Datoteka | Značenje |
|---|---|---|---|
| `LEAVE_MS` | 220 ms | `flip.js` | izlazak kartice ili stavke |
| `MOVE_MS` | 450 ms / 500 ms | `flip.js` / `ListView.jsx` | klizanje kartica / stavki |
| `TAB_OUT_MS` | 200 ms | `Groups.jsx` | izlazak pri promjeni kartice |
| `EXIT_MS` | 320 ms | `sheetExit.js` | zatvaranje donjeg prozora |
| `REVEAL_MS` / `REVEAL_STAGGER` | 450 ms / 45 ms | `ListView.jsx` | ulazak stavki / razmak između njih |
| `MASONRY_ROW` / `MASONRY_GAP` | 4 px / 8 px | `ListView.jsx` | mreža za dva stupca |
| `SQUEEZE_MAX` | 0,06 | `ListView.jsx` | najveće sužavanje pri skrolanju, dva stupca |
| `SQUEEZE_MAX_PHONE` | 0,10 | `ListView.jsx` | najveće sužavanje pri skrolanju, jedan stupac |
| `SQUEEZE_SPEED` | 3 px/ms | `ListView.jsx` | brzina pri kojoj je sužavanje najveće |
| `BOUNCE_MAX` / `BOUNCE_MS` | 80 px / 520 ms | `ListView.jsx` | odmak i trajanje odskakivanja |

### Spremljeno u pregledniku (localStorage)
| Ključ | Značenje |
|---|---|
| `popis:kartica` | zadnja kartica početnog ekrana (`popisi` / `grupe`) |
| `popis:grupa` | zadnja otvorena grupa |
| `popis:popis` | zadnji otvoreni popis |
| `popis:osobni` | je li zadnji popis osoban (`1`) |
| `popis:pozivnica` | kod pozivnice dok se korisnik ne prijavi |

Uz to Supabase u localStorageu čuva sesiju prijave.

---

## 13. Struktura projekta

```
src/
  main.jsx           ulazna točka
  App.jsx            navigacija među ekranima, pozivnice, privatni realtime kanal, obavijesti
  Auth.jsx           prijava, registracija, zaboravljena i nova lozinka
  Account.jsx        promjena lozinke, brisanje računa
  Groups.jsx         početni ekran: Moji popisi, Grupe, smeće
  GroupView.jsx      ekran grupe: popisi, smeće
  GroupSettings.jsx  članovi, pozivnica, dopuštenja, izlazak, brisanje grupe
  MoveToGroup.jsx    premještanje osobnog popisa u grupu
  ListView.jsx       ekran popisa: stavke, košarica, cijene, filter, animacije, povlačenje
  ItemForm.jsx       obrazac stavke (polja ovise o vrsti popisa)
  ListKind.jsx       izbor i filter vrste popisa
  ConfirmDialog.jsx  prozor za potvrdu
  price.js           cijene i količine
  stores.js          poznati dućani
  images.js          slike: poveznice, brisanje, čišćenje
  storage.js         smanjivanje slike, nasumični id
  flip.js            FLIP animacija kartica
  sheetExit.js       animirano zatvaranje donjih prozora
  nav.js             povijest i gumb natrag
  supabase.js        klijent, prijevod grešaka, obavijesti o članovima
  Icon.jsx           ikone
  index.css          sav stil
supabase/
  schema.sql, migrations/, test-*.sql
```

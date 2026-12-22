# Hem: lägen och vad som visas när

Hur startsidan (`app/(app)/page.tsx`) väljer vad den visar. Allt avgörs på servern vid varje sidhämtning. Sidan hämtas om när ett värde i hemmet ändras (högst var 3:e s, annars var 5:e min, `LiveRefresh`) och när man drar ned eller trycker Uppdatera. I webbläsaren ändras bara nedräkningar ("Gå om 4 min"), nattläget och valet av avgång.

Tre saker styr sidan:

1. **Läget** (resa, jobbet, hemma eller inget) ur position och resplan.
2. **Klockan och veckodagen** (riktning, helg, natt).
3. **Dashboardens inställningar** (Vercel-variabler och Inställningar).

## 1. Dashboardernas inställningar

| Variabel | Fredrik | Ulrika |
|---|---|---|
| `HOME_KPI=1` (nyckeltal överst) | ja | ja |
| `HOME_FOCUS_WIDE=1` (tröghet, bred resa) | ja | ja |
| `HOME_FOCUS=calendar` | nej | ja |
| Pendling | tåg (ResRobot, Trafikverket) | bil (`COMMUTE=road`) |
| Jobbet | `transitGoal()` | `DEFAULT_DESTINATION` |
| Vägläget (väg 56/E18) | av | på (`settings.road`) |

`HOUSEHOLD` anger vems position som räknas (förnamnet i Life360).

## 2. Läget

`homeFocus` i `lib/home-focus.ts`, testad. Det första som stämmer gäller:

**Resa** om något av detta gäller:

- Man sitter på tåget, bekräftat, enligt tågets GPS eller gissat ur positionen.
- Dagens resa pågår, från 20 min före avgång till ankomst.
- Positionen visar att minst en sträcka i resplanen är avklarad.
- Life360 säger att man kör bil.
- Det är högst 20 min kvar tills man ska gå, eller man är högst 15 min sen (`LEAVE_SOON_MIN`). Tiden räknas från Dagens resa före avgång, annars från nästa kollektivresa. Kollektivresan planeras bara hos Fredrik och bara på arbetsdagar (inte helg eller röda dagar).

**Jobbet:** positionen ligger inom 400 m från jobbet. Hos Ulrika gäller i stället att bilresan är "framme" (`homeGoal.atGoal`).

**Hemma:** positionen ligger inom 400 m från hemmet.

**Inget läge:** inget av ovan, till exempel utan position eller någon annanstans.

Positionen kommer från mobilen, Life360 eller Apple Watch, i den ordningen, och får vara högst 12 h gammal. Den uppdateras bara vid förflyttning, så en gammal position hemma betyder att man är kvar hemma.

**Tröghet** (`HOME_FOCUS_WIDE=1`, `holdFocus`): ett nytt läge måste ha gällt i 3 min innan sidan byter, så att den inte hoppar när positionen pendlar kring 400-metersgränsen. Byte till resa sker direkt. Minnet ligger i kakan `hem_fokus` och går ut efter 10 min.

## 3. Vad läget ändrar

### Kortet i fokus

| Läge | Kort i fokus |
|---|---|
| Resa | Dagens resa eller pendlingskortet |
| Jobbet | Egna kalendern |
| Hemma | Hemmet-kortet |
| Inget | Ulrika: kalendrarna först. Fredrik: vanlig ordning |

- **Mobil:** kortet flyttas direkt under klockan, varningarna och närvaron (`order-2`).
- **Dator:** kortet stannar på sin plats och får en bärnstensram (`.i-fokus`).
- **Dator med resa i fokus** (`HOME_FOCUS_WIDE=1`): resekorten läggs i en egen rad över mitten och höger. Kalendrarna sträcker sig då över två rader.

### Nyckeltalen överst (`HOME_KPI=1`)

| Läge | Ruta 1 | Ruta 2 | Ruta 3 |
|---|---|---|---|
| Resa | Framme/Hemma (tid) | Nästa steg | Nästa händelse |
| Jobbet | Nästa händelse | Ute | Gå hem |
| Hemma/inget | Ute | Inne (snitt) | Nästa händelse |

- Ett nyckeltal utan data visas inte. "Gå hem" finns bara när hemresan är planerad kollektivt, alltså hos Fredrik. Nästa händelse är den första i kalendern inom 36 h.
- **Färg:** Ute och Inne blir blå när det är kallt och röda när det är varmt (`tempColor`).
- **Larm** (röd ruta, pulserande siffra): ute under −15° eller från 30°, inne under 10° eller från 32°. Även när första steget eller "Gå hem" har passerat utan att man gått.

## 4. Klockan och veckodagen

| När | Vad händer |
|---|---|
| Före 12 | Pendlingen gäller resan mot Stockholm (`direction()`) |
| Från 12 | Pendlingen gäller resan hem |
| Hemma efter 12 | Listan visar avgångar från Eskilstuna C, inga varningar för tågen hem (`listDir`) |
| Söndag från 12 | Måndagens tåg från 06:00 |
| Fre 20 – sön 12 | Helg: Trafik-kort i stället för pendling, inga tågvarningar (`isWeekend`) |
| 04–09 | Hälsningen "Godmorgon", annars "Hej" |
| 22–06, skärm ≥ 768 px | Nattläge: dämpad klocka, ute och antal varningar, se avsnitt 7 |

## 5. Resekorten (mitten)

### Kortet "Resa · plats" (TomTom)

Visas för nästa kalenderhändelse med plats 1–400 km bort (de tre första kommande).

- Utan sådan händelse visas restiden till `DEFAULT_DESTINATION`, arbetsdagar 05–12. Det gäller Ulrika.
- Kortet döljs när helgkortet redan visar resan och när man säkert sitter på tåget.

### Pendlingskortet hos Fredrik (tåg)

Det första som stämmer i listan gäller:

1. **Dagens resa vald:** Dagens resa ersätter pendlingen resten av dagen. Tåget söks eller gissas inte då.
2. **Helg:** Trafik-kortet visas, mot nästa händelse med plats 3–250 km bort, annars vägarna inom 2 mil.
3. **På jobbet före 12:** ett litet kort med texten "Hemresan visas från 12:00".
4. **På tåget, säkert** (bekräftat eller tågets GPS):
   - rubriken "På väg hem/till jobbet"
   - måltiden stort
   - var tåget är
   - resten av resan
5. **Troligen på tåget** (gissat): tåg som är på väg och avgångar inom 20 min, var och en med knappen "Det här".
6. **Just gått** (högst 20 min sedan, inte hemma): frågan "Sitter du på …?".
7. **Vald avgång** (hushållets val, `commute_pick`):
   - nästa steg stort ("Gå om 11 min")
   - sträckorna
   - tåget, med avgången före och efter
8. **Annars:** upp till fyra avgångar att välja bland, där förslaget har knappen Bekräfta.

Tåg man inte hinner till från platsen där man är tas bort ur listan.

### Trafik-kortet hos Ulrika (bil)

- **Vid jobbet före 12:** "På jobbet · Hemresan visas från 12:00".
- **Annars:** bilresan till jobbet eller hem med tiden framme och läget på vägen. Kör hon, står "Du kör".

## 6. Varningsraden

Varningsraden visas bara när något händer.

- Den viktigaste varningen ligger först i bärnsten eller rött, och övriga dämpas bakom "+N".
- Antalet varningar visas också i nattläget.

| Varning | Visas när |
|---|---|
| Homey skickar ingen data | Inget värde på 30 min |
| Polisen | Allvarlig händelse i närheten senaste 3 h |
| Kommunen | Nytt ärende i området senaste 3 dygnen |
| Tåg | Inställt eller ≥ 10 min sent inom 3 h i aktuell riktning, inte helg |
| Väg | Bara med vägläget på |
| Halka hemma | Vägbanan kall, om pendlingen inte redan varnar |
| SMHI | Vädervarningar |
| Fukt | För hög luftfuktighet |
| Ersättning | Tågresor att begära ersättning för |

## 7. Skärmstorlek

| Bredd | Upplägg |
|---|---|
| Under 768 px (mobil) | En kolumn, ordningen styrs av läget. Inget nattläge. Garmin-korten visas. |
| 768 px och uppåt (surfplatta) | Två kolumner, nattläge 22–06 |
| 1024 px och uppåt (dator) | Tre kolumner: kalendrar till vänster, resor och Ute i mitten, Hemmet och Elpris till höger |
| Läge Stor (`cols2`) | Två kolumner: NU och HEMMET till vänster, HÄRNÄST till höger. Sidan scrollar. |

**Nattläge** (`HomeShell`):

- Tryck, skroll eller en tangent håller skärmen vaken i 5 min.
- Vyn flyttas några pixlar varje timme mot inbränning.

**Snabbval** ligger fast längst ned i alla lägen.

## 8. Felsöka "varför visar den X?"

- **Fel läge?**
  - Kontrollera positionens ålder (högst 12 h, 10 min för resplanen).
  - Kontrollera avståndet: hem och jobb räknas inom 400 m.
  - Med tröghet: vänta 3 min, eller radera kakan `hem_fokus`.
- **Resa slår inte till?**
  - Kräver en planerad kollektivresa (gå om högst 20 min), Dagens resa, att man kör enligt Life360 eller att man är på tåget.
  - Ulrika har ingen kollektiv plan, så hos henne slår resa bara till när hon kör eller har Dagens resa.
- **Långsam sida?** Vercel-loggen `Hem …` visar millisekunder per steg (`data1`, `kalender-nasta`, `helg`, `kollektiv`, `tagslage`, `vidare`, `klar`).

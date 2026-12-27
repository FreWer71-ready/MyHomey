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
- Dagens resa är vald, kollektivt eller med bil, från valet till ankomsten (V2.23.0).
- Positionen visar att minst en sträcka i resplanen är avklarad.
- Life360 säger att man kör bil.
- En avgång är vald i pendlingskortet (Bekräfta eller Välj). Valet gäller tills tåget är framme, även om positionen inte har hittat tåget (`activePick` i `lib/home-kpi.ts`, V2.22.0).

Utan vald avgång blir det inte resa bara för att det snart är dags att gå. Före V2.22.0 räckte det med 20 min kvar till nästa planerade kollektivresa.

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

### Rutorna överst (`HOME_KPI=1`, V2.22.0)

Klockan står alltid först och utetemperaturen tvåa (`kpiKeys` i `lib/home-kpi.ts`).

| Läge | Ruta 3 | Ruta 4 |
|---|---|---|
| Hemma/inget | Inne (snitt) | Ljudnivå (dB) |
| Resa | Nedräkning | Framme/Hemma (tid) |
| Jobbet | Nästa möte | Förslag på tåg hem |

- **Ljudnivå:** senaste sparade värdet (medel över 5 min, högst 15 min gammalt) från enheten som mäter (se Ljudnivå i `CLAUDE.md`). På den enheten uppdateras siffran varje sekund (händelsen `myhomey:ljud`). Ordet under följer nivån: tyst, lugnt, samtal, högt.
- **Nedräkning** (tickar i webbläsaren, `KpiCountdown`):
  - Före avresan räknar den ned till nästa steg i resplanen eller Dagens resa, till exempel "12 min · Gå till Eskilst. C" eller "Åk till Västerås" för bil.
  - Under en sträcka räknar den ned till sträckans ankomst ("Framme Sthlm C"). En bilresa och en promenad som positionen visar har börjat räknas som pågående.
  - På tåget, med bil eller när det valda tåget har gått räknar den ned till ankomsten ("Hemma om").
  - Har första steget passerat utan att man gått blir rutan röd.
- **Förslag på tåg hem:** samma tåg som pendlingskortet föreslår, alltså det första man hinner till (`suggestTrain`), med spår och försening. Det visas bara när listan gäller hemresan, från 12, så före 12 på jobbet visas tre rutor.
- **Färg:** Ute och Inne blir blå när det är kallt och röda när det är varmt (`tempColor`).
- **Larm** (röd ruta, pulserande siffra): ute under −15° eller från 30°, inne under 10° eller från 32°, eller när första steget har passerat utan att man gått.
- **Korta ortnamn** (`shortStop`, `shortLine`): "Stockholm C" blir "Sthlm C", "Eskilstuna C" blir "Eskilst. C", "Regionaltåg 914" blir "Tåg 914" och landsnamn inom parentes tas bort. Gäller rutorna och tågraderna i pendlingskortet.
- En ruta utan data visas inte. Med ett udda antal rutor går klockan över hela bredden i mobilen.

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

### Ordning: vädret före trafiken

Ute-kortet ligger före Trafik-korten (helgens och Ulrikas) på mobil och dator. Undantag: i läget resa ligger trafiken först. Korten Resa, Dagens resa och Pendling ligger kvar före vädret.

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
  - Kräver en vald avgång, en vald Dagens resa (även bil), att man kör enligt Life360 eller att man är på tåget.
  - Ulrika har inga tåg att välja, så hos henne slår resa bara till när hon kör eller har Dagens resa.
- **Långsam sida?** Vercel-loggen `Hem …` visar millisekunder per steg (`data1`, `kalender-nasta`, `helg`, `kollektiv`, `tagslage`, `vidare`, `klar`).

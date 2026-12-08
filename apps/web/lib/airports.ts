// Flygplatser för flyghistoriken: IATA, namn, stad (svenska och engelska varianter för kalendern), läge, land, EU/EES.
// Kompakt lista över vanliga resmål från Sverige; flyg till/från andra platser får närmaste kända eller koordinaterna.
import { km, type LatLon } from './trip.ts';

export type Airport = { code: string; name: string; city: string[]; at: LatLon; cc: string };

// code|namn|städer (komma)|lat|lon|land
const RAW = `ARN|Stockholm Arlanda|Stockholm,Arlanda|59.6519|17.9186|SE
BMA|Stockholm Bromma|Bromma|59.3544|17.9417|SE
NYO|Stockholm Skavsta|Skavsta,Nyköping|58.7886|16.9122|SE
VST|Västerås|Västerås,Vasteras|59.5894|16.6336|SE
GOT|Göteborg Landvetter|Göteborg,Goteborg,Gothenburg|57.6628|12.2798|SE
MMX|Malmö|Malmö,Malmo|55.5363|13.3762|SE
LLA|Luleå|Luleå,Lulea|65.5438|22.1220|SE
UME|Umeå|Umeå,Umea|63.7918|20.2828|SE
OSD|Åre Östersund|Östersund,Ostersund,Åre|63.1944|14.5003|SE
KRN|Kiruna|Kiruna|67.8220|20.3368|SE
VBY|Visby|Visby,Gotland|57.6628|18.3462|SE
SDL|Sundsvall|Sundsvall|62.5281|17.4439|SE
CPH|Köpenhamn Kastrup|Köpenhamn,Copenhagen,Kobenhavn|55.6180|12.6561|DK
BLL|Billund|Billund|55.7403|9.1518|DK
OSL|Oslo Gardermoen|Oslo|60.1939|11.1004|NO
BGO|Bergen|Bergen|60.2934|5.2181|NO
TRD|Trondheim|Trondheim|63.4578|10.9240|NO
HEL|Helsingfors|Helsingfors,Helsinki|60.3172|24.9633|FI
RIX|Riga|Riga|56.9236|23.9711|LV
TLL|Tallinn|Tallinn|59.4133|24.8328|EE
VNO|Vilnius|Vilnius|54.6341|25.2858|LT
KEF|Reykjavik Keflavik|Reykjavik,Keflavik|63.9850|-22.6056|IS
LHR|London Heathrow|London,Heathrow|51.4700|-0.4543|GB
LGW|London Gatwick|Gatwick|51.1537|-0.1821|GB
STN|London Stansted|Stansted|51.8860|0.2389|GB
MAN|Manchester|Manchester|53.3537|-2.2750|GB
EDI|Edinburgh|Edinburgh|55.9500|-3.3725|GB
DUB|Dublin|Dublin|53.4213|-6.2701|IE
AMS|Amsterdam Schiphol|Amsterdam|52.3105|4.7683|NL
BRU|Bryssel|Bryssel,Brussels,Bruxelles|50.9014|4.4844|BE
CDG|Paris Charles de Gaulle|Paris|49.0097|2.5479|FR
ORY|Paris Orly|Orly|48.7262|2.3652|FR
NCE|Nice|Nice|43.6584|7.2159|FR
FRA|Frankfurt|Frankfurt|50.0379|8.5622|DE
MUC|München|München,Munich,Munchen|48.3537|11.7750|DE
BER|Berlin|Berlin|52.3667|13.5033|DE
HAM|Hamburg|Hamburg|53.6304|9.9882|DE
DUS|Düsseldorf|Düsseldorf,Dusseldorf|51.2895|6.7668|DE
ZRH|Zürich|Zürich,Zurich|47.4582|8.5555|CH
GVA|Genève|Genève,Geneva,Geneve|46.2381|6.1090|CH
VIE|Wien|Wien,Vienna|48.1103|16.5697|AT
PRG|Prag|Prag,Prague,Praha|50.1008|14.2600|CZ
WAW|Warszawa|Warszawa,Warsaw|52.1657|20.9671|PL
GDN|Gdańsk|Gdańsk,Gdansk|54.3776|18.4662|PL
KRK|Kraków|Kraków,Krakow|50.0777|19.7848|PL
BUD|Budapest|Budapest|47.4398|19.2611|HU
MAD|Madrid|Madrid|40.4983|-3.5676|ES
BCN|Barcelona|Barcelona|41.2974|2.0833|ES
AGP|Málaga|Málaga,Malaga|36.6749|-4.4991|ES
ALC|Alicante|Alicante|38.2822|-0.5582|ES
PMI|Palma de Mallorca|Palma,Mallorca|39.5517|2.7388|ES
LPA|Gran Canaria|Gran Canaria,Las Palmas|27.9319|-15.3866|ES
TFS|Teneriffa Syd|Teneriffa,Tenerife|28.0445|-16.5725|ES
LIS|Lissabon|Lissabon,Lisbon,Lisboa|38.7742|-9.1342|PT
FAO|Faro|Faro|37.0144|-7.9659|PT
FCO|Rom Fiumicino|Rom,Rome,Roma|41.8003|12.2389|IT
MXP|Milano Malpensa|Milano,Milan|45.6306|8.7281|IT
VCE|Venedig|Venedig,Venice,Venezia|45.5053|12.3519|IT
NAP|Neapel|Neapel,Naples,Napoli|40.8860|14.2908|IT
ATH|Aten|Aten,Athens|37.9364|23.9445|GR
CHQ|Chania|Chania,Kreta,Crete|35.5317|24.1497|GR
RHO|Rhodos|Rhodos,Rhodes|36.4054|28.0862|GR
LCA|Larnaca|Larnaca,Cypern|34.8751|33.6249|CY
SPU|Split|Split|43.5389|16.2980|HR
DBV|Dubrovnik|Dubrovnik|42.5614|18.2682|HR
IST|Istanbul|Istanbul|41.2753|28.7519|TR
AYT|Antalya|Antalya|36.8987|30.8005|TR
DXB|Dubai|Dubai|25.2532|55.3657|AE
DOH|Doha|Doha|25.2731|51.6081|QA
BKK|Bangkok|Bangkok|13.6900|100.7501|TH
HKT|Phuket|Phuket|8.1132|98.3169|TH
SIN|Singapore|Singapore|1.3644|103.9915|SG
JFK|New York JFK|New York|40.6413|-73.7781|US
EWR|Newark|Newark|40.6895|-74.1745|US
ORD|Chicago|Chicago|41.9742|-87.9073|US
LAX|Los Angeles|Los Angeles|33.9416|-118.4085|US
MIA|Miami|Miami|25.7959|-80.2870|US
YYZ|Toronto|Toronto|43.6777|-79.6248|CA`;

export const AIRPORTS: Airport[] = RAW.split('\n').map((l) => {
  const [code, name, city, lat, lon, cc] = l.split('|');
  return { code, name, city: city.split(','), at: { lat: +lat, lon: +lon }, cc };
});

/** EU/EES + Schweiz (EU261 gäller flyg från dessa, och till dem med EU-bolag). */
export const EU = new Set(['SE', 'DK', 'NO', 'FI', 'IS', 'LV', 'EE', 'LT', 'IE', 'NL', 'BE', 'FR', 'DE', 'CH', 'AT', 'CZ', 'PL', 'HU', 'ES', 'PT', 'IT', 'GR', 'CY', 'HR']);

export const byCode = (code: string) => AIRPORTS.find((a) => a.code === code.toUpperCase()) ?? null;

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
/** Flygplats ur ett stadsnamn ("Köpenhamn", "Copenhagen"); första träffen i listan (största flygplatsen först). */
export const byCity = (name: string) => {
  const n = fold(name.trim());
  return n ? AIRPORTS.find((a) => a.city.some((c) => fold(c) === n)) ?? null : null;
};

/** Närmaste flygplats inom `maxKm`. */
export function nearestAirport(at: LatLon, maxKm = 60): Airport | null {
  let best: Airport | null = null, bd = maxKm;
  for (const a of AIRPORTS) { const d = km(at, a.at); if (d <= bd) { best = a; bd = d; } }
  return best;
}

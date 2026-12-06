# Trandvine (eget Supabase-projekt `vpmvqipfrpmageillexg`)

Triggerfunktionen `public.myhomey_push_cellar()` i Trandvines databas skickar vinkällaren till `wine-ingest` här (pg_net, `x-wine-secret`),
bara för Fredriks konto. Sedan V1.33.0 skickas även flasklistan (`bottles`: id, namn, producent, årgång, druvor, färg, antal, drickfönster),
som sparas i `wine_cellar.bottles` och visas på sidan Vinkällaren (`/vin`). Migrationen `myhomey_push_cellar_bottles` ligger i Trandvines
databas (inte i någon av repona); ändras funktionen, gör det med `create or replace` och behåll fälten ovan.

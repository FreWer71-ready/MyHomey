-- Flasklistan från Trandvine (id, namn, producent, årgång, druvor, färg, antal) för vinlistan i appen.
alter table public.wine_cellar add column if not exists bottles jsonb;

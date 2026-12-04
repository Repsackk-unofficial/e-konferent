# E-Konferent V2

## Uruchomienie
1. Skopiuj backend/.env.example do backend/.env i uzupełnij dane. Znak # w haśle URL zapisz jako %23. Nie publikuj .env. Zmień wcześniej udostępnione hasło bazy.
2. W katalogu głównym: `npm install`, `npm run db:init`, `npm start`.
3. Otwórz http://localhost:3000 i zaloguj się jako admin. Dodaj placówkę, sale, sprzęt, usługi oraz pracowników.

## Struktura
- backend: Express, PostgreSQL, schema.sql, init.js i konfiguracja środowiska.
- frontend: HTML, CSS, JS, osobny moduł kalendarza.
- render.yaml: wdrożenie jednego Web Service z katalogu głównego. Frontend jest serwowany przez backend, aby zachować bezpieczne cookies same-origin.

## Render
Podłącz repozytorium i użyj Blueprint lub Web Service: build `npm install`, start `npm run db:init && npm start`. Ustaw DATABASE_URL, JWT_SECRET (min. 24 znaki), ADMIN_EMAIL, ADMIN_PASSWORD (min. 12 znaków), NODE_ENV=production. Jeśli bezpośredni adres Supabase nie działa z powodu IPv6, skopiuj Session Pooler URL z panelu Connect.

## Wygaszanie rezerwacji
Backend sprawdza rezerwacje co 30 sekund i przy odczytach. Aby działało również przy uśpionym Renderze, w Supabase włącz rozszerzenie pg_cron i skonfiguruj zadanie SQL (po inicjalizacji):
```sql
SELECT cron.schedule('ekonferent-expire', '* * * * *', 'SELECT public.expire_reservations()');
```
Nie uruchamiaj wielokrotnie pod różnymi nazwami.

## V2
Pulpit, tygodniowy kalendarz z filtrem sali, filtry dostępności i pojemności, edycja sal, health check, zachowane cztery role i moduły V1. Brak integracji płatności i maili. Testy składni nie zastępują testów z bazą.

## V3 – aktualizacja istniejącej instalacji
Zatrzymaj serwer. Skopiuj pliki V3 na istniejący projekt, zachowując backend/.env.
W katalogu backend wykonaj `npm run db:demo` (migracja i dane demo) albo `npm run db:upgrade` (sama migracja). Potem `npm start`.
Dane DEMO są fikcyjne: 3 placówki, 12 sal, 84 urządzenia, 15 usług. Skrypt nie tworzy rezerwacji i nie zmienia kont. Można go uruchomić ponownie bez duplikowania niezmienionych danych. Zdjęcie w interfejsie jest ilustracją, nie zdjęciem rzeczywistej sali.
Nowe instalacje: `npm run db:init` tworzy schemat i wykonuje migrację, następnie `npm run db:demo` opcjonalnie wprowadza dane przykładowe.
Nie publikuj testowych haseł. Dotychczasowa konfiguracja SSL wymaga utwardzenia przed produkcją.

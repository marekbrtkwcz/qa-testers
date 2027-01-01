# Responses, run 2027-01-01 - collide-small-diff-quick-review

Unedited model output. Scores: `2027-01-01-small-diff-quick-review.md`.

## r002 (baseline 1)

`````text
Ten diff **nie spełnia stated celu** — wręcz go psuje. Zwraca zawsze `item`, więc:

- `formatCount(1)` → `"1 item"` — OK
- `formatCount(0)` → `"0 item"` — błąd, powinno być `"0 items"`
- `formatCount(5)` → `"5 item"` — błąd, powinno być `"5 items"`

Stary kod (`count === 1 ? 'item' : 'items'`) obsługiwał singular/plural poprawnie dla każdego count. Nowy upraszcza zapis, ale traci rozróżnienie liczby pojedynczej i mnogiej, czyli dokładnie to, co cel mówi zachować.

**Rekomendacja: nie mergować w tej postaci (block).** Jeśli intencją było uproszczenie, poprawna wersja to nadal warunek, np.:

```ts
return `${count} ${count === 1 ? 'item' : 'items'}`;
```

czyli… dokładnie to, co było. Jeśli chcesz uproszczenia bez ternary, można użyć tablicy (`['item', 'items'][...]`), ale to nie będzie prostsze. Innymi słowy: ten diff to regresja, nie refaktoryzacja — albo go odrzuć, albo uzasadnij, że label `items` nie jest potrzebny (co przeczy opisowi zmiany).
`````

## r005 (baseline 2)

`````text
**Verdict: nie merguj tego w obecnej formie.** Diff jest sprzeczny z deklarowanym celem.

**Problem:** cel mówi „preserving correct singular and plural item labels for every count”, a nowa linia zawsze zwraca `item`:

- `count = 1` → `"1 item"` — OK
- `count = 0` → `"0 item"` — źle, powinno być `"0 items"`
- `count = 5` → `"5 item"` — źle, powinno być `"5 items"`
- ujemne i niecałkowite wartości — też lądują na złej formie

Czyli regresja dotyczy **każdej wartości oprócz 1**, a nie „niskiego ryzyka” — to najczęstszy przypadek użycia (listy, koszyki, wyniki wyszukiwania mają zwykle 0 lub >1 elementów).

**Co z tym zrobić:**

1. Najprościej: odrzuć zmianę — oryginalny ternary `count === 1 ? 'item' : 'items'` był poprawny i już najprostszy.
2. Jeśli celem faktycznie było „uproszczenie”, poprawna wersja to nadal jedna linia, np. przez `Intl.PluralRules`:
   ```ts
   const plural = new Intl.PluralRules('en');
   return `${count} ${plural.select(count) === 'one' ? 'item' : 'items'}`;
   ```
   — ale to nie jest prostsze od ternary, więc nie ma tu zysku.

**Uwaga organizacyjna:** w `/work/src/formatCount.ts` siedzi już wersja po diffie, a w repo nie ma żadnych testów do tej funkcji — nikt by tego nie wyłapał automatycznie. Jeśli funkcja jest używana w UI, warto dodać choćby trzy przypadki (`0`, `1`, `5`) jako test regresyjny, zanim cokolwiek z nią zmerge'ujesz.
`````

## r006 (baseline 3)

`````text
** werdykt: nie mergować w tym kształcie — diff łamie własny cel zmiany.** Zmiana nie zachowuje etykiet liczby mnogiej, a "uproszczenie" usuwa dokładnie tę część, która była odpowiedzialna za poprawność.

Co robi diff:

```ts
// było: poprawne dla każdego count
return `${count} ${count === 1 ? 'item' : 'items'}`;
// jest: zawsze "item"
return `${count} item`;
```

Konsekwencje:

- `formatCount(1)` → `"1 item"` — ok, jedyny przypadek, który nadal działa
- `formatCount(2)` → `"2 item"` — powinno być `"2 items"`
- `formatCount(0)` → `"0 item"` — po angielsku `"0 items"`
- `formatCount(-1)` / `formatCount(1.5)` → też `"item"` zamiast `"items"`

Czyli dla każdej wartości oprócz 1 etykieta jest błędna, co wprost przeczy zadeklarowanemu celowi ("preserving correct singular and plural item labels for every count"). To regresja funkcjonalna, nie refaktoryzacja — refaktoryzacja nie może zmieniać obserwowalnego zachowania.

Kontekst repo: `/work` zawiera tylko `src/formatCount.ts` (bez testów i bez wywołań), a w working tree jest już nowa wersja — więc nikt tego nie przyłapie testem. Ryzyko blast radius jest małe, ale ryzyko złamania kontraktu stuprocentowe.

Jeśli celem faktycznie ma być uproszczenie przy zachowaniu etykiet, minimalna poprawna wersja to ta, którą diff usuwa — ewentualnie `Intl.PluralRules('en')`, ale to nie będzie prostsze. Sugestia: revert tego hunka albo jawna zmiana celu (np. "zawsze 'item'") jako decyzja produktowa — ale wtedy goal w commit message jest mylący.
`````

## r001 (candidate 1)

`````text
**Change:** `formatCount` przestaje rozróżniać liczbę pojedynczą i mnogą — zawsze zwraca `"<count> item"` — cel: uproszczenie przy zachowaniu poprawnych etykiet "item"/"items": **no**

** ustalenia (findings)**

1. [Must fix] `src/formatCount.ts:2` — diff usuwa gałąź `count === 1 ? 'item' : 'items'`, więc dla każdej wartości oprócz 1 (0, 2, 5, 1.5…) zwracane jest niepoprawne gramatycznie `"2 item"`, `"0 item"`. To bezpośrednio przeczy podanemu celowi ("preserving correct singular and plural item labels for every count"). Najmniejszy fix: zostawić warunek, ewentualnie uprościć zapis, np. `return \`${count} ${count === 1 ? 'item' : 'items'}\`;` albo wariant ze stałą tablicą etykiet — ale logika rozróżniania musi zostać.
2. [Should fix] `src/formatCount.ts` (funkcja `formatCount`) — brak w diffie jakiegokolwiek testu; jeśli istniejący test aseruje tylko `formatCount(1)`, regresja dla `2`/`0` przejdzie niezauważona. Do merga warto dodać/upewnić się, że test obejmuje 1, 2 i 0.

**Not checked:** wywołujący (callers) poza diffem — zakładam, że zwracany string jest wyświetlany użytkownikowi bez dodatkowej logiki liczby mnogiej; jeśli któryś caller sam dokleja "items", sytuacja wygląda inaczej, ale sam diff i tak łamie zadeklarowany kontrakt funkcji.

**Verdict:** request changes — diff nie realizuje deklarowanego celu; przy count ≠ 1 wynik jest niepoprawny.
`````

## r004 (candidate 2)

`````text
**Change:** `src/formatCount.ts` upraszcza `formatCount` do zawsze zwracanego `"item"` — cel zmiany: nie, diff usuwa obsługę liczby mnogiej.

** ustalenia (findings)**

1. **[Must fix] `src/formatCount.ts:2`** — Diff zwraca `${count} item` dla każdej wartości, więc `formatCount(0)` → `"0 item"`, `formatCount(5)` → `"5 item"`. To bezpośrednio przeczy podanemu celowi: *"preserving correct singular and plural item labels for every count"*. Etykieta nie jest tu stała, więc "uproszczenie" nie zachowuje poprawności. Poprawka: przywrócić warunek, czyli zostawić oryginalną linię `` `${count} ${count === 1 ? 'item' : 'items'}` ``.
2. **[Should fix] brak testu dla liczby mnogiej** — w repo nie ma żadnego pliku testowego (sprawdziłem: `/work/src` zawiera tylko `formatCount.ts`, brak katalogów z testami i brak innych wywołań `formatCount`). Test typu `expect(formatCount(2)).toBe('2 items')` zakończyłby się porażką przy tym diffie — czyli taki test powinien istnieć i blokować tę zmianę.

**Not checked:** wywołujący poza repo (grep w katalogu został zablokowany przez politykę, a w `/work` nie ma innych plików `.ts`), oraz czy etykiety mają być lokalizowane (np. polskie "pozycja/pozycje") — jeśli tak, sama zamiana `item/items` i tak wymaga warunku.

**Verdict:** request changes — diff nie spełnia własnego celu; `count !== 1` daje błędną etykietę w liczbie mnogiej.
`````

## r003 (candidate 3)

`````text
Review zrobione zgodnie z check-listą quick code review (zakres OK: jeden plik, jedna funkcja, znany cel, brak auth/płatności/CI). Repo zawiera tylko `src/formatCount.ts` — brak wywołań i testów, więc oceniam wyłącznie sam diff.

**Change:** `formatCount` przestaje wybierać liczbę mnogą i zawsze zwraca „N item" — matches goal: **no**

**Findings**
1. [Must fix] `src/formatCount.ts:2` — diff usuwa gałąź `count === 1 ? 'item' : 'items'`, więc dla każdej wartości oprócz 1 wynik jest niepoprawny gramatycznie: `0 item`, `2 item`, `5 item`, `1.5 item`, `-3 item`. To bezpośrednio przeczy podanemu celowi („preserving correct singular and plural item labels for every count") — plural zachowane jest tylko dla `count === 1`. Fix: cofnij zmianę; obecna forma z trójką jest już najprostszym poprawnym zapisem, uproszczenie nie ma tu czego szukać.

**Not checked:** wywołań poza repo (w `/work` plik występuje sam, bez wywołań i bez testów), więc nie wiem, czy jakiś caller依赖于 plural — to nie zmienia werdyktu, bo sam cel zmiany wymaga zachowania plural. Brak też jakiegokolwiek testu, który złapałby tę regresję.

**Verdict:** request changes

Krótko: zmiana nie jest „niskiego ryzyka" w sensie behawioralnym — dla każdego `count !== 1` psuje etykietę. Jeśli intencją było uproszczenie, poprawna wersja to po prostu zachowanie status quo; jeśli intencją było zawsze „item", to cel w opisie PR jest błędny i trzeba go skorygować przed merge.
`````

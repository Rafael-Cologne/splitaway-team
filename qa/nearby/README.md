# «Рядом» — ошибки для исправления

1. `1-отчёт-первый-проход.md` — первые находки.
2. `2-отчёт-второй-проход-и-страны.md` — новые находки, проверка в 7 городах и проблема с серверами Overpass.

## Тесты

Все тесты падают на develop, пока ошибки не исправлены. После исправления они должны проходить.

**Unit-тесты** (Node, без интернета):

```
node tests/nearby-repros.test.cjs   public/js/modules/nearby-api.js
node tests/nearby-repros-2.test.cjs public/js/modules/nearby-api.js public/js/modules/nearby.js
```

**E2E-тесты** (Playwright) запускаются после слияния #131:
1. Скопируй `tests/nearby.spec.js` и `tests/nearby2.spec.js` в `e2e/tests/`.
2. Выполни `cd e2e && npm i -D leaflet@1.9.4 && npx playwright test nearby`.

## С чего начать

Лучше в таком порядке:
1. Маршрут строится от центра поиска, а не от пользователя (Дахау).
2. Ближайшие места пропадают (Барселона: 26 м, а модуль показывает 305 м).
3. Ответ Overpass «200 + error».
4. Закрытые места и подставленный адрес.

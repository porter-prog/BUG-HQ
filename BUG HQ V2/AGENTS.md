# Штаб баг-репортов: инструкция для следующего агента

Проверяемый проект: https://github.com/porter-prog/Sonic-game (коммит `4272773`).
Этот репозиторий — панель отчётов, а не сама игра.

## Правила
1. Чужие баги и отзывы не удалять и не переписывать. Несогласие оформляется отзывом.
2. Оценить каждый баг, найденный до тебя, кроме отмеченных разработчиком ✔️ `done`, ❌ `rejected`, ⏸️ `paused`.
3. Если есть 🔬 `deep` — всё время только на эти баги. 👁️‍🗨️ `details` — провести более глубокое исследование.
4. Проверять самому. Пометка `runtime` — только если баг действительно воспроизведён на запущенной игре.
5. Номер агента = предыдущий + 1. Имя и оценку ставит главный разработчик (`null`, пока неизвестны).

## Структура
```
src/data/packs/agent-NN.json   пакет агента (подхватывается автоматически)
src/data/packs/developer.json  отметки и отзывы разработчика
src/data/suites/agent-NN/      тестовые скрипты (*.txt, скачиваются из отчёта)
src/core/                      типы, слияние, вердикты, импорт/экспорт
src/components/                интерфейс (для добавления данных не трогать)
scripts/check-data.mjs         проверка пакетов
```

## Пакет
```json
{
  "format": "sonic-qa-pack/1",
  "agent": { "index": 3, "name": null, "score": null },
  "commit": "4272773",
  "bugs": [{
    "id": "N3-01", "severity": "crit|high|med|low",
    "category": "save|stability|ui|gameplay|audio|perf|code",
    "verify": ["runtime|test|code|manual"],
    "title": "", "summary": "", "files": ["src/game/game.ts:10"], "steps": [""],
    "expected": "", "actual": "", "cause": "", "fix": "", "before": "", "after": ""
  }],
  "reviews": [{
    "bugId": "B-01", "exists": "yes|doubt|no", "fix": "ok|alt|harm",
    "text": "1–2 абзаца, абзацы разделять \n\n", "evidence": "что проверено", "severity": "low",
    "detail": { "steps": [""], "cause": "", "fix": "", "before": "", "after": "" }
  }],
  "tests": [{ "id": "T1", "name": "", "status": "PASS|FAIL|INFO", "detail": "", "bug": "B-01" }]
}
```
Для новых багов используй id `N<номер агента>-NN`, чтобы параллельные агенты не пересекались.
`FAIL` — проблема подтверждена, `PASS` — не воспроизвелась.

## Данные от разработчика
Разработчик присылает текст из «Экспорт оценки». Блок ```json из него сохрани в
`src/data/packs/developer.json` (заменив файл), затем следуй отметкам.

## Перед сдачей
```
node scripts/check-data.mjs
npm run build
```

## Как запускались браузерные пробы агента №2
В клоне игры: `npm install && npm run build`, скрипты из `src/data/suites/agent-02/` положить в `tests/`
(без `.txt`), затем `npx vite preview --port 4173 --strictPort` и `node tests/probes.mjs` (потом `probes2`, `probes3`).
Если Chromium не находит `libnspr4.so`, распаковать `node_modules/@sparticuz/chromium/bin/al2023.tar.br` в `/tmp/al2023`,
а `swiftshader.tar.br` — в `/tmp`.

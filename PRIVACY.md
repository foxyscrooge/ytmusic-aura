# Privacy Policy — YT Music Aura

**Last updated:** 2026-12-27

**YT Music Aura** is an unofficial browser extension that customizes the visual interface and playback experience of YouTube Music (`music.youtube.com`). It is not affiliated with, endorsed by, or sponsored by Google LLC or YouTube.

## 1. Local Storage Only (`chrome.storage.local`)

All extension data is stored locally in your browser via `chrome.storage.local` (and exported/imported manually only when you use the backup feature):

- Visual and interface preferences (theme sliders, GPU Eco mode, Player-First mode, visualizer settings, language)
- Track bookmarks and A–B loop intervals
- Resume positions for long mixes (15+ minutes)
- Lyrics sync offsets and manually bound lyrics selected by you

This data never leaves your device unless you manually export a JSON backup file.

## 2. External Network Requests

YT Music Aura makes network requests solely to provide its core user-facing features:

- **Lyrics providers** (`https://lrclib.net/*`, `https://clashgram.org/*`, `https://karalyr.com/*`, `https://www.karalyr.com/*`, `https://music.163.com/*`, `https://api.lyrics.ovh/*`):
  When fetching synced or plain lyrics for the currently playing track (or when you run a manual lyrics search), the extension sends only track metadata (title, artist, album, duration) or the search query you typed.
- **Translation service** (`https://translate.googleapis.com/*`, `https://translate.google.com/*`, `https://www.bing.com/*`, `https://cn.bing.com/*`):
  Only when you explicitly enable lyrics translation or romanization, the extension sends song lyrics lines to retrieve translations and transliteration (romanization).
- **YouTube Music** (`https://music.youtube.com/*`):
  Used solely to apply the Liquid Glass interface, full-tab player, Document Picture-in-Picture mini-player, and local playback overlays inside your active YouTube Music tab.

## 3. Data We Do NOT Collect

YT Music Aura does **not** collect, store on external servers, sell, or share:

- Personally identifiable information (name, email, address, etc.)
- Google / YouTube account credentials, cookies, or authentication tokens
- General web browsing history or activity outside `music.youtube.com`
- Analytics, telemetry, crash reports, tracking identifiers, or advertising data

## 4. Third-Party Services

Requests sent to lyrics providers and the translation endpoint are subject to the respective privacy policies of those services.

## 5. Contact

If you have questions about this privacy policy or how the extension handles data, please open an issue on GitHub:
https://github.com/foxyscrooge/ytmusic-aura/issues

---

# Политика конфиденциальности — YT Music Aura

**Последнее обновление:** 27.12.2026

**YT Music Aura** — неофициальное расширение для браузера, которое изменяет визуальный интерфейс и расширяет возможности воспроизведения **YouTube Music** (`music.youtube.com`). Расширение не связано с Google LLC или YouTube, не одобрено и не спонсируется ими.

## 1. Локальное хранение (`chrome.storage.local`)

Все данные расширения хранятся исключительно локально в вашем браузере через `chrome.storage.local` (и выгружаются только при ручном использовании экспорта/импорта резервной копии):

- Настройки интерфейса и графики (параметры стекла, режим экономии GPU, режим Player-First, визуализатор, язык)
- Закладки на моменты треков и отрезки A–B повтора
- Сохранённые позиции для длинных миксов (от 15 минут)
- Сдвиги синхронизации текста и тексты, привязанные вами вручную

Эти данные не покидают ваше устройство, если вы сами не экспортируете JSON-файл резервной копии.

## 2. Внешние сетевые запросы

Расширение выполняет сетевые запросы только для работы заявленных функций:

- **Провайдеры текстов песен** (`https://lrclib.net/*`, `https://clashgram.org/*`, `https://karalyr.com/*`, `https://www.karalyr.com/*`, `https://music.163.com/*`, `https://api.lyrics.ovh/*`):
  При загрузке синхронного или обычного текста для текущего трека (или при ручном поиске) передаются только метаданные трека (название, исполнитель, альбом, длительность) либо введённый вами поисковый запрос.
- **Сервис перевода** (`https://translate.googleapis.com/*`, `https://translate.google.com/*`, `https://www.bing.com/*`, `https://cn.bing.com/*`):
  Только когда вы включаете перевод или романизацию текста, отправляются строки текста песни для получения перевода и транслитерации.
- **YouTube Music** (`https://music.youtube.com/*`):
  Используется исключительно для отображения интерфейса Liquid Glass, плеера на всю вкладку, мини-плеера Document Picture-in-Picture и локальных оверлеев внутри открытой вкладки YouTube Music.

## 3. Какие данные мы НЕ собираем

YT Music Aura **не** собирает, не отправляет на сторонние серверы, не продаёт и не передаёт:

- Персональные данные (имя, email, адрес и т. п.)
- Учётные данные, cookie или токены авторизации Google / YouTube
- Историю браузера и активность за пределами `music.youtube.com`
- Аналитику, телеметрию, отчёты о сбоях, рекламные или отслеживающие идентификаторы

## 4. Сторонние сервисы

Запросы к базам текстов песен и сервису перевода регулируются политиками конфиденциальности соответствующих сервисов.

## 5. Контакты

По вопросам конфиденциальности и работы расширения создайте обращение (Issue) на GitHub:
https://github.com/foxyscrooge/ytmusic-aura/issues

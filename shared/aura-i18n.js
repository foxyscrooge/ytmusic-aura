(() => {
  'use strict';

  if (window.__AuraI18n) return;

  const DEFAULT_LANG = 'en';
  const SUPPORTED_LANGS = ['en', 'ru'];

  const MESSAGES = {
    en: {
      // Common
      'common.noTrack': 'No track selected',
      'common.close': 'Close',
      'common.closeEsc': 'Close (Esc)',
      'common.retry': 'Retry',
      'common.delete': 'Delete',
      'common.cancel': 'Cancel',
      'common.reset': 'Reset',
      'common.like': 'Like',
      'common.dislike': 'Dislike',
      'common.play': 'Play',
      'common.playPause': 'Play / Pause',
      'common.playPauseSpace': 'Play / Pause (Space)',
      'common.prevTrack': 'Previous track',
      'common.nextTrack': 'Next track',
      'common.prev': 'Previous',
      'common.next': 'Next',
      'common.shuffle': 'Shuffle',
      'common.repeat': 'Repeat',
      'common.volume': 'Volume',
      'common.coverAlt': 'Track cover',
      'common.secUnit': 's',
      'common.minUnit': 'min',
      'common.albumFallback': 'Album',

      // Language selector
      'lang.sectionTitle': 'Language',
      'lang.en': 'English',
      'lang.ru': 'Русский',

      // Popup
      'popup.subtitle': 'Liquid Glass for YouTube Music',
      'popup.sectionGlass': 'Glass parameters',
      'popup.sectionEffects': 'Effects & convenience',
      'popup.sectionBackup': 'Backup & reset',
      'popup.exportJson': 'Export JSON',
      'popup.importJson': 'Import JSON',
      'popup.resetBtn': 'Reset settings to defaults',
      'popup.resetConfirm': 'Click again to confirm reset',
      'popup.footerPrefix': 'Settings, ',
      'popup.footerMoments': 'Track Moments',
      'popup.footerAnd': ' and ',
      'popup.footerFullTab': 'Full-Tab Player',
      'popup.footerSuffix': ' are also available right in the YouTube Music bottom bar.',
      'popup.statusExported': 'Backup saved to JSON',
      'popup.statusExportError': 'Failed to export settings',
      'popup.statusImported': 'Import complete (bookmarks: {bookmarks}, positions: {positions}, offsets: {offsets})',
      'popup.statusImportError': 'JSON import error',
      'popup.statusReadError': 'Failed to read JSON file',
      'popup.statusResetDone': 'Settings reset to defaults',

      // Schema errors
      'schema.invalidJson': 'Invalid JSON file format.',
      'schema.notAuraBackup': 'This file does not look like a YT Music Aura backup.',

      // Sliders
      'slider.glassOpacity': 'Glass opacity',
      'slider.specularIntensity': 'Specular glow',
      'slider.blurIntensity': 'Background blur',

      // Toggles (full & short)
      'toggle.playerFirstMode': 'Player as main screen (hide YT Music home)',
      'toggle.playerFirstMode.short': 'Player as main screen',
      'toggle.dynamicBg': 'Dynamic background & accents from cover',
      'toggle.dynamicBg.short': 'Dynamic background & accents',
      'toggle.auroraVeils': 'Aurora light veils in background',
      'toggle.auroraVeils.short': 'Aurora light veils',
      'toggle.audioReactive': 'Audio-reactive background (bass)',
      'toggle.audioReactive.short': 'Audio-reactive bass glow',
      'toggle.vinylMode': 'Vinyl record behind cover art',
      'toggle.vinylMode.short': 'Vinyl record',
      'toggle.previousTrackCovers': 'Previous track covers scattered on the left',
      'toggle.previousTrackCovers.short': 'Previous track covers',
      'toggle.glassPanels': 'Frosted glass (blur) for panels',
      'toggle.glassPanels.short': 'Frosted glass (blur)',
      'toggle.animations': 'Smooth cover & card animations',
      'toggle.animations.short': 'Smooth animations',
      'toggle.ecoMode': 'GPU Eco mode (less blur & animations)',
      'toggle.ecoMode.short': 'GPU Eco mode',
      'toggle.cleanMode': 'Clean mode (hide banners & scrollbars)',
      'toggle.cleanMode.short': 'Clean mode',
      'toggle.enhancedLyrics': 'Enhanced song lyrics',
      'toggle.enhancedLyrics.short': 'Enhanced lyrics',
      'toggle.lyricsWordFill': 'Karaoke word fill on active line',
      'toggle.lyricsWordFill.short': 'Karaoke word fill',
      'toggle.lyricsTranslate': 'Lyrics translation (EN)',
      'toggle.lyricsTranslate.short': 'Lyrics translation (EN)',
      'toggle.lyricsRomanizePrimary': 'Replace lyrics with romanization (primary language)',
      'toggle.lyricsRomanizePrimary.short': 'Romanization as main lyrics',
      'toggle.zenMode': 'Zen mode in fullscreen player',
      'toggle.zenMode.short': 'Zen mode (auto-hide)',
      'toggle.rememberLongPos': 'Remember position in mixes (15+ min)',
      'toggle.rememberLongPos.short': 'Remember position (15+ min)',
      'toggle.hideSidePanel': 'Queue & Lyrics buttons in bottom bar',
      'toggle.hideSidePanel.short': 'Queue & Lyrics in bottom bar',

      // Settings drawer (in-page)
      'settings.subtitle': 'Changes apply instantly',
      'settings.sectionData': 'Data & reset',
      'settings.resetShort': 'Reset to defaults',
      'settings.toastImported': 'Import complete (bookmarks: {bookmarks}, positions: {positions})',
      'settings.toastExportError': 'Export failed',

      // Moment popover
      'moment.title': 'Track Moments',
      'moment.tabSeek': 'Seek',
      'moment.tabBookmarks': 'Bookmarks & A–B',
      'moment.tabSleep': 'Sleep timer',
      'moment.segStart': 'Start',
      'moment.segMid': 'Middle',
      'moment.segEnd': 'End',
      'moment.quickJump': 'Quick track jump',
      'moment.seekStep': 'Seek step',
      'moment.exactTime': 'Exact time (mm:ss)',
      'moment.exactPlaceholder': 'e.g. 1:30 or 90',
      'moment.go': 'Go',
      'moment.playbackSpeed': 'Playback speed',
      'moment.abTitle': 'A–B segment loop',
      'moment.abPointA': 'Point A',
      'moment.abPointB': 'Point B',
      'moment.abEnable': 'Enable loop',
      'moment.abPause': 'Pause loop',
      'moment.bmSection': 'Moment bookmarks (key B)',
      'moment.bmPlaceholder': 'Label (optional)',
      'moment.bmSaveBtn': '+ Save',
      'moment.bmSavedToast': 'Bookmark saved: {time}',
      'moment.bmDefaultLabel': 'Moment {time}',
      'moment.bmEmpty': 'No saved moments for this track yet.',
      'moment.sleepFadeSection': 'Smooth fade-out & pause',
      'moment.sleepEndOfTrack': 'End of track',
      'moment.sleepCustomSection': 'Custom time',
      'moment.sleepCustomPlaceholder': 'Minutes (e.g. 20)',
      'moment.sleepStartBtn': 'Start',
      'moment.sleepInactive': 'Timer inactive',
      'moment.sleepFading': 'Fading out… {sec}s left',
      'moment.sleepPauseIn': 'Pause in {time}',
      'moment.sleepBadgeEnd': '🌙 End',
      'moment.sleepEndStatus': 'Will pause at the end of track',

      // Playback tools toasts
      'tools.abReset': 'A–B loop cleared',
      'tools.abSetA': 'Point A: {time}',
      'tools.abTooShort': 'A–B segment is too short (minimum 0.5s)',
      'tools.abRange': 'A–B loop: {a} – {b}',
      'tools.abNeedBoth': 'Set points A and B first',
      'tools.abEnabled': 'A–B loop enabled',
      'tools.abPaused': 'A–B loop paused',
      'tools.sleepCancelled': 'Sleep timer cancelled',
      'tools.sleepInvalid': 'Enter a time between 1 and 720 minutes',
      'tools.sleepStarted': 'Sleep timer set for {mins} min',
      'tools.sleepEndStarted': 'Will pause at the end of the current track',
      'tools.sleepFinished': 'Sleep timer finished — playback paused',

      // Fullscreen player & bar controls
      'fs.openRegularYtm': 'Open regular YT Music',
      'fs.openAbSettings': 'Open A–B loop settings',
      'fs.openAbLoop': 'Open A–B loop',
      'fs.openSleepTimer': 'Open sleep timer',
      'fs.lyricsTooltip': 'Lyrics (L)',
      'fs.lyricsBtn': 'Lyrics',
      'fs.clearTrackTooltip': 'Clear track (empty player)',
      'fs.pipTooltip': 'Floating mini-player (PiP)',
      'fs.nativeFsTooltip': 'Monitor fullscreen (F)',
      'fs.settingsTooltip': 'Aura Settings',
      'fs.barMomentsTooltip': 'Track moments, A–B & sleep timer',
      'fs.barFsTooltip': 'Full-tab Aura player',
      'fs.barSettingsTooltip': 'YT Music Aura Settings',
      'fs.momentsBtn': 'Moments',
      'fs.momentsTooltip': 'Moments menu (M)',
      'fs.emptyTitle': 'Empty player',
      'fs.emptySub': 'Pick some music when you are ready',
      'fs.emptyPlayerTitle': 'Player is empty',
      'fs.emptyPlayerSub': 'Pick a track from search or albums',
      'fs.emptyAlreadyToast': 'Player is already empty',
      'fs.clearedTrackToast': 'Track cleared — empty player',
      'fs.shuffledToast': 'Queue shuffled',
      'fs.searchTracks': 'Search tracks',
      'fs.myAlbums': 'My albums',
      'fs.home': 'Home',
      'fs.queuePrevHeading': 'Previous tracks',
      'fs.queuePrevSub': 'Earlier in queue',
      'fs.prevCoversAria': 'Previous track covers',
      'fs.prevCoverPlayTooltip': 'Play: {title}',
      'fs.queueNextHeading': 'Up next',
      'fs.queueNextSub': 'Click to play',
      'fs.edgeDiscoverTooltip': 'Similar, my albums & radio',
      'fs.edgeSearchTooltip': 'Search tracks (/ or Ctrl+K)',
      'fs.edgePrevTooltip': 'Previous tracks',
      'fs.edgeHomeTooltip': 'Home: mixes, picks & recommendations',
      'fs.edgeNextTooltip': 'Up next in queue',
      'fs.resumedToast': 'Resumed from {time}',
      'fs.resumedAction': 'From start',
      'fs.translateOnToast': 'Lyrics translation enabled',
      'fs.translateOffToast': 'Lyrics translation disabled',

      // Lyrics panel
      'lyrics.sourceDefault': 'Lyrics',
      'lyrics.sourceLoading': 'Loading…',
      'lyrics.sourceSynced': 'LRCLIB · Synced',
      'lyrics.sourceSyncedSuffix': 'Synced',
      'lyrics.sourcePlainSuffix': 'Text',
      'lyrics.sourceMashupSuffix': 'Mashup · Text',
      'lyrics.sourceManualSuffix': 'Manual',
      'lyrics.sourceFull': 'Song lyrics',
      'lyrics.offsetResetTooltip': 'Reset offset to 0.0s',
      'lyrics.offsetResetToast': 'Lyrics offset reset',
      'lyrics.offsetMinusTooltip': 'Shift lyrics 0.5s earlier',
      'lyrics.offsetPlusTooltip': 'Shift lyrics 0.5s later',
      'lyrics.translateTooltip': 'Lyrics translation (EN, key T)',
      'lyrics.translateBtn': 'Translate',
      'lyrics.translateLoading': 'Translating…',
      'lyrics.romanizeLoading': 'Romanizing…',
      'lyrics.translateError': 'Could not translate lyrics right now',
      'lyrics.romanizeTooltip': 'Romanization: Off (click to show below lyrics)',
      'lyrics.romanizeTooltipOff': 'Romanization: Off (click to show below lyrics)',
      'lyrics.romanizeTooltipSub': 'Romanization: Below lyrics (click to swap with main)',
      'lyrics.romanizeTooltipPrimary': 'Romanization: Main lyrics (click to turn off)',
      'lyrics.romanizeBtn': 'Romanize',
      'lyrics.romanizeBtnSub': 'Romanize · Sub',
      'lyrics.romanizeBtnPrimary': 'Romanize · Main',
      'lyrics.refreshTooltip': 'Refresh lyrics (clear cache)',
      'lyrics.refreshToast': 'Refreshing track lyrics…',
      'lyrics.searching': 'Searching for synced lyrics…',
      'lyrics.notFound': 'No lyrics found for this track yet.',
      'lyrics.retrySearch': 'Search again',
      'lyrics.manualSearchBtn': 'Find manually',
      'lyrics.manualSearchTooltip': 'Search lyrics manually & bind to this track',
      'lyrics.manualSearchPlaceholder': 'Artist or song title…',
      'lyrics.manualSearchSubmit': 'Search',
      'lyrics.manualSearching': 'Searching lyrics databases…',
      'lyrics.manualSearchEmpty': 'Nothing found for "{query}"',
      'lyrics.manualSearchPrompt': 'Enter a song title or artist to search',
      'lyrics.manualSearchError': 'Search failed. Try again.',
      'lyrics.manualSearchBound': 'Lyrics bound to this track',
      'lyrics.manualSearchReset': 'Reset saved lyrics',
      'lyrics.manualSearchResetToast': 'Saved manual lyrics cleared',
      'lyrics.manualSearchLoadingPick': 'Loading selected lyrics…',
      'lyrics.manualSearchPickFail': 'Could not load lyrics for this match',
      'lyrics.tagSynced': 'Synced',
      'lyrics.tagPlain': 'Text',
      'lyrics.resyncBtn': '↻ To current line',
      'lyrics.resyncTooltip': 'Jump back to current line',
      'lyrics.interludeAria': 'Interlude',
      'lyrics.jumpTo': 'Jump to {time}',

      // Queues
      'queue.subEarlier': 'Earlier in queue',
      'queue.subMixed': 'Queue & session history',
      'queue.subHistory': 'Session history',
      'queue.cannotPlayToast': 'Could not identify track to play',
      'queue.cannotPlayTitle': 'Could not identify track',
      'queue.emptyPrev': 'No previous tracks yet.',
      'queue.emptyNext': 'Queue is empty — pick a playlist in YT Music.',

      // Side panel & bottom bar tabs
      'side.titleUpNext': 'Up next',
      'side.titleQueue': 'Up next in queue',
      'side.openQueueTooltip': 'Open playback queue',
      'side.queueLabel': 'Queue',
      'side.openLyricsTooltip': 'Open synced Aura lyrics (L)',
      'side.lyricsLabel': 'Lyrics',
      'side.tabsAria': 'Player tabs',

      // Discover / Search / Home
      'discover.albumsBack': '← Albums',
      'discover.albums': 'Albums',
      'discover.albumsBackTooltip': 'Back to albums (now: {title})',
      'discover.albumsTooltip': 'Your library albums',
      'discover.similarTooltip': 'Similar tracks',
      'discover.similar': 'Similar',
      'discover.radioTooltip': 'Start radio from current track',
      'discover.radio': 'Radio',
      'discover.addNextTooltip': 'Play next in queue',
      'discover.addedNextToast': 'Playing next: {title}',
      'discover.addNextFailToast': 'Could not add track to queue',
      'discover.ratingFailToast': 'Could not update rating',
      'discover.playAlbumTooltip': 'Play album: {title}',
      'discover.playingToast': 'Playing: {title}',
      'discover.playAlbumFailToast': 'Could not start album',
      'discover.playMixFailToast': 'Could not start mix',
      'discover.emptyNoTrack': 'Select a track or open "Albums"',
      'discover.emptyNoSimilar': 'No similar tracks found yet',
      'discover.emptyNoAlbums': 'No saved albums in library yet',
      'discover.emptyNoAlbumTracks': 'No tracks found in this album',
      'discover.radioNeedTrackToast': 'Select a track first',
      'discover.radioStartingToast': 'Starting radio from current track…',
      'discover.radioFailToast': 'Could not start radio',
      'discover.searchPlaceholder': 'Search track or artist…',
      'discover.searchPrompt': 'Enter a track title or artist…',
      'discover.searchEmpty': 'Nothing found for "{query}"',
      'discover.searchClearTooltip': 'Clear search',
      'discover.searchCloseTooltip': 'Close search (Esc)',
      'discover.searchHeading': 'Search tracks',
      'discover.scrollLeft': 'Scroll left',
      'discover.scrollRight': 'Scroll right',
      'discover.homeLoadError': 'Failed to load home feed',
      'discover.homeLoadingMore': 'Loading more…',
      'discover.homeShowMore': 'Show more picks',
      'discover.homeRefreshTooltip': 'Refresh feed',
      'discover.homeRefreshToast': 'Refreshing home feed…',
      'discover.homeHeading': 'Home',
      'discover.homeSubheading': 'Listen again, mixes & recommendations',

      // PiP
      'pip.openMain': 'Open main window',
      'pip.toggleLyrics': 'Show / hide lyrics',
      'pip.backToYtm': 'Return to YT Music',
      'pip.unsupportedToast': 'Floating mini-player (Document PiP) requires desktop Chrome 116+.',
      'pip.openFailToast': 'Could not open mini-player. Try clicking the button again.'
    },

    ru: {
      // Common
      'common.noTrack': 'Трек не выбран',
      'common.close': 'Закрыть',
      'common.closeEsc': 'Закрыть (Esc)',
      'common.retry': 'Повторить',
      'common.delete': 'Удалить',
      'common.cancel': 'Отменить',
      'common.reset': 'Сброс',
      'common.like': 'Нравится',
      'common.dislike': 'Не нравится',
      'common.play': 'Воспроизвести',
      'common.playPause': 'Воспроизведение / Пауза',
      'common.playPauseSpace': 'Воспроизведение / Пауза (Пробел)',
      'common.prevTrack': 'Предыдущий трек',
      'common.nextTrack': 'Следующий трек',
      'common.prev': 'Предыдущий',
      'common.next': 'Следующий',
      'common.shuffle': 'Перемешать',
      'common.repeat': 'Повтор',
      'common.volume': 'Звук',
      'common.coverAlt': 'Обложка трека',
      'common.secUnit': 'с',
      'common.minUnit': 'мин',
      'common.albumFallback': 'Альбом',

      // Language selector
      'lang.sectionTitle': 'Язык / Language',
      'lang.en': 'English',
      'lang.ru': 'Русский',

      // Popup
      'popup.subtitle': 'Liquid Glass для YouTube Music',
      'popup.sectionGlass': 'Параметры стекла',
      'popup.sectionEffects': 'Эффекты и удобство',
      'popup.sectionBackup': 'Резервная копия и сброс',
      'popup.exportJson': 'Экспорт JSON',
      'popup.importJson': 'Импорт JSON',
      'popup.resetBtn': 'Сбросить настройки к умолчаниям',
      'popup.resetConfirm': 'Нажмите ещё раз для сброса',
      'popup.footerPrefix': 'Настройки, ',
      'popup.footerMoments': 'Моменты трека',
      'popup.footerAnd': ' и ',
      'popup.footerFullTab': 'Плеер на всю вкладку',
      'popup.footerSuffix': ' также доступны прямо в нижней панели YouTube Music.',
      'popup.statusExported': 'Резервная копия сохранена в JSON',
      'popup.statusExportError': 'Не удалось экспортировать настройки',
      'popup.statusImported': 'Импорт завершён (закладок: {bookmarks}, позиций: {positions}, сдвигов: {offsets})',
      'popup.statusImportError': 'Ошибка импорта JSON',
      'popup.statusReadError': 'Не удалось прочитать файл JSON',
      'popup.statusResetDone': 'Настройки сброшены по умолчанию',

      // Schema errors
      'schema.invalidJson': 'Некорректный формат файла JSON.',
      'schema.notAuraBackup': 'Файл не похож на резервную копию YT Music Aura.',

      // Sliders
      'slider.glassOpacity': 'Прозрачность стекла',
      'slider.specularIntensity': 'Сила бликов',
      'slider.blurIntensity': 'Размытие фона',

      // Toggles (full & short)
      'toggle.playerFirstMode': 'Плеер как основной экран (убрать главную YT Music)',
      'toggle.playerFirstMode.short': 'Плеер как основной экран',
      'toggle.dynamicBg': 'Живой фон и акценты под обложку',
      'toggle.dynamicBg.short': 'Живой фон и акценты',
      'toggle.auroraVeils': 'Световые вуали (Aurora) на фоне',
      'toggle.auroraVeils.short': 'Световые вуали (Aurora)',
      'toggle.audioReactive': 'Реакция фона на музыку (басы)',
      'toggle.audioReactive.short': 'Реакция фона на басы',
      'toggle.vinylMode': 'Виниловый диск под обложкой',
      'toggle.vinylMode.short': 'Виниловый диск',
      'toggle.previousTrackCovers': 'Обложки прошлых треков слева от текущей',
      'toggle.previousTrackCovers.short': 'Обложки прошлых треков',
      'toggle.glassPanels': 'Матовое стекло (blur) для панелей',
      'toggle.glassPanels.short': 'Матовое стекло (blur)',
      'toggle.animations': 'Плавные анимации обложки и карточек',
      'toggle.animations.short': 'Плавные анимации',
      'toggle.ecoMode': 'Режим экономии GPU (меньше blur и анимаций)',
      'toggle.ecoMode.short': 'Режим экономии GPU',
      'toggle.cleanMode': 'Чистый режим (без баннеров и скроллбаров)',
      'toggle.cleanMode.short': 'Чистый режим',
      'toggle.enhancedLyrics': 'Красивый текст песен (Lyrics)',
      'toggle.enhancedLyrics.short': 'Красивый текст песен',
      'toggle.lyricsWordFill': 'Караоке-заливка слов в активной строке',
      'toggle.lyricsWordFill.short': 'Караоке-заливка слов',
      'toggle.lyricsTranslate': 'Перевод текста песни (RU)',
      'toggle.lyricsTranslate.short': 'Перевод текста (RU)',
      'toggle.lyricsRomanizePrimary': 'Заменять текст романизацией (основной язык)',
      'toggle.lyricsRomanizePrimary.short': 'Романизация вместо оригинала',
      'toggle.zenMode': 'Zen-режим в полноэкранном плеере',
      'toggle.zenMode.short': 'Zen-режим (авто-скрытие)',
      'toggle.rememberLongPos': 'Запоминать позицию в миксах (от 15 мин)',
      'toggle.rememberLongPos.short': 'Запоминать позицию (от 15 мин)',
      'toggle.hideSidePanel': 'Кнопки «Очередь» и «Текст» в нижней панели',
      'toggle.hideSidePanel.short': 'Кнопки «Очередь» и «Текст» внизу',

      // Settings drawer (in-page)
      'settings.subtitle': 'Настройки применяются мгновенно',
      'settings.sectionData': 'Данные и сброс',
      'settings.resetShort': 'Сбросить к умолчаниям',
      'settings.toastImported': 'Импорт завершён (закладок: {bookmarks}, позиций: {positions})',
      'settings.toastExportError': 'Не удалось выполнить экспорт',

      // Moment popover
      'moment.title': 'Моменты трека',
      'moment.tabSeek': 'Перемотка',
      'moment.tabBookmarks': 'Закладки и A–B',
      'moment.tabSleep': 'Таймер сна',
      'moment.segStart': 'Начало',
      'moment.segMid': 'Середина',
      'moment.segEnd': 'Финал',
      'moment.quickJump': 'Быстрый переход по треку',
      'moment.seekStep': 'Шаг перемотки',
      'moment.exactTime': 'Точное время (мм:сс)',
      'moment.exactPlaceholder': 'Например: 1:30 или 90',
      'moment.go': 'Перейти',
      'moment.playbackSpeed': 'Скорость воспроизведения',
      'moment.abTitle': 'Повтор отрезка A–B',
      'moment.abPointA': 'Точка A',
      'moment.abPointB': 'Точка B',
      'moment.abEnable': 'Вкл петлю',
      'moment.abPause': 'Пауза петли',
      'moment.bmSection': 'Закладки моментов (клавиша B)',
      'moment.bmPlaceholder': 'Подпись (необязательно)',
      'moment.bmSaveBtn': '+ Сохранить',
      'moment.bmSavedToast': 'Закладка сохранена: {time}',
      'moment.bmDefaultLabel': 'Момент {time}',
      'moment.bmEmpty': 'Пока нет сохранённых моментов для этого трека.',
      'moment.sleepFadeSection': 'Плавное затухание и пауза',
      'moment.sleepEndOfTrack': 'Конец трека',
      'moment.sleepCustomSection': 'Своё время',
      'moment.sleepCustomPlaceholder': 'Минут (например: 20)',
      'moment.sleepStartBtn': 'Запустить',
      'moment.sleepInactive': 'Таймер не активен',
      'moment.sleepFading': 'Затухание… осталось {sec}с',
      'moment.sleepPauseIn': 'Пауза через {time}',
      'moment.sleepBadgeEnd': '🌙 Конец',
      'moment.sleepEndStatus': 'Пауза сработает в конце трека',

      // Playback tools toasts
      'tools.abReset': 'Петля A–B сброшена',
      'tools.abSetA': 'Точка A: {time}',
      'tools.abTooShort': 'Отрезок A–B слишком короткий (минимум 0.5с)',
      'tools.abRange': 'Повтор A–B: {a} – {b}',
      'tools.abNeedBoth': 'Сначала задайте точки A и B',
      'tools.abEnabled': 'Петля A–B включена',
      'tools.abPaused': 'Петля A–B на паузе',
      'tools.sleepCancelled': 'Таймер сна отменён',
      'tools.sleepInvalid': 'Введите время от 1 до 720 минут',
      'tools.sleepStarted': 'Таймер сна на {mins} мин запущен',
      'tools.sleepEndStarted': 'Пауза сработает в конце текущего трека',
      'tools.sleepFinished': 'Таймер сна завершён — музыка на паузе',

      // Fullscreen player & bar controls
      'fs.openRegularYtm': 'Открыть обычный YT Music',
      'fs.openAbSettings': 'Открыть настройки A–B петли',
      'fs.openAbLoop': 'Открыть A–B петлю',
      'fs.openSleepTimer': 'Открыть таймер сна',
      'fs.lyricsTooltip': 'Текст песни (L)',
      'fs.lyricsBtn': 'Текст',
      'fs.clearTrackTooltip': 'Убрать трек (пустой проигрыватель)',
      'fs.pipTooltip': 'Плавающий мини-плеер (PiP)',
      'fs.nativeFsTooltip': 'На весь экран монитора (F)',
      'fs.settingsTooltip': 'Настройки Aura',
      'fs.barMomentsTooltip': 'Моменты трека, A–B и таймер сна',
      'fs.barFsTooltip': 'Плеер Aura на всю вкладку',
      'fs.barSettingsTooltip': 'Настройки YT Music Aura',
      'fs.momentsBtn': 'Моменты',
      'fs.momentsTooltip': 'Меню моментов (M)',
      'fs.emptyTitle': 'Пустой проигрыватель',
      'fs.emptySub': 'Выберите музыку, когда будете готовы',
      'fs.emptyPlayerTitle': 'Проигрыватель пуст',
      'fs.emptyPlayerSub': 'Выберите трек в поиске или альбомах',
      'fs.emptyAlreadyToast': 'Проигрыватель уже пуст',
      'fs.clearedTrackToast': 'Трек убран — пустой проигрыватель',
      'fs.shuffledToast': 'Очередь перемешана',
      'fs.searchTracks': 'Поиск треков',
      'fs.myAlbums': 'Мои альбомы',
      'fs.home': 'Главная',
      'fs.queuePrevHeading': 'Прошлые треки',
      'fs.queuePrevSub': 'Ранее в очереди',
      'fs.prevCoversAria': 'Обложки прошлых треков',
      'fs.prevCoverPlayTooltip': 'Включить: {title}',
      'fs.queueNextHeading': 'Далее в очереди',
      'fs.queueNextSub': 'Кликните для перехода',
      'fs.edgeDiscoverTooltip': 'Похожие, мои альбомы и радио',
      'fs.edgeSearchTooltip': 'Поиск треков (/ или Ctrl+K)',
      'fs.edgePrevTooltip': 'Прошлые треки',
      'fs.edgeHomeTooltip': 'Главная: подборки, миксы и рекомендации',
      'fs.edgeNextTooltip': 'Далее в очереди',
      'fs.resumedToast': 'Продолжено с {time}',
      'fs.resumedAction': 'Сначала',
      'fs.translateOnToast': 'Перевод текста включён',
      'fs.translateOffToast': 'Перевод текста выключен',

      // Lyrics panel
      'lyrics.sourceDefault': 'Текст',
      'lyrics.sourceLoading': 'Загрузка…',
      'lyrics.sourceSynced': 'LRCLIB · Синхронно',
      'lyrics.sourceSyncedSuffix': 'Синхронно',
      'lyrics.sourcePlainSuffix': 'Текст',
      'lyrics.sourceMashupSuffix': 'Мешап · Текст',
      'lyrics.sourceManualSuffix': 'Вручную',
      'lyrics.sourceFull': 'Текст песни',
      'lyrics.offsetResetTooltip': 'Сбросить сдвиг к 0.0с',
      'lyrics.offsetResetToast': 'Сдвиг текста сброшен',
      'lyrics.offsetMinusTooltip': 'Сдвинуть текст раньше на 0.5с',
      'lyrics.offsetPlusTooltip': 'Сдвинуть текст позже на 0.5с',
      'lyrics.translateTooltip': 'Перевод текста песни (RU, клавиша T)',
      'lyrics.translateBtn': 'Перевод',
      'lyrics.translateLoading': 'Переводим…',
      'lyrics.romanizeLoading': 'Транслит…',
      'lyrics.translateError': 'Не удалось перевести текст',
      'lyrics.romanizeTooltip': 'Романизация: выкл. (нажмите, чтобы показать снизу)',
      'lyrics.romanizeTooltipOff': 'Романизация: выкл. (нажмите, чтобы показать снизу)',
      'lyrics.romanizeTooltipSub': 'Романизация: снизу текста (нажмите, чтобы поменять с основным)',
      'lyrics.romanizeTooltipPrimary': 'Романизация: основной текст (нажмите, чтобы выключить)',
      'lyrics.romanizeBtn': 'Транслит',
      'lyrics.romanizeBtnSub': 'Транслит · Снизу',
      'lyrics.romanizeBtnPrimary': 'Транслит · Осн.',
      'lyrics.refreshTooltip': 'Обновить текст (сбросить кэш)',
      'lyrics.refreshToast': 'Обновляем текст трека…',
      'lyrics.searching': 'Ищем синхронный текст…',
      'lyrics.notFound': 'Текст песни пока не найден для этого трека.',
      'lyrics.retrySearch': 'Повторить поиск',
      'lyrics.manualSearchBtn': 'Найти вручную',
      'lyrics.manualSearchTooltip': 'Найти текст вручную и привязать к этому треку',
      'lyrics.manualSearchPlaceholder': 'Исполнитель или название трека…',
      'lyrics.manualSearchSubmit': 'Найти',
      'lyrics.manualSearching': 'Ищем в базах текстов…',
      'lyrics.manualSearchEmpty': 'По запросу «{query}» ничего не найдено',
      'lyrics.manualSearchPrompt': 'Введите название песни или исполнителя',
      'lyrics.manualSearchError': 'Ошибка поиска. Попробуйте ещё раз.',
      'lyrics.manualSearchBound': 'Текст привязан к этому треку',
      'lyrics.manualSearchReset': 'Сбросить привязку',
      'lyrics.manualSearchResetToast': 'Привязка текста сброшена',
      'lyrics.manualSearchLoadingPick': 'Загружаем выбранный текст…',
      'lyrics.manualSearchPickFail': 'Не удалось загрузить текст для этого варианта',
      'lyrics.tagSynced': 'Синхронно',
      'lyrics.tagPlain': 'Текст',
      'lyrics.resyncBtn': '↻ К текущей строке',
      'lyrics.resyncTooltip': 'Вернуться к текущей строке',
      'lyrics.interludeAria': 'Проигрыш',
      'lyrics.jumpTo': 'Перейти к {time}',

      // Queues
      'queue.subEarlier': 'Ранее в очереди',
      'queue.subMixed': 'Очередь и история сессии',
      'queue.subHistory': 'История сессии',
      'queue.cannotPlayToast': 'Не удалось определить трек для воспроизведения',
      'queue.cannotPlayTitle': 'Не удалось определить трек',
      'queue.emptyPrev': 'Пока нет предыдущих треков.',
      'queue.emptyNext': 'Очередь пуста — выберите плейлист в YT Music.',

      // Side panel & bottom bar tabs
      'side.titleUpNext': 'Далее',
      'side.titleQueue': 'Далее в очереди',
      'side.openQueueTooltip': 'Открыть очередь воспроизведения',
      'side.queueLabel': 'Очередь',
      'side.openLyricsTooltip': 'Открыть синхронный текст Aura (L)',
      'side.lyricsLabel': 'Текст',
      'side.tabsAria': 'Вкладки плеера',

      // Discover / Search / Home
      'discover.albumsBack': '← Альбомы',
      'discover.albums': 'Альбомы',
      'discover.albumsBackTooltip': 'Вернуться к альбомам (сейчас: {title})',
      'discover.albumsTooltip': 'Ваши альбомы из библиотеки',
      'discover.similarTooltip': 'Похожие треки',
      'discover.similar': 'Похожие',
      'discover.radioTooltip': 'Запустить радио по текущему треку',
      'discover.radio': 'Радио',
      'discover.addNextTooltip': 'Добавить следующим в очередь',
      'discover.addedNextToast': 'Далее в очереди: {title}',
      'discover.addNextFailToast': 'Не удалось добавить трек в очередь',
      'discover.ratingFailToast': 'Не удалось обновить оценку',
      'discover.playAlbumTooltip': 'Включить альбом: {title}',
      'discover.playingToast': 'Включаем: {title}',
      'discover.playAlbumFailToast': 'Не удалось запустить альбом',
      'discover.playMixFailToast': 'Не удалось запустить подборку',
      'discover.emptyNoTrack': 'Выберите трек или перейдите в «Альбомы»',
      'discover.emptyNoSimilar': 'Похожие треки пока не найдены',
      'discover.emptyNoAlbums': 'В библиотеке пока нет сохранённых альбомов',
      'discover.emptyNoAlbumTracks': 'Треки альбома не найдены',
      'discover.radioNeedTrackToast': 'Сначала выберите трек',
      'discover.radioStartingToast': 'Запускаем радио по текущему треку…',
      'discover.radioFailToast': 'Не удалось запустить радио',
      'discover.searchPlaceholder': 'Найти трек или артиста…',
      'discover.searchPrompt': 'Введите название трека или исполнителя…',
      'discover.searchEmpty': 'По запросу «{query}» ничего не найдено',
      'discover.searchClearTooltip': 'Очистить поиск',
      'discover.searchCloseTooltip': 'Закрыть поиск (Esc)',
      'discover.searchHeading': 'Поиск треков',
      'discover.scrollLeft': 'Прокрутить влево',
      'discover.scrollRight': 'Прокрутить вправо',
      'discover.homeLoadError': 'Не удалось загрузить подборки главной страницы',
      'discover.homeLoadingMore': 'Загружаем подборки…',
      'discover.homeShowMore': 'Показать ещё подборки',
      'discover.homeRefreshTooltip': 'Обновить подборки',
      'discover.homeRefreshToast': 'Обновляем главную ленту…',
      'discover.homeHeading': 'Главная',
      'discover.homeSubheading': 'Послушать ещё раз, миксы и рекомендации',

      // PiP
      'pip.openMain': 'Открыть основное окно',
      'pip.toggleLyrics': 'Показать / скрыть текст',
      'pip.backToYtm': 'Вернуться в YT Music',
      'pip.unsupportedToast': 'Плавающий мини-плеер (Document PiP) поддерживается в Chrome 116+ для ПК.',
      'pip.openFailToast': 'Не удалось открыть мини-плеер. Попробуйте кликнуть по кнопке ещё раз.'
    }
  };

  let currentLang = DEFAULT_LANG;
  const listeners = new Set();

  function normalizeLang(lang) {
    return lang === 'ru' ? 'ru' : 'en';
  }

  function getLang() {
    return currentLang;
  }

  function setLang(lang) {
    const next = normalizeLang(lang);
    if (next === currentLang) return false;
    currentLang = next;
    for (const fn of listeners) {
      try {
        fn(currentLang);
      } catch (_err) {
        // ignore listener errors
      }
    }
    return true;
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function t(key, vars, langOverride) {
    const lang = langOverride ? normalizeLang(langOverride) : currentLang;
    const dict = MESSAGES[lang] || MESSAGES.en;
    let str = (key in dict) ? dict[key] : ((key in MESSAGES.en) ? MESSAGES.en[key] : key);
    if (vars && typeof vars === 'object') {
      str = str.replace(/\{(\w+)\}/g, (_m, k) => (k in vars ? String(vars[k]) : ''));
    }
    return str;
  }

  function isEmptyTrackTitle(title) {
    const s = String(title || '').trim();
    return !s || s === MESSAGES.en['common.noTrack'] || s === MESSAGES.ru['common.noTrack'];
  }

  function getSecUnit(langOverride) {
    return t('common.secUnit', null, langOverride);
  }

  // Hydrate initial language from localStorage cache if running on music.youtube.com
  try {
    if (typeof location !== 'undefined' && location.hostname === 'music.youtube.com') {
      const raw = localStorage.getItem('ytmusic_aura_settings_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && 'language' in parsed) {
          currentLang = normalizeLang(parsed.language);
        }
      }
    }
  } catch (_err) {
    // ignore storage errors
  }

  window.__AuraI18n = {
    DEFAULT_LANG,
    SUPPORTED_LANGS,
    normalizeLang,
    getLang,
    setLang,
    onChange,
    t,
    isEmptyTrackTitle,
    getSecUnit
  };
})();

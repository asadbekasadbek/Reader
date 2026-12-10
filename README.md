# Reader

[![README views](https://komarev.com/ghpvc/?username=asadbekasadbek-Reader&label=README+views&color=234b38&style=flat-square)](https://github.com/asadbekasadbek/Reader/graphs/traffic)
[![Release downloads](https://img.shields.io/github/downloads/asadbekasadbek/Reader/Reader.zip?style=flat-square&label=Downloads&displayAssetName=false&color=234b38)](https://github.com/asadbekasadbek/Reader/releases)
[![GitHub stars](https://img.shields.io/github/stars/asadbekasadbek/Reader?style=flat-square&color=234b38)](https://github.com/asadbekasadbek/Reader/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/asadbekasadbek/Reader?style=flat-square&color=234b38)](https://github.com/asadbekasadbek/Reader/forks)

[![Latest release](https://img.shields.io/github/v/release/asadbekasadbek/Reader?style=flat-square&label=Version&color=b76d47)](https://github.com/asadbekasadbek/Reader/releases/latest)
[![Chrome 138+](https://img.shields.io/badge/Chrome-138%2B-234b38?style=flat-square)](https://github.com/asadbekasadbek/Reader#installation-and-updates)
[![Interface languages: English, Russian, Uzbek](https://img.shields.io/badge/UI-EN%20%7C%20RU%20%7C%20UZ-234b38?style=flat-square)](https://github.com/asadbekasadbek/Reader#interface-language)

[English](#english) · [Русский](#русский)

## English

**Websites and PDFs in your language.**

A Chrome extension with two main actions, local translation, and downloadable neural voices. No accounts, API keys, or tokens are required. Current version is **3.2.9**.

[**Download Reader.zip**](https://github.com/asadbekasadbek/Reader/releases/latest/download/Reader.zip) · [All releases](https://github.com/asadbekasadbek/Reader/releases) · [Report a bug](https://github.com/asadbekasadbek/Reader/issues/new)

### Repository statistics

- **README views** counts loads of the counter badge since it was added. It is approximate, not a count of unique visitors or the repository's complete historical traffic.
- **Downloads** counts downloads of `Reader.zip` from GitHub Releases across all versions. Direct repository file downloads, source-code ZIPs, and clones are not included.
- **Stars** and **Forks** update from GitHub. Contributors with push access can see detailed repository traffic in [Insights → Traffic](https://github.com/asadbekasadbek/Reader/graphs/traffic).

### Installation and updates

1. Download [Reader.zip](https://github.com/asadbekasadbek/Reader/releases/latest/download/Reader.zip) and extract it. The same archive is available at `public/reader-extension.zip` in the repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the **Reader** folder from the archive. The project also includes a ready-to-load folder at `public/Reader`.
4. Pin Reader to the Chrome toolbar. Choose a listening language and start reading. Reader detects the original language and prepares translation automatically. You can change the voice in settings.
5. To update, replace the files in the folder you already loaded and click **Reload** for Reader in `chrome://extensions`. Then reload websites and Reader PDF tabs.

Requires desktop Chrome 138 or later. The extension is not yet published in the Chrome Web Store. The archive includes all executable files; reading does not require the project's server. Translation models download automatically when reading starts; voices are installed separately at the user's choice. The `/install` page provides the archive and installation instructions.

Version 3.0.2 fixed the “The requested language options are not supported” error: unsupported languages are routed to NLLB without calling Chrome's translation API. In automatic mode, a Chrome initialization failure also falls back to an installed NLLB model. If the model is missing, the player preserves the reading position and offers translation setup.

Version 3.0.3 arranged the language controls in reading order: the original language with automatic detection first, followed by the translation and listening language.

Version 3.1.0 prepares translation automatically when reading starts. Reader downloads the Chrome language pair or NLLB model, shows progress and the NLLB download size, and continues with the same fragment. Pausing prevents playback from starting after the download; stopping cancels preparation. After a network interruption, press **Resume** to retry.

Version 3.1.1 added a switch next to **⌖ Start from the selected place** to control the **Read** button near selected text. The preference is saved immediately and matches the option in settings. When enabled, Chrome requests website access, and the button becomes available on already-open ordinary web pages. Disabling it hides the button immediately while preserving the language, voice, and reading position.

### Interface language

Since version 3.2.0, the extension interface is fully available in **English, Русский, and O‘zbekcha**. The selector is in the header of the Reader popup, settings, and PDF player. Your choice is saved immediately and applies to the website's floating player, Chrome context menu, language names, tooltips, notifications, downloads, and errors. New installations follow Chrome's interface language; existing installations keep Russian until another language is selected.

The interface language and listening language are independent settings. Changing the interface language preserves the original document, listening language, voice, reading position, read markers, and active download. System voice names come from the operating system. PDF content stays in its original language; voice preview phrases use the selected listening language. Chrome's own dialogs use the browser's language.

Translations are stored in `extension/_locales/en`, `ru`, and `uz`. The build checks catalogue completeness and message parameters, then creates local modules for the extension pages and isolated website player. Interface translation does not use the internet or NLLB models.

Version 3.2.1 optimized interface updates without changing reading behavior. Language and voice labels are calculated once per interface language; player progress no longer rebuilds the language list or repeatedly requests the voice catalogue. Model installation, preference changes, and website access changes refresh the data. The website player's localization bundle uses UTF-8 without unnecessary character escaping.

Version 3.2.7 indexes the current PDF page's text rows; unchanged reading progress no longer rescans the entire document. When collecting website text, element visibility checks are reused only within a single extraction pass. Reading order, source identifiers, history, and appearance are preserved.

### Websites and PDFs

**⌖ Start from the selected place.** This button appears in the Reader popup and, since version 3.2.8, in the player at the bottom of the website. If text is selected, reading starts at the selection and continues through the article. Otherwise, choose a paragraph. Press `Escape` to cancel picking a starting point. The context menu and `Alt+Shift+R` shortcut (`Option+Shift+R` on macOS) are also available.

**↑ Upload PDF.** The document opens immediately in a separate Chrome tab. Click a line to start reading there and continue through the document, automatically moving between pages. PDFs are stored locally; **Delete PDF** in the header removes the document and immediately clears the display.

The listening language can differ from the original. For example, the website keeps its English text while the voice reads a Russian translation. The currently spoken fragment is highlighted in red; completed fragments are green. Choosing a paragraph again preserves existing green markers. Reading continues until the queue ends or you pause or stop it.

Language, voice, and translator controls are available in the website player, PDF player, and Reader popup. Switching them preserves the position and markers. Paused reading does not resume automatically.

### Install and change voices

In settings, choose a language, then a voice engine and voice. The catalogue shows an estimated download size. You can keep several models, listen to a preview phrase, and remove or install other voices. After a preview, the previous document is restored on pause at the same position.

- **Piper** — a large voice catalogue with different sounds and quality levels. For a new installation, Reader fetches the model and matching configuration from the current revision on Hugging Face, then verifies the model's size and SHA-256 before saving it. Models with multiple speakers offer a separate speaker selector.
- **MMS** — alternative local voices, including Russian and Uzbek. Most models are about 37 MB; the Uzbek model is about 109 MB. The Uzbek model was trained on Cyrillic text; Reader prepares Latin Uzbek text for synthesis. The original text and highlighting are preserved.
- **System voices** — voices available on your device. Additional voices are installed through the operating system's settings. Online voices are marked in the list.
- **Automatic** — Reader tries the selected installed neural voice, other installed models for that language, and then a local system voice. Automatic voice selection uses models that are already installed and does not include online system voices.

After installation, Piper and MMS synthesize speech on the device through WASM/ONNX Runtime. Quality and pronunciation depend on the model; the preview phrase helps you choose a suitable voice.

### Choose a translator

- **Chrome** — fast local translation for language pairs supported by the browser. During initial setup, Chrome may download a language pack; the browser determines its size.
- **NLLB-200** — one downloadable model of about **870 MB**, with a catalogue of **202 language and script variants**. Once installed, the model runs locally and works with different pairs without downloading the weights again. Translation can be slow on less powerful computers.
- **Automatic** — Reader chooses a translator, downloads the required Chrome language pair or NLLB model, and continues reading. If Chrome initialization or translation fails, Reader prepares NLLB for a supported pair. You do not need to open settings separately to install translation.

Choose the original language or leave automatic detection enabled. If detection is incorrect, select the source language manually. Missing translation is not replaced by reading the foreign original with a voice for another language: Reader prepares a supported model automatically. If the language cannot be detected or is absent from the catalogue, Reader asks you to specify the languages.

Translation and speech coverage differ: **202 translation variants do not mean 202 neural voices are available**. For each language, settings show the number of Piper/MMS models and available system voices. If no voice is available, install a system voice through your operating system or choose another supported language.

The website player, PDF player, and Reader popup show progress while translation is prepared automatically. The first NLLB launch may require a download of about 870 MB; its weights do not need to be downloaded again. Pausing suspends speech while translation may continue downloading. Stopping cancels preparation. You can also install translation in advance through settings. Completed NLLB/MMS files are retained for retries; unfinished downloads can be removed under **My models**. Removing an active model pauses reading and preserves the position. Chrome manages its own language packs.

### Privacy, licenses, and limitations

- Piper, MMS, NLLB, and Chrome's Translator API process text locally. Internet access is needed to install models from Hugging Face. Website and PDF text is not sent to a translation or neural speech service. A selected online system voice may send text to its provider.
- **NLLB and MMS use the CC-BY-NC 4.0 license — noncommercial use.** Piper's terms depend on the individual voice; its model card is linked before installation. Component licenses are listed in `extension/THIRD_PARTY.md`.
- Uzbek MMS uses the community ONNX conversion `davron112/mms-tts-uzb-cyrl-onnx` of Meta's original `facebook/mms-tts-uzb-script_cyrillic` model. Other MMS models and NLLB use Xenova conversions. File revisions and sizes are pinned in the catalogue. No model executable code is run from the network.
- PDFs are stored in IndexedDB until deleted. The reading queue lives in the browser session and is removed when reading stops. Markers without document text are kept for the session. Models remain in the Chrome profile until the user removes them or clears the extension's data.
- The main actions use `activeTab`. Persistent website access is requested separately, only for the optional button near selected text.
- Chrome blocks injected highlighting on its internal pages and in the Chrome Web Store. For PDFs, upload the file in Reader.
- Scanned PDFs require OCR; image text recognition is not included. Highlighting marks website paragraphs and PDF lines, rather than every word of the translation.
- Some websites using canvas, closed shadow roots, or separate iframes do not expose accessible text.
- PDFs can be up to 150 MB; each reading queue can contain up to 500,000 characters. You can start reading a large document from a later page.
- The web PDF player is retained; the engines and catalogue described here apply to the Chrome extension.

### Development

```sh
pnpm install
pnpm dev
```

```sh
node scripts/generate-catalog.mjs
pnpm test:extension
pnpm exec tsc --noEmit
pnpm build
```

The catalogue generator uses saved metadata in `scripts/catalog-data/`. The build bundles local PDF.js, Piper, Transformers.js, ONNX Runtime, and language detection, then creates `public/reader-extension.zip`. Model weights are not included in the archive. The build also updates the ready-to-load unpacked folder at `public/Reader/`.

Sources: [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api), [Piper](https://huggingface.co/rhasspy/piper-voices), [NLLB ONNX and license](https://huggingface.co/Xenova/nllb-200-distilled-600M), [Russian MMS](https://huggingface.co/Xenova/mms-tts-rus), [Uzbek MMS — original](https://huggingface.co/facebook/mms-tts-uzb-script_cyrillic), [Uzbek ONNX conversion](https://huggingface.co/davron112/mms-tts-uzb-cyrl-onnx), [load an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

---

## Русский

**Сайты и PDF на вашем языке.**

Расширение Chrome с двумя главными кнопками, локальным переводом и скачиваемыми нейронными голосами. Аккаунты, API-ключи и токены не нужны. Текущая версия — **3.2.9**.

[**Скачать Reader.zip**](https://github.com/asadbekasadbek/Reader/releases/latest/download/Reader.zip) · [Все версии](https://github.com/asadbekasadbek/Reader/releases) · [Сообщить об ошибке](https://github.com/asadbekasadbek/Reader/issues/new)

### Статистика репозитория

- **README views** считает загрузки значка с момента его добавления. Это приблизительное число, а не количество уникальных посетителей или полная история просмотров репозитория.
- **Downloads** считает скачивания `Reader.zip` из GitHub Releases за все версии. Загрузка файлов из репозитория, архивов исходного кода и клонирование сюда не входят.
- **Stars** и **Forks** обновляются по данным GitHub. Участники с правом записи могут посмотреть подробную статистику в [Insights → Traffic](https://github.com/asadbekasadbek/Reader/graphs/traffic).

### Установка и обновление

1. Скачайте [Reader.zip](https://github.com/asadbekasadbek/Reader/releases/latest/download/Reader.zip) и распакуйте его. Этот же архив есть в репозитории: `public/reader-extension.zip`.
2. В `chrome://extensions` включите «Режим разработчика».
3. Нажмите «Загрузить распакованное расширение» и выберите папку **Reader** из архива. В проекте также есть готовая папка `public/Reader`.
4. Закрепите Reader на панели Chrome. Выберите язык озвучки и начните чтение. Reader сам определит язык оригинала и подготовит перевод. Голос можно изменить в настройках.
5. При обновлении замените файлы в уже подключённой папке и нажмите «Обновить» у Reader в `chrome://extensions`. Затем перезагрузите сайты и вкладки Reader с PDF.

Chrome 138+ на компьютере. Расширение ещё не опубликовано в Chrome Web Store. В архив входят все исполняемые файлы; сервер проекта для чтения не нужен. Перевод скачивается автоматически после запуска чтения; голоса устанавливаются отдельно по выбору пользователя. Страница `/install` содержит архив и инструкцию.

В версии 3.0.2 исправлена ошибка «The requested language options are not supported»: неподдерживаемые языки направляются в NLLB без обращения к Chrome. В автоматическом режиме сбой запуска Chrome также использует установленный NLLB. Если модели нет, плеер сохраняет позицию и предлагает настройку перевода.

В версии 3.0.3 поля языков расположены по порядку: сначала язык оригинала с автоматическим определением, под ним — язык перевода и озвучки.

В версии 3.1.0 перевод готовится автоматически при запуске чтения. Reader загружает языковую пару Chrome или NLLB, показывает прогресс и размер NLLB, затем продолжает тот же фрагмент. Пауза не запускает звук после загрузки; остановка отменяет подготовку. При обрыве сети достаточно нажать «Продолжить».

В версии 3.1.1 рядом с «⌖ Начать с выбранного места» добавлен переключатель кнопки «Читать» у выделенного текста. Настройка сохраняется сразу и совпадает с настройкой в разделе параметров. При включении Chrome запрашивает доступ к сайтам; кнопка начинает работать на открытых обычных страницах. Выключение сразу скрывает её, сохраняя язык, голос и место чтения.

### Язык интерфейса

В версии 3.2.0 интерфейс расширения полностью доступен на **English, Русский и O‘zbekcha**. Переключатель находится в шапке окна Reader, настроек и PDF-плеера. Выбор сохраняется сразу и применяется к плавающему плееру сайта, контекстному меню Chrome, названиям языков, подсказкам, уведомлениям, загрузкам и ошибкам. Новая установка учитывает язык Chrome; прежние установки сохраняют русский интерфейс до выбора другого языка.

Язык интерфейса и язык озвучки — независимые настройки. Переключение интерфейса сохраняет оригинал документа, язык чтения, голос, позицию, прочитанные отметки и текущую загрузку. Имена системных голосов предоставляет ОС. Текст PDF остаётся на языке оригинала; пробные фразы — на выбранном языке озвучки. Служебные окна самого Chrome используют язык браузера.

Переводы находятся в `extension/_locales/en`, `ru`, `uz`. Сборка проверяет полноту словарей и параметры сообщений и создаёт локальные модули для окон расширения и изолированного плеера сайта. Перевод интерфейса не использует интернет или модели NLLB.

В версии 3.2.1 оптимизированы обновления интерфейса без изменения логики чтения. Названия языков и голосов вычисляются один раз для каждого языка интерфейса; прогресс плеера больше не пересоздаёт список языков и не запрашивает каталог голосов повторно. Установка моделей, смена настроек и доступа к сайтам обновляют данные. Локализация панели сайта собирается в UTF-8 без лишнего экранирования символов.

В версии 3.2.7 текстовый слой PDF использует индекс строк текущей страницы; неизменившийся прогресс чтения не сканирует весь документ повторно. При сборе текста сайта проверка видимости элемента переиспользуется только внутри одного прохода. Порядок чтения, исходные идентификаторы, история и оформление сохранены.

### Сайт и PDF

**⌖ Начать с выбранного места.** Кнопка доступна в меню Reader и, с версии 3.2.8, в нижней панели на сайте. Если текст выделен, чтение начинается с выделения и продолжается дальше по статье. Иначе укажите абзац. `Escape` отменяет выбор. Доступны контекстное меню и `Alt+Shift+R` (`Option+Shift+R` на macOS).

**↑ Загрузить PDF.** Документ сразу открывается в отдельной вкладке Chrome. Нажмите на строку: Reader прочитает её и продолжит по документу, автоматически переходя между страницами. PDF хранится локально; кнопка «Удалить PDF» в шапке удаляет документ и сразу очищает экран.

Язык озвучки может отличаться от оригинала. Например, на сайте остаётся английский текст, а голос читает перевод на русский. Красным отмечен звучащий фрагмент, зелёным — уже прочитанный. Повторный выбор абзаца сохраняет старые зелёные отметки. Чтение продолжается до конца очереди или до паузы/остановки.

Язык, голос и переводчик доступны в плеере сайта, PDF и окне Reader. Переключение сохраняет позицию и отметки. Чтение, которое было на паузе, не запускается само.

### Установить и сменить голос

В настройках выберите язык, затем движок и голос. В каталоге указан примерный размер загрузки. Можно держать несколько моделей, слушать пробную фразу, удалять и устанавливать другие. Проба возвращает прежний документ на паузу на том же месте.

- **Piper** — большой каталог голосов с разным звучанием и качеством. При новой установке Reader скачивает модель и её настройки из одной актуальной версии на Hugging Face, затем проверяет размер модели и SHA-256 перед сохранением. Для моделей с несколькими дикторами есть отдельный выбор варианта.
- **MMS** — альтернативные локальные голоса, включая русский и узбекский. Большинство моделей около 37 МБ, узбекская — около 109 МБ. Узбекская модель обучена на кириллице; Reader подготавливает латинский узбекский текст для синтеза. Оригинал и подсветка сохраняются.
- **Системные голоса** — доступные голоса устройства. Дополнительные устанавливаются через настройки ОС. Онлайн-варианты помечены в списке.
- **Автоматически** — Reader пробует выбранный установленный нейронный голос, другие установленные модели этого языка, затем локальный системный голос. Автоматический выбор голоса использует уже установленные модели и не включает системные онлайн-голоса.

После установки Piper и MMS синтезируют звук на устройстве через WASM/ONNX Runtime. Качество и произношение зависят от модели; пробная фраза помогает выбрать подходящую.

### Переводчик на выбор

- **Chrome** — быстрый локальный перевод для поддерживаемых браузером пар. При первой настройке Chrome может скачать языковой пакет; размер определяет браузер.
- **NLLB-200** — одна скачиваемая модель примерно **870 МБ**, каталог из **202 языковых и письменных вариантов**. После установки модель работает локально и доступна для разных пар без повторной загрузки весов. На слабом компьютере перевод может быть медленным.
- **Автоматически** — Reader сам выбирает переводчик, загружает нужную пару Chrome или NLLB и продолжает чтение. Если запуск или перевод Chrome прервётся, Reader подготовит NLLB для поддерживаемой пары. Отдельно открывать настройки для установки перевода не требуется.

Укажите язык оригинала или оставьте автоматическое определение. Если оно ошиблось, выберите исходный язык вручную. Отсутствующий перевод не подменяется чтением иностранного оригинала голосом другого языка: Reader сам подготовит поддерживаемую модель. Если язык определить не удалось или он отсутствует в каталоге, Reader предложит уточнить языки.

Списки перевода и озвучки различаются: **202 варианта перевода не означают наличие 202 нейронных голосов**. Для каждого языка настройки показывают количество моделей Piper/MMS и доступные системные голоса. Если голоса нет, можно установить системный голос ОС или выбрать другой доступный язык.

В плеере сайта, PDF и окне Reader виден прогресс автоматической подготовки перевода. Первый запуск NLLB может потребовать загрузку примерно 870 МБ; повторная загрузка весов не нужна. Пауза приостанавливает озвучку, пока перевод может догружаться. Остановка отменяет подготовку. В настройках также можно установить перевод заранее. Для NLLB/MMS готовые файлы сохраняются для повторной попытки; в «Мои модели» можно удалить незавершённую загрузку. Удаление активной модели ставит чтение на паузу и сохраняет позицию. Пакетами Chrome управляет сам браузер.

### Приватность, лицензии и ограничения

- Piper, MMS, NLLB и Translator API Chrome обрабатывают текст локально. Интернет нужен для установки моделей из Hugging Face. Текст сайта и PDF не отправляется сервису перевода или нейронной озвучки. Выбранный системный онлайн-голос может передавать текст своему поставщику.
- **NLLB и MMS имеют лицензию CC-BY-NC 4.0 — некоммерческое использование.** У Piper условия зависят от конкретного голоса; ссылка на карточку модели есть перед установкой. Лицензии компонентов перечислены в `extension/THIRD_PARTY.md`.
- Узбекский MMS использует ONNX-конверсию сообщества `davron112/mms-tts-uzb-cyrl-onnx` оригинальной модели Meta `facebook/mms-tts-uzb-script_cyrillic`. Остальные MMS и NLLB используют конверсии Xenova. Ревизии и размеры этих файлов закреплены в каталоге. Код моделей из сети не исполняется.
- PDF хранится в IndexedDB до удаления. Очередь чтения — в сессии браузера; остановка её удаляет. Отметки без текста сохраняются на время сессии. Модели остаются в профиле Chrome до удаления пользователем или очистки данных расширения.
- Основные действия используют `activeTab`. Постоянный доступ к сайтам запрашивается отдельно только для необязательной кнопки возле выделенного текста.
- На служебных страницах Chrome и в Chrome Web Store внедрение подсветки запрещено браузером. Для PDF используйте загрузку файла в Reader.
- PDF-сканам требуется OCR: распознавание изображений не добавлено. Подсветка отмечает абзацы сайта и строки PDF, а не каждое слово перевода.
- Некоторые сайты с canvas, закрытыми shadow-root и отдельными iframe не предоставляют доступного текста.
- PDF до 150 МБ; очередь до 500 000 символов за запуск. Большой документ можно читать с более поздней страницы.
- Веб-версия PDF-плеера сохранена; движки и каталог из этого документа относятся к расширению Chrome.

### Разработка

```sh
pnpm install
pnpm dev
```

```sh
node scripts/generate-catalog.mjs
pnpm test:extension
pnpm exec tsc --noEmit
pnpm build
```

Генератор использует сохранённые метаданные в `scripts/catalog-data/`. Сборка упаковывает локальные PDF.js, Piper, Transformers.js, ONNX Runtime, определение языка и создаёт `public/reader-extension.zip`. Веса моделей в архив не входят. Сборка также обновляет готовую распакованную папку `public/Reader/`.

Источники: [Translator API Chrome](https://developer.chrome.com/docs/ai/translator-api), [Piper](https://huggingface.co/rhasspy/piper-voices), [NLLB ONNX и лицензия](https://huggingface.co/Xenova/nllb-200-distilled-600M), [MMS русский](https://huggingface.co/Xenova/mms-tts-rus), [MMS узбекский — оригинал](https://huggingface.co/facebook/mms-tts-uzb-script_cyrillic), [узбекская ONNX-конверсия](https://huggingface.co/davron112/mms-tts-uzb-cyrl-onnx), [установка расширения из папки](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

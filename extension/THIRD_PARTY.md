# Third-party components and model licenses

Reader bundles executable assets locally. Model weights are downloaded separately on the user's request and are not included in the extension ZIP.

- PDF.js / pdfjs-dist 6.2.108 — Mozilla, Apache-2.0. Source and license: https://github.com/mozilla/pdf.js
- ONNX Runtime Web 1.18.0 for Piper and 1.22.0-dev.20250409-89f8206ba4 for Transformers.js — Microsoft, MIT. Source: https://github.com/microsoft/onnxruntime
- Transformers.js 3.8.1 — Hugging Face, Apache-2.0. Bundled locally with esbuild; no remote executable code is loaded. Source and license: https://github.com/huggingface/transformers.js/tree/3.8.1
- franc 6.2.0 and its bundled dependencies — Titus Wormer and contributors, MIT. Source and license: https://github.com/wooorm/franc
- Piper phonemizer JavaScript from @mintplex-labs/piper-tts-web 1.0.3 — Mintplex Labs / diffusionstudio, package license MIT. Source: https://github.com/Mintplex-Labs/piper-tts-web
- Piper phonemizer WASM and espeak-ng-data from @diffusionstudio/piper-wasm 1.0.0. Package wrapper license MIT; the bundled eSpeak NG component is GPL-3.0. Build sources: https://github.com/diffusion-studio/piper-wasm ; Piper sources: https://github.com/rhasspy/piper-phonemize ; eSpeak NG source and license: https://github.com/espeak-ng/espeak-ng
- Language metadata used by the catalogue generator: iso-639-3 3.0.1, MIT (https://github.com/wooorm/iso-639-3), Intl/CLDR display names, and the NLLB tokenizer language tags.

## Downloaded models

- **Piper voices:** individual licenses and dataset terms apply. The installation screen links to the selected model's MODEL_CARD at https://huggingface.co/rhasspy/piper-voices . Models needing phonemizers absent from this build are excluded from the downloadable catalogue.
- **NLLB-200:** Meta, CC-BY-NC 4.0, noncommercial use. Reader uses the Xenova ONNX conversion: https://huggingface.co/Xenova/nllb-200-distilled-600M ; original model and limitations: https://huggingface.co/facebook/nllb-200-distilled-600M . The installed q8 encoder/decoder and tokenizer total approximately 870 MiB.
- **MMS-TTS:** Meta / Vineel Pratap et al., CC-BY-NC 4.0, noncommercial use. Xenova ONNX conversions are used for English, Russian, Hindi, Yoruba, Spanish, French, Arabic, Romanian, Vietnamese, German and Portuguese. Example card and license: https://huggingface.co/Xenova/mms-tts-rus ; project: https://arxiv.org/abs/2305.13516 . Only models usable without an external uroman processor are included.
- **Uzbek MMS:** the community ONNX conversion by davron112 at https://huggingface.co/davron112/mms-tts-uzb-cyrl-onnx is used with fp32 weights. The original Meta model is https://huggingface.co/facebook/mms-tts-uzb-script_cyrillic , CC-BY-NC 4.0. Reader adds Latin-to-Cyrillic preparation for speech. Displayed source text is unchanged.

Exact pinned MMS/NLLB revisions and file sizes are listed in catalog.js. Catalogue source snapshots and the generator are in scripts/catalog-data/ and scripts/generate-catalog.mjs in the project repository. Model installation fetches only data; executable JavaScript/WASM comes from the local extension bundle.

Original notices and corresponding licenses apply to all components. Vendor files are copied from pinned npm packages; Transformers.js and language detection are bundled and minified. Models have different coverage and quality. Catalogue availability does not guarantee equal quality for every language or suitability for commercial use.

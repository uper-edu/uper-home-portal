# Reception Emoji data

The picker vendors data only. It installs no runtime dependency, executes no package script, and loads no external CDN.

- `emojibase-data@18.0.0`: English and Simplified Chinese compact datasets, MIT. Source: https://registry.npmjs.org/emojibase-data/-/emojibase-data-18.0.0.tgz
- `cldr-annotations-full@49.0.0`: Indonesian labels and search annotations, Unicode-3.0. Source: https://registry.npmjs.org/cldr-annotations-full/-/cldr-annotations-full-49.0.0.tgz

Both archives were checked against their npm SHA-512 integrity values before extraction. Only entries with a defined Unicode group are included; ungrouped regional-indicator components are not presented as independent emoji. Skin and mixed-skin sequences remain attached to their base entry. Missing Indonesian annotations fall back to the English name. OS fonts determine glyph appearance and support; the dataset is not WhatsApp artwork and does not sync sticker packs or personal WhatsApp favorites.

The resulting `src/data/receptionEmoji.json` is loaded only when the picker opens. Searches, recent selections and skin preference remain local to the browser.

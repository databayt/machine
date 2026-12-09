# Word lists — licence

All three lists derive from `frequency_dictionary_en_82_765.txt` from SymSpell (https://github.com/wolfgarbe/SymSpell)
or are plain technical terms. SymSpell is MIT licensed, Copyright (c) 2018 Wolf Garbe; the full text is in
`LICENSE-SymSpell.txt`. The counts derive from Google Books Ngram data (CC BY 3.0 per the SymSpell README), filtered by
SymSpell against SCOWL; only the word list and counts are used here, no text from either source.

- `words.txt` — the first 30,000 lines (most frequent words), one `word count` pair per line. The index: candidates for a
  fix come only from here.
- `members.txt` — the words on lines 30,001 to the end (82,765 words in all), words only, no counts. They count as
  spelled right and are never offered as a fix.
- `tech.txt` — technical terms (identifiers, product names, acronyms) written for this app, whitespace separated. They
  count as spelled right; not from SymSpell.

Arabic: not bundled. No Arabic frequency list with a clearly permissive licence was verified.

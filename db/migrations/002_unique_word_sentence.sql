-- One deck entry per (word, sentence). Looking the same word up in the same sentence again
-- replaces that entry instead of adding a new row (see saveWord in apps/api/src/repo/words.ts).
-- Word is compared case-insensitively; sentence exactly (the API already trims both).

-- Drop existing duplicates, keeping the newest row of each group.
delete from words w
 using words newer
 where lower(newer.word) = lower(w.word)
   and newer.sentence = w.sentence
   and (newer.created_at, newer.id) > (w.created_at, w.id);

create unique index words_lower_word_sentence_key on words (lower(word), sentence);

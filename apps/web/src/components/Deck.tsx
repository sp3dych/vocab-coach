import { useMemo, useState } from 'react';
import type { WordRow } from '@vocab-coach/shared';
import { groupByWord, matchesQuery, SavedExplanationSchema } from '../deck';
import { ExplanationCard } from './ExplanationCard';

export function Deck({ words }: { words: WordRow[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const groups = useMemo(
    () => groupByWord(words.filter((row) => matchesQuery(row, query))),
    [words, query],
  );

  if (words.length === 0) {
    return <p className="muted">No words yet. Explain one above and it will be saved here.</p>;
  }

  return (
    <>
      <input
        type="search"
        className="deck__search"
        placeholder="Search words, sentences, books, meanings…"
        aria-label="Search the deck"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {groups.length === 0 ? (
        <p className="muted">No words match “{query.trim()}”.</p>
      ) : (
        <ul className="deck">
          {groups.map(({ key, word, rows }) => {
            const open = key === openKey;
            return (
              <li key={key} className={`deck__item${open ? ' is-open' : ''}`}>
                <button
                  type="button"
                  className="deck__toggle"
                  aria-expanded={open}
                  onClick={() => setOpenKey(open ? null : key)}
                >
                  <strong>{word}</strong>
                  {rows.length > 1 && (
                    <span className="deck__repeat" title={`Saved ${rows.length} times`}>
                      ×{rows.length}
                    </span>
                  )}
                  <span className="deck__sentence">{rows[0]!.sentence}</span>
                  <span className="deck__chevron" aria-hidden>
                    ›
                  </span>
                </button>
                {open && (
                  <div className="deck__cards">
                    {rows.map((row) => (
                      <DeckCard key={row.id} row={row} />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function DeckCard({ row }: { row: WordRow }) {
  // explanation is jsonb typed as unknown; validate before trusting its shape.
  // Rows saved before the schema existed (or with an older shape) fall back to raw JSON.
  const parsed = SavedExplanationSchema.safeParse(row.explanation);
  if (!parsed.success) {
    return <pre className="raw-json">{JSON.stringify(row.explanation, null, 2)}</pre>;
  }
  return (
    <ExplanationCard
      word={row.word}
      sentence={row.sentence}
      book={row.book}
      card={parsed.data}
      footer={<RowMeta row={row} />}
    />
  );
}

export function RowMeta({ row }: { row: WordRow }) {
  const cost = row.cost_usd === null ? null : Number(row.cost_usd);
  return (
    <span className="meta">
      {new Date(row.created_at).toLocaleString()} · {row.model}
      {row.input_tokens !== null && row.output_tokens !== null && (
        <>
          {' '}
          · {row.input_tokens} in / {row.output_tokens} out tokens
        </>
      )}
      {cost !== null && <> · ${cost.toFixed(6)}</>}
    </span>
  );
}

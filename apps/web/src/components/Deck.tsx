import { useState } from 'react';
import { ExplanationSchema, type WordRow } from '@vocab-coach/shared';
import { ExplanationCard } from './ExplanationCard';

export function Deck({ words }: { words: WordRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);

  if (words.length === 0) {
    return <p className="muted">No words yet. Explain one above and it will be saved here.</p>;
  }

  return (
    <ul className="deck">
      {words.map((row) => {
        const open = row.id === openId;
        return (
          <li key={row.id} className={`deck__item${open ? ' is-open' : ''}`}>
            <button
              type="button"
              className="deck__toggle"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : row.id)}
            >
              <strong>{row.word}</strong>
              <span className="deck__sentence">{row.sentence}</span>
              <span className="deck__chevron" aria-hidden>
                ›
              </span>
            </button>
            {open && <DeckCard row={row} />}
          </li>
        );
      })}
    </ul>
  );
}

function DeckCard({ row }: { row: WordRow }) {
  // explanation is jsonb typed as unknown; validate before trusting its shape.
  // Rows saved before the schema existed (or with an older shape) fall back to raw JSON.
  const parsed = ExplanationSchema.safeParse(row.explanation);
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

import { useEffect, useState, type FormEvent } from 'react';
import type { WordRow } from '@vocab-coach/shared';
import { ApiError, getWords, postExplain } from './api';
import './App.css';

type DeckState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; words: WordRow[] };

export function App() {
  const [word, setWord] = useState('');
  const [sentence, setSentence] = useState('');
  const [book, setBook] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [deck, setDeck] = useState<DeckState>({ status: 'loading' });

  useEffect(() => {
    getWords()
      .then((words) => setDeck({ status: 'ready', words }))
      .catch((err: unknown) =>
        setDeck({ status: 'error', message: err instanceof Error ? err.message : String(err) }),
      );
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setExplanation(null);
    try {
      const result = await postExplain({ word, sentence, book: book.trim() || undefined });
      // TODO(you): render the structured explanation once ExplanationSchema exists.
      setExplanation(JSON.stringify(result, null, 2));
    } catch (err) {
      if (err instanceof ApiError && err.status === 501) {
        setExplanation('Not implemented yet. /api/explain is waiting for your Claude code.');
      } else {
        setExplanation(`Error: ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="app">
      <h1>Vocab Coach</h1>

      <form className="card explain-form" onSubmit={handleSubmit}>
        <label>
          Word
          <input value={word} onChange={(e) => setWord(e.target.value)} maxLength={100} required />
        </label>
        <label>
          Sentence
          <textarea
            value={sentence}
            onChange={(e) => setSentence(e.target.value)}
            maxLength={1000}
            rows={3}
            required
          />
        </label>
        <label>
          <span>
            Book <span className="hint">(optional)</span>
          </span>
          <input value={book} onChange={(e) => setBook(e.target.value)} />
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? 'Explaining…' : 'Explain'}
        </button>
      </form>

      <section className="card">
        <h2>Explanation</h2>
        {explanation ? (
          <pre className="explanation">{explanation}</pre>
        ) : (
          <p className="muted">Submit a word to see its explanation here.</p>
        )}
      </section>

      <section className="card">
        <h2>Deck</h2>
        {deck.status === 'loading' && <p className="muted">Loading…</p>}
        {deck.status === 'error' && <p className="error">Could not load words: {deck.message}</p>}
        {deck.status === 'ready' &&
          (deck.words.length === 0 ? (
            <p className="muted">No words yet.</p>
          ) : (
            <ul className="deck">
              {deck.words.map((w) => (
                <li key={w.id}>
                  <strong>{w.word}</strong>
                  <span className="muted"> — {w.sentence}</span>
                  {w.book && <span className="hint"> ({w.book})</span>}
                </li>
              ))}
            </ul>
          ))}
      </section>
    </main>
  );
}

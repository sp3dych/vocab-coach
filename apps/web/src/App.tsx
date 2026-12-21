import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { WordRow } from '@vocab-coach/shared';
import { describeError, getWords, streamExplain, type PartialExplanation } from './api';
import { Deck, RowMeta } from './components/Deck';
import { groupByWord } from './deck';
import { ExplanationCard } from './components/ExplanationCard';
import './App.css';

type DeckState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; words: WordRow[] };

type Subject = { word: string; sentence: string; book?: string };

type ExplainState =
  | { status: 'idle' }
  | { status: 'streaming'; subject: Subject; card: PartialExplanation; activity?: string }
  | { status: 'done'; row: WordRow }
  | { status: 'error'; subject: Subject; card: PartialExplanation; message: string };

export function App() {
  const [word, setWord] = useState('');
  const [sentence, setSentence] = useState('');
  const [book, setBook] = useState('');
  const [explain, setExplain] = useState<ExplainState>({ status: 'idle' });
  const [deck, setDeck] = useState<DeckState>({ status: 'loading' });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    getWords()
      .then((words) => setDeck({ status: 'ready', words }))
      .catch((err: unknown) => setDeck({ status: 'error', message: describeError(err) }));
  }, []);

  // Cancel an in-flight request if the component unmounts; the server then
  // sees the connection close and cancels its Claude request too.
  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const subject: Subject = {
      word: word.trim(),
      sentence: sentence.trim(),
      book: book.trim() || undefined,
    };
    let latest: PartialExplanation = {};
    setExplain({ status: 'streaming', subject, card: latest });

    try {
      const row = await streamExplain(subject, {
        signal: controller.signal,
        onTool: (tool) => {
          const activity = tool === 'lookup_word' ? 'Checking your deck…' : `Running ${tool}…`;
          setExplain({ status: 'streaming', subject, card: latest, activity });
        },
        onPartial: (card) => {
          latest = card;
          setExplain({ status: 'streaming', subject, card });
        },
      });
      setExplain({ status: 'done', row });
      setDeck((d) => (d.status === 'ready' ? { ...d, words: [row, ...d.words] } : d));
      // Ready for the next word from the same book.
      setWord('');
      setSentence('');
    } catch (err) {
      if (controller.signal.aborted) return; // stopped by the user or replaced by a new submit
      setExplain({ status: 'error', subject, card: latest, message: describeError(err) });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function handleStop() {
    abortRef.current?.abort();
    setExplain({ status: 'idle' });
  }

  const streaming = explain.status === 'streaming';

  return (
    <main className="app">
      <header className="app__header">
        <h1>Vocab Coach</h1>
        <p className="muted">Paste a word and the sentence you found it in.</p>
      </header>

      <form className="card explain-form" onSubmit={handleSubmit}>
        <label>
          Word
          <input
            value={word}
            onChange={(e) => setWord(e.target.value)}
            maxLength={100}
            required
            autoFocus
          />
        </label>
        <label>
          Sentence
          <textarea
            value={sentence}
            onChange={(e) => setSentence(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                e.currentTarget.form?.requestSubmit();
            }}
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
        <div className="actions">
          <button type="submit" disabled={streaming}>
            {streaming ? 'Explaining…' : 'Explain'}
          </button>
          {streaming && (
            <button type="button" className="button--secondary" onClick={handleStop}>
              Stop
            </button>
          )}
          <span className="hint">⌘/Ctrl + Enter</span>
        </div>
      </form>

      {explain.status !== 'idle' && (
        <section className="card" aria-live="polite">
          {explain.status === 'streaming' && (
            <>
              {explain.activity && <p className="muted">{explain.activity}</p>}
              <ExplanationCard {...explain.subject} card={explain.card} streaming />
            </>
          )}
          {explain.status === 'done' && (
            <ExplanationCard
              word={explain.row.word}
              sentence={explain.row.sentence}
              book={explain.row.book}
              card={explain.row.explanation as PartialExplanation}
              footer={
                <>
                  <span className="saved">✓ Saved to deck</span>
                  <RowMeta row={explain.row} />
                </>
              }
            />
          )}
          {explain.status === 'error' && (
            <>
              <p className="error" role="alert">
                {explain.message}
              </p>
              {Object.keys(explain.card).length > 0 && (
                <ExplanationCard {...explain.subject} card={explain.card} />
              )}
            </>
          )}
        </section>
      )}

      <section className="card">
        <h2>
          Deck
          {deck.status === 'ready' && deck.words.length > 0 && (
            <span className="count" title={`${deck.words.length} cards`}>
              {groupByWord(deck.words).length}
            </span>
          )}
        </h2>
        {deck.status === 'loading' && <p className="muted">Loading…</p>}
        {deck.status === 'error' && <p className="error">Could not load words: {deck.message}</p>}
        {deck.status === 'ready' && <Deck words={deck.words} />}
      </section>
    </main>
  );
}

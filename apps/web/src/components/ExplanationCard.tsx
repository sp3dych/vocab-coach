import type { ReactNode } from 'react';
import type { PartialExplanation } from '../api';

type Props = {
  word: string;
  sentence: string;
  book?: string | null;
  card: PartialExplanation;
  /** True while the server is still writing the card: missing fields show placeholders. */
  streaming?: boolean;
  footer?: ReactNode;
};

export function ExplanationCard({ word, sentence, book, card, streaming = false, footer }: Props) {
  // The title is the form to learn ("take after"); the learner's own form goes next to it.
  // While streaming, dictionaryForm may be half-written, so wait for the complete card.
  const title = (!streaming && card.dictionaryForm?.trim()) || word;
  const showOriginal = title.toLowerCase() !== word.trim().toLowerCase();

  return (
    <article
      className={`explanation-card${streaming ? ' is-streaming' : ''}`}
      aria-busy={streaming}
    >
      <header className="explanation-card__header">
        <h3 className="explanation-card__word">
          {title}
          {showOriginal && <span className="explanation-card__original">from “{word}”</span>}
        </h3>
        <div className="badges">
          {card.level ? (
            <span className="badge badge--level">{card.level}</span>
          ) : (
            streaming && <span className="badge skeleton">B2</span>
          )}
          {card.formality ? (
            <span className={`badge badge--${card.formality}`}>{card.formality}</span>
          ) : (
            streaming && <span className="badge skeleton">neutral</span>
          )}
        </div>
      </header>

      <blockquote className="explanation-card__sentence">
        <Highlight text={sentence} word={word} />
        {book && <cite> — {book}</cite>}
      </blockquote>

      <Field label="Meaning" value={card.meaning} streaming={streaming} />
      {/* construction is null when there is none: only show it if it has content */}
      {card.construction && <Field label="Construction" value={card.construction} />}
      <Field label="Common usage" value={card.commonUsage} streaming={streaming} />
      <Field
        label="Example"
        value={card.example && <Highlight text={card.example} word={word} />}
        streaming={streaming}
        className="explanation-card__example"
      />
      <Field
        label="Memory tip"
        value={card.memoryTip}
        streaming={streaming}
        className="explanation-card__tip"
      />

      {footer && <footer className="explanation-card__footer">{footer}</footer>}
    </article>
  );
}

function Field({
  label,
  value,
  streaming = false,
  className = '',
}: {
  label: string;
  value: ReactNode;
  streaming?: boolean;
  className?: string;
}) {
  if (!value && !streaming) return null;
  return (
    <section className={`field ${className}`}>
      <h4 className="field__label">{label}</h4>
      {value ? (
        <p className="field__value">{value}</p>
      ) : (
        <p className="field__value skeleton-lines" aria-hidden>
          <span className="skeleton" />
          <span className="skeleton skeleton--short" />
        </p>
      )}
    </section>
  );
}

/** Wraps case-insensitive occurrences of `word` in <mark>. */
function Highlight({ text, word }: { text: string; word: string }) {
  const needle = word.trim();
  if (!needle) return <>{text}</>;
  const pattern = new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return (
    <>{text.split(pattern).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))}</>
  );
}

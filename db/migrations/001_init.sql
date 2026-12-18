create extension if not exists vector;
create extension if not exists pgcrypto;

create table words (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  sentence text not null,
  book text,
  explanation jsonb not null,
  model text not null,
  input_tokens int,
  output_tokens int,
  cost_usd numeric(10, 6),
  created_at timestamptz default now()
);

create index words_created_at_idx on words (created_at desc);
create index words_lower_word_idx on words (lower(word));

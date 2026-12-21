-- One row per POST /api/explain, used for the daily limit. The deck itself can't be counted:
-- looking a word up again replaces its row, and failed requests save nothing.
create table explain_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now()
);

create index explain_requests_created_at_idx on explain_requests (created_at);

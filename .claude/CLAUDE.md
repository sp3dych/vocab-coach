# Working rules

## Ask first

- Ask before anything that costs money, changes the production server or database, or that other people will see:
  deploys, eval runs, `git push`, PR comments.

## Secrets

- Don't read `.env`, `deploy/server.env`, private keys or credential files.
- Never put a password or token in a command; read it from an environment variable or a file on the server.

## Git

- Work on a branch, not on main.
- Conventional Commits, lowercase and imperative, e.g. `fix(deploy): use unique names for the key`.

import { useState, type FormEvent } from 'react';
import { ApiError, describeError, login } from '../api';

export function Login({ onLogin }: { onLogin: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(password);
      onLogin();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : null;
      if (status === 401) setError('Wrong password.');
      else if (status === 429) setError('Too many attempts. Try again in a minute.');
      else setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card explain-form" onSubmit={handleSubmit}>
      <label>
        Password
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoFocus
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </div>
    </form>
  );
}

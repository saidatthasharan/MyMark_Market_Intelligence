import React, { useEffect, useState } from 'react';
import { mmiApi, setAdminBearerToken } from '../services/mmiApi';

interface SignInPageProps {
  onSignedIn: () => Promise<void>;
}

const inputClass = 'w-full text-sm border border-slate-300 rounded-md px-3 py-2';
const labelClass = 'block text-xs font-medium text-slate-600 mb-1';

export function SignInPage({ onSignedIn }: SignInPageProps) {
  const [requiresClaim, setRequiresClaim] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mmiApi
      .authStatus()
      .then((status) => setRequiresClaim(status.requiresClaim))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to reach the server.'));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (requiresClaim && password !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = requiresClaim
        ? await mmiApi.claimAdmin(password, name.trim())
        : await mmiApi.loginAdmin(password, name.trim());
      setAdminBearerToken(res.token);
      await onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg p-6 max-w-sm w-full space-y-4"
      >
        <div>
          <h1 className="text-base font-semibold text-slate-900">MyMark Market Intelligence</h1>
          <p className="text-xs text-slate-500 mt-1">
            {requiresClaim
              ? 'First use: choose the administrator password.'
              : 'Sign in to open the workspace.'}
          </p>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        )}
        <div>
          <label htmlFor="sign-in-name" className={labelClass}>
            Your name
          </label>
          <input
            id="sign-in-name"
            required
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="sign-in-password" className={labelClass}>
            {requiresClaim ? 'New password (at least 10 characters)' : 'Password'}
          </label>
          <input
            id="sign-in-password"
            type="password"
            required
            minLength={requiresClaim ? 10 : 1}
            autoComplete={requiresClaim ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        {requiresClaim && (
          <div>
            <label htmlFor="sign-in-confirm" className={labelClass}>
              Repeat the password
            </label>
            <input
              id="sign-in-confirm"
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
            />
          </div>
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-md cursor-pointer"
        >
          {busy ? 'Checking...' : requiresClaim ? 'Set password and sign in' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

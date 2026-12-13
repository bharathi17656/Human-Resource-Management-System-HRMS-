import React, { useState } from 'react';
import { api } from '../api';

// Without `login` the signed-in person changes their own password; with it, an administrator sets someone else's.
export default function PasswordDialog({ login, onClose, onDone }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (next.length < 8) return setError('Use at least 8 characters');
    if (next !== again) return setError('The two passwords differ');
    try {
      await (login ? api.setPassword(login, next) : api.changePassword(current, next));
      onDone?.(login ? `Password set for ${login}` : 'Password changed');
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };

  const field = (label, value, set, autoComplete) => (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <input type="password" required value={value} autoComplete={autoComplete} onChange={(e) => set(e.target.value)}
        className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white" />
    </label>
  );

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-xl shadow-2xl p-5 space-y-3">
        <h3 className="font-bold text-slate-900">{login ? `Set password for ${login}` : 'Change password'}</h3>
        {!login && field('Current password', current, setCurrent, 'current-password')}
        {field('New password', next, setNext, 'new-password')}
        {field('New password again', again, setAgain, 'new-password')}
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-600">Cancel</button>
          <button type="submit" className="px-4 py-2 text-sm font-bold rounded-lg bg-[#12283D] text-white">Save</button>
        </div>
      </form>
    </div>
  );
}

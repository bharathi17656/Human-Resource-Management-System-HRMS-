import React, { useState } from 'react';
import { api } from '../api';

const input = 'w-full border border-[#D3DDE8] rounded-[4px] px-3.5 py-2 text-sm bg-white text-[#13263A]';

export default function ForgotPassword({ login, onBack }) {
  const [email, setEmail] = useState(login);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (!sent) {
        setMessage((await api.forgotPassword(email)).message);
        setSent(true);
      } else {
        setMessage((await api.resetPassword(email, code, password)).message);
        setDone(true);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form onSubmit={submit} className="p-6 space-y-3">
      <p className="text-sm font-bold">Reset password</p>
      {message && <p className="text-xs font-semibold text-emerald-700">{message}</p>}
      {!done && (
        <>
          <input className={input} type="email" required placeholder="Your work email" value={email} disabled={sent} onChange={(e) => setEmail(e.target.value)} />
          {sent && <input className={input} required inputMode="numeric" placeholder="6-digit code from the email" value={code} onChange={(e) => setCode(e.target.value)} />}
          {sent && <input className={input} type="password" required minLength={8} autoComplete="new-password" placeholder="New password (8 characters or more)" value={password} onChange={(e) => setPassword(e.target.value)} />}
          {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
          <button type="submit" className="w-full py-2.5 bg-[#12283D] text-white font-bold text-sm rounded-[4px] cursor-pointer">{sent ? 'Change password' : 'Send code'}</button>
        </>
      )}
      <button type="button" onClick={onBack} className="w-full text-xs font-semibold text-[#1B3A57] cursor-pointer">Back to sign in</button>
    </form>
  );
}

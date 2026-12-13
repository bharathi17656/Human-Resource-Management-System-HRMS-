import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

const PORTS = { smtp: { none: 25, starttls: 587, ssl: 465 }, imap: { none: 143, starttls: 143, ssl: 993 }, pop: { none: 110, starttls: 110, ssl: 995 } };
const BLANK = { name: '', direction: 'outgoing', protocol: 'smtp', host: '', port: 587, encryption: 'starttls', username: '', password: '', from_email: '', company_id: null, priority: 10, active: true, create_applicants: false };
const input = 'mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-900';
const button = 'px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50';

export default function MailServersPanel({ companies, notify }) {
  const [servers, setServers] = useState([]);
  const [mails, setMails] = useState([]);
  const [events, setEvents] = useState([]);
  const [sent, setSent] = useState([]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setServers(await api.listMailServers());
      setMails(await api.mailInbox());
      setEvents(await api.mailNotifications());
      setSent(await api.mailLog());
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (work) => {
    setError('');
    try {
      const res = await work();
      if (res?.message) notify(res.message);
      await load();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const set = (patch) => setForm((f) => {
    const next = { ...f, ...patch };
    if (patch.direction) next.protocol = patch.direction === 'outgoing' ? 'smtp' : 'imap';
    if (patch.direction) next.encryption = patch.direction === 'outgoing' ? 'starttls' : 'ssl';
    if (patch.direction || patch.protocol || patch.encryption) next.port = PORTS[next.protocol][next.encryption];
    return next;
  });

  const save = async (e) => {
    e.preventDefault();
    const { id, has_password, ...body } = form;
    const payload = { ...body, port: Number(body.port), priority: Number(body.priority) };
    if (await run(() => (id ? api.updateMailServer(id, payload) : api.createMailServer(payload)))) {
      setForm(null);
      notify('Email server saved');
    }
  };

  const companyName = (id) => (id ? companies.find((c) => c.id === id)?.name || `Company ${id}` : 'All companies');

  const field = (label, key, type = 'text', extra = {}) => (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <input type={type} value={form[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} className={input} {...extra} />
    </label>
  );
  const select = (label, key, options, parse = (v) => v) => (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <select value={form[key] ?? ''} onChange={(e) => set({ [key]: parse(e.target.value) })} className={input}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
  const check = (label, key) => (
    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
      <input type="checkbox" checked={!!form[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900">Email servers</h3>
          <p className="text-xs text-slate-500">A company's own server is used first; otherwise the one for all companies.</p>
        </div>
        <button type="button" onClick={() => { setError(''); setForm({ ...BLANK }); }} className="px-4 py-2 rounded-lg bg-[#12283D] text-white text-xs font-bold">New server</button>
      </div>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

      {form && (
        <form onSubmit={save} className="border border-slate-200 rounded-xl p-4 grid sm:grid-cols-2 gap-3">
          {field('Name', 'name', 'text', { required: true })}
          {select('Company', 'company_id', [['', 'All companies'], ...companies.map((c) => [c.id, c.name])], (v) => (v ? Number(v) : null))}
          {select('Direction', 'direction', [['outgoing', 'Outgoing'], ['incoming', 'Incoming']])}
          {form.direction === 'incoming' ? select('Protocol', 'protocol', [['imap', 'IMAP'], ['pop', 'POP']]) : field('From address', 'from_email', 'email')}
          {field('Server host', 'host', 'text', { required: true, placeholder: form.direction === 'outgoing' ? 'smtp.gmail.com' : 'imap.gmail.com' })}
          {field('Port', 'port', 'number', { required: true })}
          {select('Security', 'encryption', [['starttls', 'TLS (STARTTLS)'], ['ssl', 'SSL/TLS'], ['none', 'None']])}
          {field('User name', 'username', 'text', { autoComplete: 'off' })}
          {field(form.has_password ? 'Password (empty keeps the saved one)' : 'Password', 'password', 'password', { autoComplete: 'new-password' })}
          {field('Priority (lower is used first)', 'priority', 'number')}
          {check('Active', 'active')}
          {form.direction === 'incoming' && check('Create a job applicant from each email', 'create_applicants')}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setForm(null)} className={button}>Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#12283D] text-white text-xs font-bold">Save</button>
          </div>
        </form>
      )}

      {servers.length === 0 && !form && <p className="text-sm text-slate-500">No email server yet.</p>}
      {servers.map((s) => (
        <div key={s.id} className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm text-slate-900">{s.name}{!s.active && <span className="ml-2 text-xs text-slate-400">inactive</span>}</div>
            <div className="text-xs text-slate-500">{s.direction === 'outgoing' ? 'Outgoing SMTP' : `Incoming ${s.protocol.toUpperCase()}`} • {s.host}:{s.port} • {companyName(s.company_id)}</div>
          </div>
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => {
              const to = s.direction === 'outgoing' ? window.prompt('Send a test email to (leave empty to only test the connection):', '') : '';
              if (to !== null) run(() => api.testMailServer(s.id, to));
            }}>Test</button>
            {s.direction === 'incoming' && <button type="button" className={button} onClick={() => run(() => api.fetchMail(s.id))}>Fetch now</button>}
            <button type="button" className={button} onClick={() => { setError(''); setForm({ ...s, password: '' }); }}>Edit</button>
            <button type="button" className={button} onClick={() => window.confirm(`Delete ${s.name}?`) && run(() => api.deleteMailServer(s.id))}>Delete</button>
          </div>
        </div>
      ))}

      <div className="border border-slate-200 rounded-xl p-4">
        <h4 className="font-bold text-xs uppercase text-slate-500 mb-2">Email notifications</h4>
        <div className="grid sm:grid-cols-2 gap-x-6">
          {events.map((n) => (
            <label key={n.key} className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 text-sm text-slate-700">
              {n.title}
              <input type="checkbox" checked={n.enabled} onChange={(e) => run(() => api.setMailNotification(n.key, e.target.checked))} />
            </label>
          ))}
        </div>
      </div>

      {sent.length > 0 && (
        <div className="border border-slate-200 rounded-xl p-4">
          <h4 className="font-bold text-xs uppercase text-slate-500 mb-2">Emails sent</h4>
          {sent.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-slate-100 text-xs">
              <span><span className="font-semibold text-slate-900">{m.subject}</span> <span className="text-slate-500">to {m.recipient} • {m.created} UTC</span></span>
              <span className={m.status === 'failed' ? 'font-bold text-red-600' : 'font-bold text-emerald-700'} title={m.error}>{m.status}{m.error ? `: ${m.error}` : ''}</span>
            </div>
          ))}
        </div>
      )}

      {mails.length > 0 && (
        <div className="border border-slate-200 rounded-xl p-4 space-y-2">
          <h4 className="font-bold text-xs uppercase text-slate-500">Received email</h4>
          {mails.map((m) => (
            <details key={m.id} className="text-sm border-b border-slate-100 pb-2">
              <summary className="cursor-pointer"><span className="font-semibold">{m.subject || '(no subject)'}</span> <span className="text-xs text-slate-500">{m.sender} • {m.received}</span></summary>
              <pre className="whitespace-pre-wrap text-xs text-slate-600 mt-2 font-sans">{m.body}</pre>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

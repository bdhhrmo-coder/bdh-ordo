// Sign-in page (design approved December 30, 2026). Desktop: headline (left) + sign-in card (right). Mobile: stacked.
// Sign-in logic is unchanged: POST /auth/login, server-side lockout, forced password change.
// "Remember me" keeps the session for 7 days on that PC (unticked by default). No self-service reset: HRMU resets passwords.
import { useEffect, useState } from 'react';
import seal from '../assets/bdh-seal.png';
import plants from '../assets/login-plants.html?raw'; // our own drawing, made by scripts/login_art.py
import { api } from '../lib/api';
import { APP_DESCRIPTOR, APP_SHORT, APP_VERSION, HOSPITAL, YEAR } from '../lib/app';
import { useSession } from '../lib/session';
import type { Me } from '../lib/types';
import './login.css';

/** True only when the server (which also checks the database) does not answer. Asked every 30 seconds. */
function useSystemDown(): boolean {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try { const r = await fetch('/api/health', { cache: 'no-store' }); if (alive) setDown(!r.ok); }
      catch { if (alive) setDown(true); }
    };
    check(); const t = setInterval(check, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return down;
}

export default function LoginPage() {
  const { setMe } = useSession();
  const down = useSystemDown();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [help, setHelp] = useState(false);
  const [errors, setErrors] = useState<{ u?: string; p?: string; server?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return; // no double submissions
    const next = { u: username.trim() ? undefined : 'Enter your username.', p: password ? undefined : 'Enter your password.' };
    setErrors(next);
    if (next.u || next.p) return;
    setBusy(true);
    try { setMe(await api<Me>('POST', '/auth/login', { username: username.trim(), password, remember })); }
    catch (err) { setErrors({ server: (err as Error).message }); setPassword(''); }
    finally { setBusy(false); }
  };

  return (
    <div className="login">
      <div className="scene" aria-hidden="true" dangerouslySetInnerHTML={{ __html: plants }} />
      <main className="page">
        <section className="brand-side">
          <div className="id">
            <img src={seal} alt="Official seal of Bataraza District Hospital" />
            <div><b>{HOSPITAL}</b><p className="system"><strong>{APP_SHORT}:</strong><span>{APP_DESCRIPTOR}</span></p></div>
          </div>
          <h1>Good care starts with good records.</h1>
        </section>

        <section className="card" aria-labelledby="signin">
          <h2 id="signin">Sign in to {APP_SHORT}</h2>
          <div role="status">{down && <p className="alert"><b>System unavailable.</b> Use the paper register.</p>}</div>
          <form onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="u">Username</label>
              <input id="u" autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Enter your username" value={username}
                onChange={e => { setUsername(e.target.value); setErrors({ ...errors, u: undefined, server: undefined }); }}
                aria-invalid={!!errors.u} aria-describedby={errors.u ? 'u-err' : undefined} />
              {errors.u && <p id="u-err" className="err">{errors.u}</p>}
            </div>
            <div className="field">
              <div className="row">
                <label htmlFor="p">Password</label>
                <button type="button" className="text-btn" aria-expanded={help} aria-controls="help" onClick={() => setHelp(h => !h)}>Forgot password?</button>
              </div>
              <div className="box">
                <input id="p" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password}
                  onChange={e => { setPassword(e.target.value); setErrors({ ...errors, p: undefined, server: undefined }); }}
                  aria-invalid={!!errors.p} aria-describedby={errors.p ? 'p-err' : undefined} />
                <button type="button" className="text-btn show" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
              </div>
              {errors.p && <p id="p-err" className="err">{errors.p}</p>}
            </div>
            <label className="keep">
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
              <span>Remember me<small>Keeps you signed in on this computer for 7 days. Leave it unticked on shared computers.</small></span>
            </label>
            {errors.server && <p role="alert" className="alert">{errors.server}</p>}
            <button type="submit" className="go" disabled={busy} aria-busy={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
          <p id="help" className="help"><b>Need help?</b> Contact the HRMU about your account.
            {help && <> Forgotten passwords are reset by the HRMU head, and you choose a new one at your next sign-in. Never share your password with anyone.</>}</p>
        </section>

        <footer>
          <span>© {YEAR} {HOSPITAL}. All Rights Reserved.</span>
          <span>Version {APP_VERSION}</span>
        </footer>
      </main>
    </div>
  );
}

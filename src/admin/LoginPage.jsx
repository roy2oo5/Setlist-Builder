// Sign in, band registration and joining with a team code.
import React, { useState } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { adminRequest, setAdminToken } from '../api/adminClient';
import { ERROR_CODES } from '../api/requestError';
import { APP_NAME } from '../brand';
import { BrandSymbol, BrandWordmark } from '../components/BrandLogo';
import { useApplyConsoleTheme } from '../hooks/useConsoleTheme';
import '../styles.css';

// The three things a person can do here, in switch order. Logging in comes
// first because returning Leaders and Admins are the most common visitors.
const MODES = [
  { id: 'login', label: 'Log in', hint: 'Leaders and Admins: sign in with your phone number and password.', submit: 'Log In', busy: 'Logging in…' },
  { id: 'register', label: 'Create band', hint: "Set up a new band. You'll get a team code to share with members.", submit: 'Create Band', busy: 'Creating band…' },
  { id: 'join', label: 'Join band', hint: 'Members: enter the team code your leader shared with you.', submit: 'Join Band', busy: 'Joining band…' },
];

const ENDPOINTS = { login: '/api/auth/login', register: '/api/auth/register', join: '/api/auth/join' };

export function LoginPage({ onUnlock }) {
  useApplyConsoleTheme();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', bandName: '', phone: '', password: '', teamCode: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [registeredTeamCode, setRegisteredTeamCode] = useState('');
  const [copied, setCopied] = useState(false);
  const current = MODES.find((item) => item.id === mode);

  function updateField(event) {
    setForm((values) => ({ ...values, [event.target.name]: event.target.value }));
  }

  function chooseMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  function requestBody() {
    if (mode === 'join') return { name: form.name, phone: form.phone, teamCode: form.teamCode };
    if (mode === 'register') return { name: form.name, bandName: form.bandName, phone: form.phone, password: form.password };
    return { phone: form.phone, password: form.password };
  }

  // Join band was refused because this number signs in with a password: it is
  // the band's Leader, or a member the Leader made an Admin (making someone an
  // Admin ends their member sign-in). `message` already says to use Log in,
  // and form.phone still holds the number they typed.
  //
  // TODO: decide how the screen answers. Until then it shows the message.
  function showPasswordSignIn(message) {
    setError(message);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus('loading');
    setError('');
    try {
      const result = await adminRequest(ENDPOINTS[mode], { method: 'POST', body: JSON.stringify(requestBody()) });
      setAdminToken(result.token, rememberDevice, { ...result.user, band: result.band });
      setStatus('ready');
      if (mode === 'join') window.location.assign('/stage');
      else if (mode === 'register') setRegisteredTeamCode(result.teamCode);
      else window.setTimeout(onUnlock, 300);
    } catch (requestError) {
      setStatus('idle');
      if (mode === 'join' && requestError.code === ERROR_CODES.passwordSignIn) {
        showPasswordSignIn(requestError.message);
        return;
      }
      setError(requestError.message || 'That did not go through. Check your details and try again.');
    }
  }

  async function copyTeamCode() {
    try {
      await navigator.clipboard.writeText(registeredTeamCode);
      setCopied(true);
    } catch {
      setError('Copy was unavailable in this browser. Select and copy the team code.');
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <h1 className="login-brand">
          <BrandSymbol className="login-brand__symbol" />
          <BrandWordmark className="login-brand__wordmark" />
          <span className="visually-hidden">{APP_NAME}</span>
        </h1>
        <p className="login-subtitle">Your band's private setlist workspace</p>

        {registeredTeamCode ? (
          <section className="team-code-card">
            <p>Band created. Share this team code with members so they can join.</p>
            <strong aria-label="Your band team code">{registeredTeamCode}</strong>
            {error && <p role="alert" className="auth-error">{error}</p>}
            <button className="unlock-button" onClick={copyTeamCode} type="button">{copied ? 'Copied' : 'Copy team code'}</button>
            <p className="team-code-warning">Keep this code private. Anyone with it can join your band.</p>
            <button className="auth-link-button" onClick={onUnlock} type="button">Continue to {form.bandName || 'your band'} →</button>
          </section>
        ) : (
          <>
            <fieldset className="auth-switch">
              <legend className="visually-hidden">What would you like to do?</legend>
              {MODES.map((item) => (
                <label className="auth-switch__option" key={item.id}>
                  <input checked={mode === item.id} name="auth-mode" onChange={() => chooseMode(item.id)} type="radio" value={item.id} />
                  <span>{item.label}</span>
                </label>
              ))}
            </fieldset>
            <p className="auth-hint" id="auth-hint">{current.hint}</p>

            <form aria-describedby="auth-hint" className="auth-form" onSubmit={handleSubmit}>
              {mode !== 'login' && (
                <div className="auth-field">
                  <label htmlFor="auth-name">{mode === 'join' ? 'Your name' : 'Leader name'}</label>
                  <input autoComplete="name" id="auth-name" name="name" onChange={updateField} required value={form.name} />
                </div>
              )}
              {mode === 'register' && (
                <div className="auth-field">
                  <label htmlFor="auth-band">Band name</label>
                  <input autoComplete="organization" id="auth-band" name="bandName" onChange={updateField} required value={form.bandName} />
                </div>
              )}
              <div className="auth-field">
                <label htmlFor="auth-phone">Phone number</label>
                <input autoComplete="tel" id="auth-phone" inputMode="tel" name="phone" onChange={updateField} required type="tel" value={form.phone} />
              </div>
              {mode === 'join' ? (
                <div className="auth-field">
                  <label htmlFor="auth-team-code">Team code</label>
                  <input autoCapitalize="characters" autoComplete="off" id="auth-team-code" name="teamCode" onChange={updateField} required value={form.teamCode} />
                </div>
              ) : (
                <div className="auth-field">
                  <label htmlFor="auth-password">Password</label>
                  <div className="password-field">
                    <input
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      id="auth-password"
                      minLength={8}
                      name="password"
                      onChange={updateField}
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                    />
                    <button
                      aria-controls="auth-password"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="password-toggle"
                      onClick={() => setShowPassword((visible) => !visible)}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      type="button"
                    >
                      {showPassword ? <EyeOff aria-hidden="true" size={18} strokeWidth={1.75} /> : <Eye aria-hidden="true" size={18} strokeWidth={1.75} />}
                    </button>
                  </div>
                  {mode === 'register' && <p className="auth-field__help">At least 8 characters.</p>}
                </div>
              )}

              {error && <p role="alert" className="auth-error">{error}</p>}
              <label className="remember-device">
                <input checked={rememberDevice} onChange={(event) => setRememberDevice(event.target.checked)} type="checkbox" />
                <span aria-hidden="true" className="checkbox-mark"><Check size={14} strokeWidth={3} /></span>
                Keep me signed in on this device
              </label>
              <button className="unlock-button" disabled={status === 'loading'} type="submit">
                {status === 'loading' ? current.busy : current.submit}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}

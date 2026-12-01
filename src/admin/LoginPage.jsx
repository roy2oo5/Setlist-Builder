// Sign in, band registration and joining with a team code.
import React, { useState } from 'react';
import { adminRequest, setAdminToken } from '../api/adminClient';
import '../styles.css';

export function LoginPage({ onUnlock }) {
  const [screen, setScreen] = useState('role');
  const [leaderMode, setLeaderMode] = useState('register');
  const [leaderFormOpen, setLeaderFormOpen] = useState(false);
  const [form, setForm] = useState({ name: '', bandName: '', phone: '', password: '', teamCode: '' });
  const [rememberDevice, setRememberDevice] = useState(true);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [registeredTeamCode, setRegisteredTeamCode] = useState('');
  const [copied, setCopied] = useState(false);
  const isMember = screen === 'member';

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus('loading');
    setError('');
    try {
      const endpoint = isMember
        ? '/api/auth/join'
        : leaderMode === 'register'
          ? '/api/auth/register'
          : '/api/auth/login';
      const body = isMember
        ? { name: form.name, phone: form.phone, teamCode: form.teamCode }
        : leaderMode === 'register'
          ? { name: form.name, bandName: form.bandName, phone: form.phone, password: form.password }
          : { phone: form.phone, password: form.password };
      const result = await adminRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAdminToken(result.token, rememberDevice, { ...result.user, band: result.band });
      setStatus('ready');
      if (isMember) {
        window.location.assign('/stage');
      } else if (leaderMode === 'register') {
        setRegisteredTeamCode(result.teamCode);
      } else {
        window.setTimeout(onUnlock, 300);
      }
    } catch (requestError) {
      setStatus('idle');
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
        <div className="login-card__body">
          <div aria-hidden="true" className="stage-logo">♪</div>
          <h1>Setlist Builder</h1>
          <p className="login-subtitle">Your band's private setlist workspace</p>

          {!registeredTeamCode && screen === 'role' && (
            <div aria-label="Account type" className="auth-tabs" role="group">
              <button className="auth-tab" onClick={() => { setScreen('leader'); setLeaderFormOpen(false); setError(''); }} type="button">Leader</button>
              <button className="auth-tab" onClick={() => { setScreen('member'); setError(''); }} type="button">Member</button>
            </div>
          )}
          {!registeredTeamCode && screen === 'role' && (
            <p className="auth-role-hint">Leaders manage the band's songs and setlists. Members join with the team code their leader shares.</p>
          )}

          {!registeredTeamCode && screen === 'leader' && !leaderFormOpen && (
            <>
              <button className="auth-back-button" onClick={() => setScreen('role')} type="button">← Choose Leader or Member</button>
            <div aria-label="Leader account action" className="auth-mode-tabs" role="tablist">
              <button className="auth-mode-tab" onClick={() => { setLeaderMode('register'); setLeaderFormOpen(true); setError(''); }} type="button">Create Band</button>
              <button className="auth-mode-tab" onClick={() => { setLeaderMode('login'); setLeaderFormOpen(true); setError(''); }} type="button">Log In</button>
            </div>
            </>
          )}

          {registeredTeamCode ? (
            <section className="team-code-card">
              <p>Band created. Share this team code with members so they can join.</p>
              <strong aria-label="Your band team code">{registeredTeamCode}</strong>
              {error && <p role="alert" className="auth-error">{error}</p>}
              <button className="unlock-button" onClick={copyTeamCode} type="button">{copied ? 'Copied' : 'Copy team code'}</button>
              <p className="team-code-warning">Keep this code private. Anyone with it can join your band.</p>
              <button className="auth-link-button" onClick={onUnlock} type="button">Continue to {form.bandName || 'your band'} →</button>
            </section>
          ) : (isMember || (screen === 'leader' && leaderFormOpen)) ? (
            <>
            <button className="auth-back-button" onClick={() => {
              setError('');
              if (isMember) setScreen('role');
              else setLeaderFormOpen(false);
            }} type="button">{isMember ? '← Choose Leader or Member' : '← Create Band or Log In'}</button>
            <form className="auth-form" onSubmit={handleSubmit}>
              {(isMember || leaderMode === 'register') && (
                <label>
                  {isMember ? 'Your name' : 'Leader name'}
                  <input autoComplete="name" name="name" onChange={updateField} required value={form.name} />
                </label>
              )}
              {!isMember && leaderMode === 'register' && (
                <label>
                  Band name
                  <input autoComplete="organization" name="bandName" onChange={updateField} required value={form.bandName} />
                </label>
              )}
              <label>
                Phone number
                <input autoComplete="tel" inputMode="tel" name="phone" onChange={updateField} required type="tel" value={form.phone} />
              </label>
              {isMember ? (
                <label>
                  Team code
                  <input autoCapitalize="characters" autoComplete="off" name="teamCode" onChange={updateField} required value={form.teamCode} />
                </label>
              ) : (
                <label>
                  Password
                  <input autoComplete={leaderMode === 'register' ? 'new-password' : 'current-password'} minLength={8} name="password" onChange={updateField} required type="password" value={form.password} />
                </label>
              )}

              {error && <p role="alert" className="auth-error">{error}</p>}
              <label className="remember-device">
                <input checked={rememberDevice} onChange={(event) => setRememberDevice(event.target.checked)} type="checkbox" />
                <span className="checkbox-mark">✓</span>
                Keep me signed in on this device
              </label>
              <button className="unlock-button" disabled={status === 'loading'} type="submit">
                {status === 'loading'
                  ? (isMember ? 'Joining band…' : leaderMode === 'register' ? 'Creating band…' : 'Logging in…')
                  : (isMember ? 'Join Band' : leaderMode === 'register' ? 'Create Band' : 'Log In')}
              </button>
            </form>
            </>
          ) : null}

        </div>
      </section>

    </main>
  );
}

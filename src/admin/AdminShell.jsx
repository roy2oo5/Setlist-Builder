// Navigation shared by the admin screens: the sidebar, Team code dialog and Sign out.
import React, { useState } from 'react';
import { adminRequest, clearAdminToken, getAdminUser } from '../api/adminClient';
import { queueNoticeForNextPage } from '../utils/noticeStore';
import { leaveGuard } from '../utils/leaveGuard';

export const pages = [
  { id: 'setlist-builder', label: 'Setlist Builder', icon: '☷' },
  { id: 'view-setlist', label: 'View Setlist', icon: '▤' },
  { id: 'library', label: 'Song Library', icon: '♫' },
  { id: 'add-song', label: 'Add Song', icon: '+' },
  { id: 'chord-builder', label: 'Chord Builder', icon: '⌁' },
  { id: 'team-members', label: 'Team Members', icon: '♙' },
  { id: 'view-song', label: 'Stage View', icon: '◉' },
];
export function Sidebar({ activePage, onNavigate, onViewStage }) {
  const user = getAdminUser();
  return <aside className="sidebar">
    <div className="brand"><div className="brand__mark">♪</div><div><strong>Setlist</strong><span>Builder</span></div></div>
    <nav className="sidebar__nav" aria-label="Main navigation">
      <span className="sidebar__label">Workspace</span>
      {pages.filter((item) => item.id !== 'team-members' || user?.role === 'leader').map((item) => <button aria-current={activePage === item.id ? 'page' : undefined} className={`nav-item ${activePage === item.id ? 'nav-item--active' : ''}`} key={item.id} onClick={() => item.id === 'view-song' ? onViewStage() : onNavigate(item.id)} type="button"><span>{item.icon}</span>{item.label}</button>)}
    </nav>
    <div className="sidebar__footer">
      <span className="avatar" aria-hidden="true">{(user?.band?.name || 'B').slice(0, 1).toUpperCase()}</span>
      <div title={user?.band?.name || 'Band workspace'}>
        <strong>{user?.band?.name || 'Band workspace'}</strong>
        <span>{user?.name || 'Leader'} · {user?.role === 'admin' ? 'Admin' : 'Leader'}</span>
      </div>
    </div>
  </aside>;
}
export function TeamCodeButton() {
  const [teamCode, setTeamCode] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [needsRotation, setNeedsRotation] = useState(false);
  const [error, setError] = useState('');

  async function openTeamCode() {
    setDialogOpen(true);
    setTeamCode('');
    setCopied(false);
    setNeedsRotation(false);
    setError('');
    setLoading(true);
    try {
      const result = await adminRequest('/api/admin/team-code');
      if (result.available) setTeamCode(result.teamCode);
      else setNeedsRotation(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function rotateTeamCode() {
    if (!window.confirm('Generate a new team code? The current code will stop working.')) return;
    setLoading(true);
    try {
      const result = await adminRequest('/api/admin/team-code', { method: 'POST' });
      setTeamCode(result.teamCode);
      setCopied(false);
      setNeedsRotation(false);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function copyTeamCode() {
    try {
      await navigator.clipboard.writeText(teamCode);
      setCopied(true);
      setError('');
    } catch {
      setError('Copy is unavailable here; select the code above to copy it.');
    }
  }

  return <>
    <button className="team-code-button" onClick={openTeamCode} type="button">Team code</button>
    {dialogOpen && (
      <div className="team-code-overlay" role="presentation">
        <section aria-labelledby="team-code-title" aria-modal="true" className="team-code-dialog" role="dialog">
          <h2 id="team-code-title">Team code</h2>
          {loading && <p role="status">Loading team code...</p>}
          {!loading && teamCode && <>
            <p>Share this code with members so they can join your band.</p>
            <input aria-label="Team code" readOnly value={teamCode} />
          </>}
          {!loading && needsRotation && <p>The current code was saved before secure display was available and cannot be recovered. Generate a replacement code to enable viewing it here.</p>}
          {error && <p role="alert" className="auth-error">{error}</p>}
          <div className="team-code-dialog-actions">
            {!loading && teamCode && <button className="team-code-button" onClick={copyTeamCode} type="button">{copied ? 'Copied' : 'Copy code'}</button>}
            {!loading && (teamCode || needsRotation) && <button className="team-code-regenerate-button" disabled={loading} onClick={rotateTeamCode} type="button">Generate new</button>}
            {!loading && error && !teamCode && !needsRotation && <button className="team-code-regenerate-button" onClick={openTeamCode} type="button">Try again</button>}
            <button className="sign-out-button" onClick={() => setDialogOpen(false)} type="button">Close</button>
          </div>
        </section>
      </div>
    )}
  </>;
}
export function SignOutButton() {
  async function signOut() {
    if (leaveGuard.hasUnsavedChanges() && !window.confirm('You have unsaved changes. Sign out and lose them?')) return;
    leaveGuard.allowLeave();
    try {
      await adminRequest('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      queueNoticeForNextPage(`You are signed out on this device, but the server could not end the session. ${error.message}`);
    } finally {
      clearAdminToken();
      window.location.assign('/admin/login');
    }
  }

  return <button className="sign-out-button" onClick={signOut} type="button">Sign out</button>;
}

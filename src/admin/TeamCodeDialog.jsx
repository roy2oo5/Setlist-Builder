// The Team code dialog: shows, copies and regenerates the band's join code.
// Opened from the desktop top bar and from the phone More sheet.
import React, { useEffect, useRef, useState } from 'react';
import { adminRequest } from '../api/adminClient';

/**
 * @param {{ open: boolean, onClose: () => void }} props
 *   onClose should return focus to the control that opened the dialog.
 */
export function TeamCodeDialog({ open, onClose }) {
  const [teamCode, setTeamCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [needsRotation, setNeedsRotation] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);

  async function loadTeamCode() {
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

  useEffect(() => {
    if (!open) return undefined;
    loadTeamCode();
    dialogRef.current?.focus();
    function closeOnEscape(event) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
    // Only [open]: onClose may be a new function each render, and the code
    // should load once per opening, not on every parent render.
  }, [open]);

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

  if (!open) return null;
  return (
    <div className="team-code-overlay" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} role="presentation">
      <section aria-labelledby="team-code-title" aria-modal="true" className="team-code-dialog" ref={dialogRef} role="dialog" tabIndex={-1}>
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
          {!loading && error && !teamCode && !needsRotation && <button className="team-code-regenerate-button" onClick={loadTeamCode} type="button">Try again</button>}
          <button className="sign-out-button" onClick={onClose} type="button">Close</button>
        </div>
      </section>
    </div>
  );
}

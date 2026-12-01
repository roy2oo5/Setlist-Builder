// Team Members: who has joined the band and what they can do.
import React, { useEffect, useState } from 'react';
import { adminRequest } from '../api/adminClient';

export function TeamMembersPage() {
  const [members, setMembers] = useState([]);
  const [passwordConfigured, setPasswordConfigured] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingPassword, setSavingPassword] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    adminRequest('/api/admin/members')
      .then((result) => {
        if (cancelled) return;
        setMembers(result.members || []);
        setPasswordConfigured(Boolean(result.adminPasswordConfigured));
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  async function saveAdminPassword(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await adminRequest('/api/admin/admin-password', {
        method: 'PUT',
        body: JSON.stringify({ password }),
      });
      setPasswordConfigured(true);
      setPassword('');
      setConfirmPassword('');
      setNotice('Shared Admin password saved. Share it privately with Admins.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingPassword(false);
    }
  }

  async function changeMemberRole(member) {
    const role = member.role === 'admin' ? 'member' : 'admin';
    const message = role === 'admin'
      ? `Give ${member.name} full Admin Console access? They will sign in with their own phone number and the shared Admin password.`
      : `Revoke Admin access for ${member.name}? They will need to sign in again.`;
    if (!window.confirm(message)) return;
    setError('');
    setNotice('');
    setBusyMemberId(member.id);
    try {
      const updatedMember = await adminRequest(`/api/admin/members/${encodeURIComponent(member.id)}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      setMembers((current) => current.map((item) => item.id === updatedMember.id ? updatedMember : item));
      setNotice(role === 'admin'
        ? `${member.name} is now an Admin. They must sign in again with their phone and the shared Admin password.`
        : `Admin access was removed for ${member.name}. Their sessions were signed out.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyMemberId('');
    }
  }

  return (
    <div className="page members-page">
      <header className="page-header">
        <div><h1>Team Members</h1><p>Review joined members and manage Admin access for your band.</p></div>
      </header>
      <section className="members-password-panel">
        <div>
          <h2>Shared Admin password</h2>
          <p>All Admins use this same password with their own member phone number. Only the Leader can set or change it. Because it is shared, Admins who know another Admin’s phone number could sign in as them.</p>
        </div>
        <form className="members-password-form" onSubmit={saveAdminPassword}>
          <label>
            {passwordConfigured ? 'New shared password' : 'Set shared password'}
            <input autoComplete="new-password" maxLength={72} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          <label>
            Confirm password
            <input autoComplete="new-password" maxLength={72} minLength={8} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} />
          </label>
          <button className="amber-button" disabled={savingPassword} type="submit">{savingPassword ? 'Saving…' : passwordConfigured ? 'Change password' : 'Save password'}</button>
        </form>
      </section>
      {!passwordConfigured && <p className="members-password-note">Set the shared Admin password before promoting any members. Passwords must be 8–72 characters.</p>}
      {error && <p className="members-feedback members-feedback--error" role="alert">{error}</p>}
      {notice && <p className="members-feedback" role="status">{notice}</p>}
      <section className="members-list-panel">
        <h2>Joined members <span>{members.length}</span></h2>
        {loading ? <p className="members-empty">Loading members…</p> : members.length === 0 ? <p className="members-empty">No members have joined this band yet.</p> : (
          <div className="members-table-wrap">
            <table className="members-table">
              <thead><tr><th>Name</th><th>Phone</th><th>Joined</th><th>Access</th><th /></tr></thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td data-label="Name"><strong>{member.name}</strong></td>
                    <td data-label="Phone">{member.phone}</td>
                    <td data-label="Joined">{member.createdAt ? new Date(member.createdAt).toLocaleDateString() : 'Unknown'}</td>
                    <td data-label="Access"><span className={`member-role-badge ${member.role === 'admin' ? 'member-role-badge--admin' : ''}`}>{member.role === 'admin' ? 'Admin' : 'Member'}</span></td>
                    <td className="members-table__action">
                      <button
                        className={`member-role-button ${member.role === 'admin' ? 'member-role-button--revoke' : ''}`}
                        disabled={busyMemberId === member.id || (!passwordConfigured && member.role !== 'admin')}
                        onClick={() => changeMemberRole(member)}
                        type="button"
                      >
                        {busyMemberId === member.id ? 'Saving…' : member.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

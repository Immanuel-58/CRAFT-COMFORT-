import React, { useEffect, useState } from 'react';
import {
  Shield,
  Users,
  Hash,
  DatabaseBackup,
  ClipboardList,
  Plus,
  Download,
  RotateCcw,
  Upload,
  CheckCircle2,
  KeyRound,
  AlertCircle,
  Loader2,
  Save,
} from 'lucide-react';
import { api } from '../../services/api';
import type { AuthUser, UserRole } from '../../types/auth';
import type {
  AuditLogEntry,
  BackupRecord,
  BackupSettings,
  SequenceConfig,
} from '../../types/operations';

interface AdminPanelViewProps {
  currentUser: AuthUser;
  onSystemRestored: () => Promise<void>;
}

const ROLES: UserRole[] = ['Administrator', 'Manager', 'Staff'];

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  currentUser,
  onSystemRestored,
}) => {
  const [tab, setTab] = useState<'users' | 'sequences' | 'backups' | 'audit'>('users');
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [sequences, setSequences] = useState<SequenceConfig[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [backupSettings, setBackupSettings] = useState<BackupSettings>({
    autoDailyEnabled: true,
    retentionDays: 14,
    lastAutoBackupAt: null,
    emailNotifications: { enabled: false },
  });
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');

  const [newUserForm, setNewUserForm] = useState({
    username: '',
    fullName: '',
    email: '',
    role: 'Staff' as UserRole,
    password: '',
  });

  const [resetPwdTarget, setResetPwdTarget] = useState<AuthUser | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');
  const [seqEdits, setSeqEdits] = useState<Record<string, SequenceConfig>>({});

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTabData = async (active = tab) => {
    setError(null);
    try {
      if (active === 'users') {
        setUsers(await api.listUsers());
      } else if (active === 'sequences') {
        const list = await api.listSequences();
        setSequences(list);
        const map: Record<string, SequenceConfig> = {};
        list.forEach(s => {
          map[s.docType] = { ...s };
        });
        setSeqEdits(map);
      } else if (active === 'backups') {
        const [bList, bCfg] = await Promise.all([
          api.listBackups(),
          api.getBackupSettings(),
        ]);
        setBackups(bList);
        setBackupSettings(bCfg);
      } else {
        setAuditLogs(await api.listAuditLogs(auditSearch));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load administrative records.');
    }
  };

  useEffect(() => {
    loadTabData(tab);
  }, [tab]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setMessage(null);

    const username = newUserForm.username.trim().toLowerCase();
    const fullName = newUserForm.fullName.trim();
    const email = newUserForm.email.trim();
    const password = newUserForm.password;

    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      setError('Username must be at least 3 characters (letters, numbers, ., _, -).');
      return;
    }
    if (!fullName) {
      setError('Full name is required.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Email format is invalid.');
      return;
    }
    if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must be at least 8 characters and include both letters and numbers.');
      return;
    }

    setBusy(true);
    try {
      const created = await api.createUser({
        username,
        fullName,
        email,
        role: newUserForm.role,
        password,
      });
      setMessage(`User @${created.username} (${created.role}) created successfully.`);
      setNewUserForm({ username: '', fullName: '', email: '', role: 'Staff', password: '' });
      await loadTabData('users');
    } catch (err: any) {
      setError(err?.message || 'Failed to create user.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (u: AuthUser) => {
    setError(null);
    try {
      await api.updateUser(u.id, { isActive: !u.isActive });
      await loadTabData('users');
    } catch (err: any) {
      setError(err?.message || 'Failed to update user.');
    }
  };

  const handleRoleChange = async (u: AuthUser, role: UserRole) => {
    setError(null);
    try {
      await api.updateUser(u.id, { role });
      await loadTabData('users');
    } catch (err: any) {
      setError(err?.message || 'Failed to change role.');
    }
  };

  const handleConfirmResetPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwdTarget) return;
    setError(null);
    setBusy(true);
    try {
      await api.resetUserPassword(resetPwdTarget.id, resetPwdValue);
      setMessage(`Password reset for @${resetPwdTarget.username}. User must update on next login.`);
      setResetPwdTarget(null);
      setResetPwdValue('');
      await loadTabData('users');
    } catch (err: any) {
      setError(err?.message || 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSequence = async (s: SequenceConfig) => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      await api.updateSequence(s.docType, {
        prefix: s.prefix,
        nextNumber: Number(s.nextNumber),
        financialYear: s.financialYear,
        padding: Number(s.padding),
        formatPattern: s.formatPattern,
      });
      setMessage(`Updated numbering sequence for ${s.docType}.`);
      await loadTabData('sequences');
    } catch (err: any) {
      setError(err?.message || 'Failed to update sequence.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBackup = async () => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const b = await api.createBackup();
      setMessage(`Verified SQLite backup created: ${b.filename} (SHA-256 verified)`);
      await loadTabData('backups');
    } catch (err: any) {
      setError(err?.message || 'Backup creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async (b: BackupRecord) => {
    if (
      !window.confirm(
        `Restore database from "${b.filename}"?\nA pre-restore safety snapshot will be created automatically before swapping.`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.restoreBackup(b.id);
      setMessage(
        `Database safely restored! Safety snapshot saved as ${res.safetyBackupFilename}.`
      );
      await loadTabData('backups');
      await onSystemRestored();
    } catch (err: any) {
      setError(err?.message || 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      !window.confirm(
        `Validate and restore uploaded SQLite database "${file.name}"? Existing live data will be backed up first.`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const res = await api.restoreUploadedBackup(file.name, buf);
      setMessage(
        `Uploaded database restored successfully! Safety backup: ${res.safetyBackupFilename}.`
      );
      await loadTabData('backups');
      await onSystemRestored();
    } catch (err: any) {
      setError(err?.message || 'Uploaded backup validation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBackupSettings = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.updateBackupSettings(backupSettings);
      setMessage('Backup & notification preferences saved.');
      await loadTabData('backups');
    } catch (err: any) {
      setError(err?.message || 'Failed to save backup settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
      <div className="max-w-[1600px] mx-auto space-y-5">
        {/* Header & Sub-Tabs */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-5 h-5 text-amber-500" />
              System Administration, Security &amp; Recovery
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Administrator control center · Users &amp; RBAC, FY Document Sequences, Database Backups &amp; Security Audit Logs
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setTab('users')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                tab === 'users' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Users &amp; Roles
            </button>
            <button
              onClick={() => setTab('sequences')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                tab === 'sequences' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Hash className="w-3.5 h-3.5" /> Document Sequences
            </button>
            <button
              onClick={() => setTab('backups')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                tab === 'backups' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <DatabaseBackup className="w-3.5 h-3.5" /> Backup &amp; Restore
            </button>
            <button
              onClick={() => setTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                tab === 'audit' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" /> Audit Logs
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {/* TAB 1: USERS */}
        {tab === 'users' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form
              onSubmit={handleCreateUser}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3 text-xs h-fit"
            >
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-blue-600" /> Add User Account
              </h2>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Username *</label>
                <input
                  type="text"
                  required
                  value={newUserForm.username}
                  onChange={e => setNewUserForm({ ...newUserForm, username: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newUserForm.fullName}
                  onChange={e => setNewUserForm({ ...newUserForm, fullName: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Role</label>
                  <select
                    value={newUserForm.role}
                    onChange={e => setNewUserForm({ ...newUserForm, role: e.target.value as UserRole })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    {ROLES.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={newUserForm.email}
                    onChange={e => setNewUserForm({ ...newUserForm, email: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Initial Password *</label>
                <input
                  type="password"
                  required
                  value={newUserForm.password}
                  onChange={e => setNewUserForm({ ...newUserForm, password: e.target.value })}
                  placeholder="Min 8 chars, letters + numbers"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Create User
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                  <tr>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Last Login</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map(u => (
                    <tr key={u.id}>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900 block">{u.fullName}</span>
                        <span className="text-[11px] font-mono text-slate-500">@{u.username}</span>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          disabled={u.id === currentUser.id}
                          value={u.role}
                          onChange={e => handleRoleChange(u, e.target.value as UserRole)}
                          className="px-2 py-1 border border-slate-300 rounded text-xs bg-white font-semibold disabled:opacity-60"
                        >
                          {ROLES.map(r => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            setResetPwdTarget(u);
                            setResetPwdValue('');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[11px] font-semibold"
                        >
                          <KeyRound className="w-3 h-3" /> Reset Pwd
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold ${
                              u.isActive
                                ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: SEQUENCES */}
        {tab === 'sequences' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">Document Type</th>
                  <th className="py-3 px-4">Prefix</th>
                  <th className="py-3 px-4">Financial Year</th>
                  <th className="py-3 px-4">Pattern</th>
                  <th className="py-3 px-4">Next No</th>
                  <th className="py-3 px-4">Preview Next</th>
                  <th className="py-3 px-4 text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sequences.map(s => {
                  const ed = seqEdits[s.docType] || s;
                  const updateField = (k: keyof SequenceConfig, val: any) =>
                    setSeqEdits(prev => ({ ...prev, [s.docType]: { ...ed, [k]: val } }));
                  return (
                    <tr key={s.docType}>
                      <td className="py-3 px-4 font-bold uppercase text-slate-800">{s.docType}</td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={ed.prefix}
                          onChange={e => updateField('prefix', e.target.value)}
                          className="w-28 px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={ed.financialYear}
                          onChange={e => updateField('financialYear', e.target.value)}
                          className="w-24 px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={ed.formatPattern}
                          onChange={e => updateField('formatPattern', e.target.value)}
                          className="w-48 px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min="1"
                          value={ed.nextNumber}
                          onChange={e => updateField('nextNumber', Number(e.target.value))}
                          className="w-20 px-2 py-1 border border-slate-300 rounded text-center font-bold"
                        />
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-blue-700">{s.previewNext}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSaveSequence(ed)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold"
                        >
                          <Save className="w-3.5 h-3.5" /> Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: BACKUPS & RESTORE */}
        {tab === 'backups' && (
          <div className="space-y-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreateBackup}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-xs"
                >
                  <DatabaseBackup className="w-4 h-4" />
                  Create Verified Backup Now
                </button>

                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Upload &amp; Restore `.db`
                  <input
                    type="file"
                    accept=".db,.sqlite,.sqlite3"
                    onChange={handleUploadRestore}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={backupSettings.autoDailyEnabled}
                    onChange={e =>
                      setBackupSettings({ ...backupSettings, autoDailyEnabled: e.target.checked })
                    }
                  />
                  Auto Daily Backup
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-600">Retention Days:</span>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    value={backupSettings.retentionDays}
                    onChange={e =>
                      setBackupSettings({
                        ...backupSettings,
                        retentionDays: Number(e.target.value) || 14,
                      })
                    }
                    className="w-16 px-2 py-1 border border-slate-300 rounded"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveBackupSettings}
                  className="px-3 py-1.5 bg-slate-900 text-white rounded-lg font-semibold"
                >
                  Save Policy
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Snapshot File</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Size &amp; SHA-256 Checksum</th>
                    <th className="py-3 px-4">Integrity</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4 text-right">Recovery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {backups.map(b => (
                    <tr key={b.id}>
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{b.filename}</td>
                      <td className="py-3 px-4 uppercase text-[10.5px] font-semibold">{b.backupType}</td>
                      <td className="py-3 px-4">
                        <span className="block font-medium">{(b.sizeBytes / 1024).toFixed(1)} KB</span>
                        <span className="font-mono text-[10px] text-slate-500">{b.checksum.slice(0, 18)}...</span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            b.integrityStatus === 'ok'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {b.integrityStatus === 'ok' ? 'Integrity Verified' : b.integrityStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {new Date(b.createdAt).toLocaleString()} ({b.createdBy || 'system'})
                      </td>
                      <td className="py-3 px-4 text-right space-x-1">
                        {b.fileExists && (
                          <>
                            <a
                              href={api.downloadBackupUrl(b.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-semibold"
                            >
                              <Download className="w-3 h-3" /> Download
                            </a>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRestoreBackup(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-semibold"
                            >
                              <RotateCcw className="w-3 h-3" /> Restore
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: SECURITY AUDIT LOGS */}
        {tab === 'audit' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">Complete System Security &amp; Action Audit Log</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={auditSearch}
                  onChange={e => setAuditSearch(e.target.value)}
                  placeholder="Filter username, action, entity..."
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
                <button
                  type="button"
                  onClick={() => loadTabData('audit')}
                  className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold"
                >
                  Filter
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                  <tr>
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Actor &amp; Role</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Entity</th>
                    <th className="py-2.5 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map(l => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4">
                        <strong>@{l.actorUsername}</strong>{' '}
                        <span className="text-[10.5px] text-slate-500">({l.actorRole})</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-blue-700">{l.action}</td>
                      <td className="py-2.5 px-4">
                        {l.entityType} {l.entityId ? `#${l.entityId}` : ''}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                        {JSON.stringify(l.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Reset User Password Modal */}
      {resetPwdTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 text-white font-bold text-sm">
              Reset Password — @{resetPwdTarget.username}
            </div>
            <form onSubmit={handleConfirmResetPwd} className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Enter a temporary password (min 8 chars, mixed). The user will be logged out and forced to change it on next login.
              </p>
              <input
                type="password"
                required
                value={resetPwdValue}
                onChange={e => setResetPwdValue(e.target.value)}
                placeholder="New temporary password"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetPwdTarget(null)}
                  className="px-3.5 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { TableSkeleton } from '../components/common/Skeleton';
import { EmptyState, ErrorState } from '../components/common/StateFeedback';
import { StatusBadge } from '../components/common/StatusBadge';
import { useSmartQ } from '../context/SmartQContext';
import { authService, ROLE_DISPLAY_META } from '../services/authService';
import { AuthUser, UserRole } from '../types';
import { formatClockTime } from '../utils/formatters';

export const UsersAccessPage: React.FC = () => {
  const { currentUser, counters, notify } = useSmartQ();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('queue_manager');
  const [assignedCounterId, setAssignedCounterId] = useState<string>(counters[0]?.id ?? '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await authService.listUsers();
      setUsers(list);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Ensure Super Admin session is active';
      setLoadError(msg);
      notify('Failed to load staff users', msg, 'warning');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await authService.createUser({
        username: username.trim(),
        fullName: fullName.trim(),
        email: email.trim() || undefined,
        role,
        assignedCounterId: role === 'counter_operator' ? assignedCounterId : null,
        password,
      });
      setUsers((prev) => [...prev, created]);
      notify('Staff account created', `${created.username} (${ROLE_DISPLAY_META[created.role].label})`, 'success');
      setUsername('');
      setFullName('');
      setEmail('');
      setPassword('');
      setShowForm(false);
    } catch (err) {
      notify(
        'Account creation failed',
        err instanceof Error ? err.message : 'Validation error',
        'warning'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (target: AuthUser) => {
    try {
      const updated = await authService.updateUser(target.id, {
        isActive: !target.isActive,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      notify(
        updated.isActive ? 'User reactivated' : 'User deactivated & sessions revoked',
        updated.username,
        updated.isActive ? 'success' : 'warning'
      );
    } catch (err) {
      notify(
        'Update blocked',
        err instanceof Error ? err.message : 'Unable to update user status',
        'warning'
      );
    }
  };

  const handleDelete = async (target: AuthUser) => {
    try {
      await authService.deleteUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      notify('User removed', target.username, 'info');
    } catch (err) {
      notify(
        'Deletion blocked',
        err instanceof Error ? err.message : 'Unable to remove account',
        'warning'
      );
    }
  };

  if (currentUser?.role !== 'super_admin') {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-800">
        Only Super Administrators can manage staff accounts and RBAC assignments.
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-navy-900" />
            <h2 className="text-sm font-bold text-navy-900">
              Staff Users &amp; Role-Based Access Control
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Provision Super Admin, Queue Manager, and counter-scoped Counter Operator accounts
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800"
        >
          {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5 text-sky-300" />}
          {showForm ? 'Cancel' : 'Create Staff Account'}
        </button>
      </div>

      {/* Provision Account Form */}
      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-sky-200 bg-white p-5 shadow-card animate-fade-in-up"
        >
          <h3 className="text-sm font-bold text-navy-900">Add Authenticated Staff Account</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g., manager_priya"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Priya Nair"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Email (Optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@smartq.local"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              >
                <option value="queue_manager">Queue Manager</option>
                <option value="counter_operator">Counter Operator</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>

            {role === 'counter_operator' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Assigned Counter (Required for Operator)
                </label>
                <select
                  value={assignedCounterId}
                  onChange={(e) => setAssignedCounterId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
                >
                  {counters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Initial Password (Min 8 chars, letters + digits)
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Strong password"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5 text-sky-300" />
              {submitting ? 'Hashing & Saving...' : 'Save Hashed User'}
            </button>
          </div>
        </form>
      )}

      {loadError && (
        <ErrorState
          title="Unable to fetch staff directory"
          message={loadError}
          onRetry={() => void loadUsers()}
        />
      )}

      {/* User Directory Table */}
      {loading ? (
        <TableSkeleton rows={4} />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No staff accounts found"
          description="Create your first Queue Manager or Counter Operator account using the button above."
          actionLabel="Create Staff Account"
          onAction={() => setShowForm(true)}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Counter Scope</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const meta = ROLE_DISPLAY_META[u.role];
                  const isSelf = u.id === currentUser.id;
                  const assignedCnt = counters.find((c) => c.id === u.assignedCounterId);

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-sky-300">
                            {u.fullName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-navy-900">
                              {u.fullName} {isSelf && '(You)'}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              @{u.username}
                              {u.email ? ` • ${u.email}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <StatusBadge label={meta.label} tone={meta.tone} />
                      </td>

                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {u.role === 'counter_operator'
                          ? assignedCnt
                            ? `${assignedCnt.code} (${assignedCnt.id})`
                            : u.assignedCounterId ?? 'Unassigned'
                          : 'All Venues / Global'}
                      </td>

                      <td className="px-4 py-3">
                        <StatusBadge
                          label={u.isActive ? 'Active' : 'Suspended'}
                          tone={u.isActive ? 'emerald' : 'rose'}
                        />
                      </td>

                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {u.lastLoginAt ? formatClockTime(u.lastLoginAt) : 'Never'}
                      </td>

                      <td className="px-4 py-3 text-right">
                        {!isSelf ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(u)}
                              title={u.isActive ? 'Suspend & revoke session' : 'Reactivate'}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              {u.isActive ? (
                                <>
                                  <UserMinus className="h-3 w-3 text-amber-600" />
                                  Suspend
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3 w-3 text-emerald-600" />
                                  Activate
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(u)}
                              title="Delete account"
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Current Session
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

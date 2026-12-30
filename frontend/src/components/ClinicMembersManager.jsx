import React, { useState } from 'react';
import { ChevronDown, Pencil, Plus, Trash2, Users, Wallet } from 'lucide-react';
import { dentalApi } from '../api';
import SaveActionButton from './SaveActionButton';

const EMPTY_MEMBER = {
  full_name: '',
  role: 'DENTIST',
  specialty: 'Stomatolog-terapevt',
  phone: '',
  telegram_user_id: '',
  web_password: '',
  commission_percent: '0',
  work_start_time: '09:00',
  work_end_time: '19:00',
  is_active: true,
};

const ROLE_STYLES = {
  CLINIC_ADMIN: 'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300',
  RECEPTIONIST: 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300',
  DENTIST: 'bg-teal-500/15 text-teal-700 dark:bg-teal-400/20 dark:text-teal-300',
};

export default function ClinicMembersManager({
  t,
  members = [],
  onMembersChanged,
  formatMoney,
}) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [addDraft, setAddDraft] = useState(EMPTY_MEMBER);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(EMPTY_MEMBER);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [showCommissions, setShowCommissions] = useState(false);
  const [commissionsData, setCommissionsData] = useState(null);
  const [loadingCommissions, setLoadingCommissions] = useState(false);

  const roleLabel = (role) => {
    if (role === 'CLINIC_ADMIN') return t('roleClinicAdmin');
    if (role === 'RECEPTIONIST') return t('roleReceptionist');
    return t('roleDentist');
  };

  const buildPayload = (draft) => ({
    full_name: draft.full_name.trim(),
    role: draft.role,
    specialty: draft.specialty.trim() || 'Stomatolog-terapevt',
    phone: draft.phone.trim(),
    telegram_user_id: draft.telegram_user_id.trim() ? Number(draft.telegram_user_id.trim()) : null,
    ...(draft.web_password && draft.web_password.trim() ? { web_password: draft.web_password.trim() } : {}),
    commission_percent: draft.commission_percent === '' ? '0' : String(draft.commission_percent),
    work_start_time: draft.work_start_time || '09:00',
    work_end_time: draft.work_end_time || '19:00',
    is_active: draft.is_active !== false,
  });

  const extractError = (err) => {
    const data = err?.response?.data;
    if (!data || typeof data !== 'object') return t('staffSaveFailed');
    const firstKey = Object.keys(data)[0];
    const firstVal = data[firstKey];
    if (Array.isArray(firstVal)) return firstVal[0] || t('staffSaveFailed');
    if (typeof firstVal === 'string') return firstVal;
    return t('staffSaveFailed');
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (isSaving || !addDraft.full_name.trim()) return;
    setError('');
    setIsSaving(true);
    try {
      const response = await dentalApi.createMember(buildPayload(addDraft));
      onMembersChanged?.([...members, response.data]);
      setAddDraft(EMPTY_MEMBER);
      setShowAddForm(false);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const startEdit = (member) => {
    setError('');
    setShowAddForm(false);
    setEditingId(member.id);
    setEditDraft({
      full_name: member.full_name || '',
      role: member.role || 'DENTIST',
      specialty: member.specialty || '',
      phone: member.phone || '',
      telegram_user_id: member.telegram_user_id ? String(member.telegram_user_id) : '',
      web_password: '',
      has_web_password: Boolean(member.has_web_password),
      commission_percent: member.commission_percent !== undefined ? String(member.commission_percent) : '0',
      work_start_time: member.work_start_time || '09:00',
      work_end_time: member.work_end_time || '19:00',
      is_active: member.is_active !== false,
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (isSaving || editingId === null || !editDraft.full_name.trim()) return;
    setError('');
    setIsSaving(true);
    try {
      const response = await dentalApi.updateMember(editingId, buildPayload(editDraft));
      onMembersChanged?.(members.map((m) => (m.id === editingId ? response.data : m)));
      setEditingId(null);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (memberId) => {
    if (deletingId !== null) return;
    if (!window.confirm(t('deleteStaffConfirm'))) return;
    setError('');
    setDeletingId(memberId);
    try {
      await dentalApi.deleteMember(memberId);
      onMembersChanged?.(members.filter((m) => m.id !== memberId));
      if (editingId === memberId) setEditingId(null);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setDeletingId(null);
    }
  };

  const toggleCommissions = async () => {
    const next = !showCommissions;
    setShowCommissions(next);
    if (next && !commissionsData) {
      setLoadingCommissions(true);
      try {
        const res = await dentalApi.getMemberCommissions();
        setCommissionsData(res.data);
      } catch {
        setError(t('staffSaveFailed'));
      } finally {
        setLoadingCommissions(false);
      }
    }
  };

  const renderFormFields = (draft, setDraft) => (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          type="text"
          value={draft.full_name}
          onChange={(e) => setDraft((prev) => ({ ...prev, full_name: e.target.value }))}
          placeholder="Dr. Azizbek Rustamov"
          required
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <select
          value={draft.role}
          onChange={(e) => setDraft((prev) => ({ ...prev, role: e.target.value }))}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        >
          <option value="DENTIST">{t('roleDentist')}</option>
          <option value="RECEPTIONIST">{t('roleReceptionist')}</option>
          <option value="CLINIC_ADMIN">{t('roleClinicAdmin')}</option>
        </select>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          type="text"
          value={draft.specialty}
          onChange={(e) => setDraft((prev) => ({ ...prev, specialty: e.target.value }))}
          placeholder="Stomatolog-terapevt"
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="number"
          inputMode="numeric"
          value={draft.telegram_user_id}
          onChange={(e) => setDraft((prev) => ({ ...prev, telegram_user_id: e.target.value }))}
          placeholder={t('telegramUserId')}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          type="tel"
          value={draft.phone}
          onChange={(e) => setDraft((prev) => ({ ...prev, phone: e.target.value }))}
          placeholder="+998901234567"
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="password"
          value={draft.web_password || ''}
          onChange={(e) => setDraft((prev) => ({ ...prev, web_password: e.target.value }))}
          placeholder={draft.has_web_password ? t('webPasswordSavedHint') : t('webPasswordLabel')}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <input
          type="time"
          value={draft.work_start_time}
          onChange={(e) => setDraft((prev) => ({ ...prev, work_start_time: e.target.value }))}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-2 py-1.5 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="time"
          value={draft.work_end_time}
          onChange={(e) => setDraft((prev) => ({ ...prev, work_end_time: e.target.value }))}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-2 py-1.5 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="number"
          min="0"
          max="100"
          step="0.5"
          value={draft.commission_percent}
          onChange={(e) => setDraft((prev) => ({ ...prev, commission_percent: e.target.value }))}
          placeholder={t('commissionPercent')}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-2 py-1.5 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={draft.is_active}
          onChange={(e) => setDraft((prev) => ({ ...prev, is_active: e.target.checked }))}
          className="h-4 w-4 rounded accent-teal-600"
        />
        <span>{t('active')}</span>
      </label>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-300">{t('staffAndDoctorsSubtitle')}</p>
        <button
          type="button"
          onClick={() => {
            setError('');
            setEditingId(null);
            setShowAddForm((prev) => !prev);
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-200/80 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('addStaffMember')}</span>
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
          {error}
        </p>
      )}

      {showAddForm && (
        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-2xl border border-sky-200/70 bg-white/70 p-3 dark:border-sky-400/20 dark:bg-slate-950/60"
        >
          {renderFormFields(addDraft, setAddDraft)}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="flex-1 rounded-xl border border-slate-200/80 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-white/14 dark:text-slate-300"
            >
              {t('cancel')}
            </button>
            <SaveActionButton
              type="submit"
              isLoading={isSaving}
              label={t('save')}
              loadingLabel={t('saving')}
              doneLabel={t('saved')}
              className="flex flex-1 items-center justify-center rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            />
          </div>
        </form>
      )}

      {members.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200/80 p-4 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
          <Users className="mx-auto mb-1 h-4 w-4 opacity-60" />
          {t('noStaffMembersYet')}
        </p>
      ) : (
        <div className="space-y-2">
          {members.map((member) => (
            <div
              key={member.id}
              className={`rounded-2xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-950/50 ${
                member.is_active === false ? 'opacity-60' : ''
              }`}
            >
              {editingId === member.id ? (
                <form onSubmit={handleSaveEdit} className="space-y-3">
                  {renderFormFields(editDraft, setEditDraft)}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="flex-1 rounded-xl border border-slate-200/80 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-white/14 dark:text-slate-300"
                    >
                      {t('cancel')}
                    </button>
                    <SaveActionButton
                      type="submit"
                      isLoading={isSaving}
                      label={t('save')}
                      loadingLabel={t('saving')}
                      doneLabel={t('saved')}
                      className="flex flex-1 items-center justify-center rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                    />
                  </div>
                </form>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {member.full_name}
                      </p>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ROLE_STYLES[member.role] || ROLE_STYLES.DENTIST}`}>
                        {roleLabel(member.role)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {member.specialty} • {member.work_start_time || '09:00'}–{member.work_end_time || '19:00'}
                      {Number(member.commission_percent || 0) > 0 ? ` • ${member.commission_percent}%` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(member)}
                      aria-label={t('edit')}
                      className="rounded-lg p-1.5 text-sky-600 transition hover:bg-sky-500/10 dark:text-sky-400"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(member.id)}
                      disabled={deletingId === member.id}
                      aria-label={t('delete')}
                      className="rounded-lg p-1.5 text-rose-600 transition hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {members.length > 0 && (
        <div className="border-t border-slate-200/75 pt-2.5 dark:border-white/10">
          <button
            type="button"
            onClick={toggleCommissions}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-1 py-1 text-xs font-semibold text-teal-700 transition hover:text-teal-800 dark:text-teal-300"
          >
            <span className="inline-flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5" />
              {t('monthlyCommissions')}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showCommissions ? 'rotate-180' : ''}`} />
          </button>
          {showCommissions && (
            <div className="mt-2 space-y-1.5">
              {loadingCommissions ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">...</p>
              ) : (commissionsData?.items || []).map((row) => (
                <div
                  key={row.doctor_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/55 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-950/45"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">{row.full_name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {row.completed_count} ta • {row.commission_percent}%
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-bold text-emerald-600 dark:text-emerald-400">
                      {formatMoney ? formatMoney(row.commission_amount) : row.commission_amount}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {formatMoney ? formatMoney(row.total_revenue) : row.total_revenue}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

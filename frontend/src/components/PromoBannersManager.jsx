import React, { useState } from 'react';
import { Check, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { dentalApi } from '../api';
import SaveActionButton from './SaveActionButton';

const THEME_OPTIONS = [
  { id: 'sky', swatch: 'from-teal-600 to-cyan-700' },
  { id: 'emerald', swatch: 'from-emerald-600 to-teal-600' },
  { id: 'indigo', swatch: 'from-cyan-700 to-indigo-800' },
  { id: 'amber', swatch: 'from-amber-600 to-rose-600' },
];

const EMPTY_DRAFT = {
  badge: 'AKSIYA',
  title: '',
  description: '',
  cta_label: 'Tanlash',
  theme: 'sky',
  action_type: 'service',
  target_service_key: '',
  is_active: true,
};

/**
 * Dentist Profile manager for Patient Portal rotating promo & news banners.
 */
export default function PromoBannersManager({
  t,
  banners = [],
  services = [],
  onBannersChanged,
}) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [addDraft, setAddDraft] = useState(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(EMPTY_DRAFT);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');

  const handleCreate = async (e) => {
    e.preventDefault();
    if (isSaving || !addDraft.title.trim()) return;
    setError('');
    setIsSaving(true);
    try {
      const response = await dentalApi.createBanner({
        ...addDraft,
        badge: addDraft.badge.trim() || 'AKSIYA',
        title: addDraft.title.trim(),
        description: addDraft.description.trim(),
        cta_label: addDraft.cta_label.trim() || 'Tanlash',
        order: banners.length + 1,
      });
      onBannersChanged?.([...banners, response.data]);
      setAddDraft(EMPTY_DRAFT);
      setShowAddForm(false);
    } catch (err) {
      console.error('Banner create failed:', err);
      setError(err?.response?.data?.title?.[0] || t('bannerSaveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const startEdit = (banner) => {
    setError('');
    setShowAddForm(false);
    setEditingId(banner.id);
    setEditDraft({
      badge: banner.badge || '',
      title: banner.title || '',
      description: banner.description || '',
      cta_label: banner.cta_label || '',
      theme: banner.theme || 'sky',
      action_type: banner.action_type || 'service',
      target_service_key: banner.target_service_key || '',
      is_active: banner.is_active !== false,
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (isSaving || editingId === null || !editDraft.title.trim()) return;
    setError('');
    setIsSaving(true);
    try {
      const response = await dentalApi.updateBanner(editingId, {
        ...editDraft,
        badge: editDraft.badge.trim() || 'AKSIYA',
        title: editDraft.title.trim(),
        description: editDraft.description.trim(),
        cta_label: editDraft.cta_label.trim() || 'Tanlash',
      });
      onBannersChanged?.(
        banners.map((item) => (item.id === editingId ? response.data : item))
      );
      setEditingId(null);
    } catch (err) {
      console.error('Banner update failed:', err);
      setError(err?.response?.data?.title?.[0] || t('bannerSaveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (bannerId) => {
    if (deletingId !== null) return;
    setError('');
    setDeletingId(bannerId);
    try {
      await dentalApi.deleteBanner(bannerId);
      onBannersChanged?.(banners.filter((item) => item.id !== bannerId));
      if (editingId === bannerId) setEditingId(null);
    } catch (err) {
      console.error('Banner delete failed:', err);
      setError(t('bannerSaveFailed'));
    } finally {
      setDeletingId(null);
    }
  };

  const renderFormFields = (draft, setDraft) => (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <input
            type="text"
            value={draft.badge}
            onChange={(e) => setDraft((prev) => ({ ...prev, badge: e.target.value }))}
            maxLength={32}
            placeholder="-20% CHEGIRMA"
            className="box-border block w-full min-w-0 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2 text-[15px] text-slate-900 caret-sky-600 placeholder:text-slate-400 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:caret-sky-400 dark:placeholder:text-slate-500"
          />
          <p className="mt-0.5 pl-1 text-[11px] text-slate-500 dark:text-slate-400">
            {t('bannerBadgeLabel')}
          </p>
        </div>
        <div>
          <input
            type="text"
            value={draft.cta_label}
            onChange={(e) => setDraft((prev) => ({ ...prev, cta_label: e.target.value }))}
            maxLength={32}
            placeholder="Tanlash"
            className="box-border block w-full min-w-0 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2 text-[15px] text-slate-900 caret-sky-600 placeholder:text-slate-400 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:caret-sky-400 dark:placeholder:text-slate-500"
          />
          <p className="mt-0.5 pl-1 text-[11px] text-slate-500 dark:text-slate-400">
            {t('bannerCtaLabel')}
          </p>
        </div>
      </div>

      <div>
        <input
          type="text"
          value={draft.title}
          onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
          maxLength={120}
          placeholder={t('bannerTitlePlaceholder')}
          required
          className="box-border block w-full min-w-0 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2 text-[15px] text-slate-900 caret-sky-600 placeholder:text-slate-400 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:caret-sky-400 dark:placeholder:text-slate-500"
        />
        <p className="mt-0.5 pl-1 text-[11px] text-slate-500 dark:text-slate-400">
          {t('bannerTitleLabel')}
        </p>
      </div>

      <div>
        <input
          type="text"
          value={draft.description}
          onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
          maxLength={240}
          placeholder={t('bannerDescPlaceholder')}
          className="box-border block w-full min-w-0 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2 text-[15px] text-slate-900 caret-sky-600 placeholder:text-slate-400 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:caret-sky-400 dark:placeholder:text-slate-500"
        />
        <p className="mt-0.5 pl-1 text-[11px] text-slate-500 dark:text-slate-400">
          {t('bannerDescLabel')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <select
            value={draft.action_type === 'balance' ? '__balance__' : draft.target_service_key || ''}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__balance__') {
                setDraft((prev) => ({ ...prev, action_type: 'balance', target_service_key: '' }));
              } else {
                setDraft((prev) => ({ ...prev, action_type: 'service', target_service_key: val }));
              }
            }}
            className="box-border block w-full min-w-0 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2 text-[14px] text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/70 dark:text-white"
          >
            <option value="">{t('bannerActionAnyService')}</option>
            {services
              .filter((svc) => svc.is_active !== false)
              .map((svc) => (
                <option key={svc.key || svc.id} value={svc.key || ''}>
                  {svc.name}
                </option>
              ))}
            <option value="__balance__">{t('portalTabBalance')}</option>
          </select>
          <p className="mt-0.5 pl-1 text-[11px] text-slate-500 dark:text-slate-400">
            {t('bannerActionLabel')}
          </p>
        </div>

        <div>
          <div className="flex h-[38px] items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 dark:border-white/14 dark:bg-slate-950/70">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-label={opt.id}
                onClick={() => setDraft((prev) => ({ ...prev, theme: opt.id }))}
                className={`h-5 w-5 rounded-full bg-linear-to-br ${opt.swatch} transition ${
                  draft.theme === opt.id
                    ? 'scale-115 ring-2 ring-slate-900 ring-offset-1 dark:ring-white dark:ring-offset-slate-950'
                    : 'opacity-70 hover:opacity-100'
                }`}
              />
            ))}
          </div>
          <p className="mt-0.5 pl-1 text-[11px] text-slate-500 dark:text-slate-400">
            {t('bannerColorLabel')}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {t('bannersManagerSubtitle')}
        </p>
        <button
          type="button"
          onClick={() => {
            setError('');
            setEditingId(null);
            setShowAddForm((prev) => !prev);
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-200/80 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300"
        >
          <Plus className="h-3.5 w-3.5" />
          {t('addBanner')}
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
          {error}
        </p>
      )}

      {showAddForm && (
        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-2xl border border-sky-200/70 bg-white/75 p-3 dark:border-sky-400/20 dark:bg-slate-950/60"
        >
          {renderFormFields(addDraft, setAddDraft)}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-xl border border-slate-200/80 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-white dark:border-white/14 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20"
            >
              {t('cancel')}
            </button>
            <SaveActionButton
              type="submit"
              isLoading={isSaving}
              hasError={Boolean(error)}
              label={t('save')}
              loadingLabel={t('saving')}
              doneLabel={t('saved')}
              icon={<Check className="h-3.5 w-3.5" />}
              spinnerClassName="h-3.5 w-3.5"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
            />
          </div>
        </form>
      )}

      <div className="space-y-2">
        {banners.map((banner) => {
          const swatch =
            THEME_OPTIONS.find((opt) => opt.id === banner.theme)?.swatch || THEME_OPTIONS[0].swatch;
          if (editingId === banner.id) {
            return (
              <form
                key={banner.id}
                onSubmit={handleSaveEdit}
                className="space-y-3 rounded-2xl border border-sky-300/80 bg-white/80 p-3 dark:border-sky-400/30 dark:bg-slate-950/70"
              >
                {renderFormFields(editDraft, setEditDraft)}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-xl border border-slate-200/80 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-white dark:border-white/14 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20"
                  >
                    {t('cancel')}
                  </button>
                  <SaveActionButton
                    type="submit"
                    isLoading={isSaving}
                    hasError={Boolean(error)}
                    label={t('save')}
                    loadingLabel={t('saving')}
                    doneLabel={t('saved')}
                    icon={<Check className="h-3.5 w-3.5" />}
                    spinnerClassName="h-3.5 w-3.5"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
                  />
                </div>
              </form>
            );
          }

          return (
            <div
              key={banner.id}
              className="flex items-center justify-between gap-2.5 rounded-2xl border border-slate-200/75 bg-white/65 px-3 py-2.5 dark:border-white/10 dark:bg-slate-950/55"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-linear-to-br ${swatch} text-white shadow-xs`}
                >
                  <Megaphone className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {banner.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {banner.badge} • {banner.description || banner.cta_label}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => startEdit(banner)}
                  aria-label={t('edit')}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200/80 bg-white/80 text-slate-600 transition hover:bg-white dark:border-white/14 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={deletingId === banner.id}
                  onClick={() => handleDelete(banner.id)}
                  aria-label={t('delete')}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-rose-200/80 bg-rose-500/10 text-rose-600 transition hover:bg-rose-500/20 disabled:opacity-50 dark:border-rose-400/20 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

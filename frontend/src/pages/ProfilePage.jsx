import React from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Crown,
  Download,
  Link2,
  LogOut,
  Megaphone,
  Pencil,
  Phone,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Stethoscope,
  Trash2,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { saveCachedProfile } from '../api';
import { DoctorAvatar } from '../components/AppControls';
import ClinicIntegrationsManager from '../components/ClinicIntegrationsManager';
import ClinicMembersManager from '../components/ClinicMembersManager';
import ClinicSubscriptionManager from '../components/ClinicSubscriptionManager';
import ProfileAccordionSection from '../components/ProfileAccordionSection';
import PromoBannersManager from '../components/PromoBannersManager';
import RevenueChartCard from '../components/RevenueChartCard';
import SaveActionButton from '../components/SaveActionButton';
import WorkingHoursCard from '../components/WorkingHoursCard';
import {
  APP_VERSION,
  DEFAULT_DOCTOR_PROFILE,
  getCatalogServiceLabel,
} from '../utils/appHelpers';
import { formatUzbekPhoneDisplay } from '../utils/inputFormatters';

export default function ProfilePage({
  t,
  doctorProfile,
  sharedProfile,
  setSharedProfile,
  telegramUser,
  openProfileEdit,
  profileSuccessNotice,
  openProfileSection,
  toggleProfileSection,
  staffRole,
  clinicMembers,
  setClinicMembers,
  catalogServices,
  serviceCatalogError,
  serviceCatalogNotice,
  setServiceCatalogError,
  setServiceCatalogNotice,
  isAddingServiceOpen,
  setIsAddingServiceOpen,
  addServiceFormRef,
  handleCreateCatalogService,
  newServiceDraft,
  setNewServiceDraft,
  isCreatingService,
  editingServiceId,
  savingServiceId,
  deletingServiceId,
  editServiceFormRef,
  handleSaveCatalogService,
  serviceDraft,
  setServiceDraft,
  cancelServiceEditor,
  openServiceEditor,
  handleDeleteCatalogService,
  stats,
  formatMoney,
  revenueRefreshTick,
  subscriptionInfo,
  setSubscriptionInfo,
  promoBanners,
  setPromoBanners,
  reopenOnboarding,
  pwaInstall,
  authMode,
  onWebLogout,
}) {
  return (
    <section className="flex flex-col transition-transform duration-300 ease-out">
      <header className="mt-2 mb-4 flex items-center justify-between gap-3 px-1">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t('profile')}</h2>
          <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">{t('profileSubtitle')}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {authMode === 'web_token' && onWebLogout && (
            <button
              type="button"
              onClick={onWebLogout}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-rose-200/80 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 active:scale-95 dark:border-rose-400/25 dark:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t('webLogout')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openProfileEdit}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-white/70 bg-white/55 px-3 py-1.5 text-xs font-semibold text-sky-700 shadow-sm shadow-sky-950/5 backdrop-blur-md transition hover:bg-white/80 active:scale-95 dark:border-white/15 dark:bg-slate-800/75 dark:text-sky-300 dark:hover:bg-slate-700/80"
          >
            <Pencil className="h-3.5 w-3.5" />
            {t('edit')}
          </button>
        </div>
      </header>

      {profileSuccessNotice && (
        <div
          role="status"
          className="mb-3 flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-medium text-emerald-700 backdrop-blur-md dark:border-emerald-400/20 dark:bg-emerald-400/15 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{profileSuccessNotice}</span>
        </div>
      )}

      {(pwaInstall?.canInstall || pwaInstall?.isIosHint) && !pwaInstall?.isInstalled && (
        <div className="glass-card mb-3 flex items-center justify-between gap-3 rounded-3xl px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white">{t('pwaInstallTitle')}</p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              {pwaInstall.canInstall ? t('pwaInstallSubtitle') : t('pwaIosHint')}
            </p>
          </div>
          {pwaInstall.canInstall && (
            <button
              type="button"
              onClick={() => void pwaInstall.promptInstall()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-teal-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('pwaInstallBtn')}</span>
            </button>
          )}
        </div>
      )}

      <div className="glass-card relative mb-3 overflow-visible rounded-3xl">
        <div className="rounded-t-3xl bg-linear-to-br from-teal-600/95 via-teal-600/95 to-cyan-700/95 p-5 text-white backdrop-blur-md">
          <div className="flex items-center gap-3.5">
            <DoctorAvatar
              name={doctorProfile.name}
              avatar={doctorProfile.avatar}
              className="h-16 w-16 bg-white/20 text-lg text-white ring-2 ring-white/35 backdrop-blur-md"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-sky-100">{t('doctor')}</p>
              <h3 className="truncate text-lg font-bold">{doctorProfile.name}</h3>
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-200/90 px-4 dark:divide-slate-700/80">
          <div className="flex items-center gap-3 py-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
              <Stethoscope className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-600 dark:text-slate-300">{t('specialist')}</p>
              <p className="mt-0.5 truncate text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                {!doctorProfile.specialty || doctorProfile.specialty === DEFAULT_DOCTOR_PROFILE.specialty
                  ? t('defaultSpecialty')
                  : doctorProfile.specialty}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 py-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
              <Building2 className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-600 dark:text-slate-300">{t('clinic')}</p>
              <p className="mt-0.5 truncate text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">{doctorProfile.clinic}</p>
            </div>
          </div>
          {doctorProfile.phone && (
            <div className="flex items-center gap-3 py-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300">
                <Phone className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-600 dark:text-slate-300">{t('phone')}</p>
                <p className="mt-0.5 truncate text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                  {formatUzbekPhoneDisplay(doctorProfile.phone)}
                </p>
              </div>
            </div>
          )}
          {telegramUser && (
            <div className="flex items-center gap-3 py-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300">
                <User className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-600 dark:text-slate-300">{t('telegramUserId')}</p>
                <p className="mt-0.5 truncate font-mono text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                  {telegramUser.id ?? t('notEntered')}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <ProfileAccordionSection
        title={t('workingHoursTitle')}
        subtitle={t('workingHoursSubtitle')}
        icon={<Clock className="h-4.5 w-4.5" />}
        iconTone="sky"
        badge={`${sharedProfile?.work_start_time || '09:00'}–${sharedProfile?.work_end_time || '19:00'}`}
        isOpen={openProfileSection === 'hours'}
        onToggle={() => toggleProfileSection('hours')}
      >
        <WorkingHoursCard
          profile={sharedProfile}
          onUpdated={(updated) => {
            setSharedProfile(updated);
            saveCachedProfile(updated);
          }}
          t={t}
          embedded
        />
      </ProfileAccordionSection>

      {staffRole === 'CLINIC_ADMIN' && (
        <ProfileAccordionSection
          title={t('staffAndDoctors')}
          subtitle={t('staffAndDoctorsSubtitle')}
          icon={<Users className="h-4.5 w-4.5" />}
          iconTone="emerald"
          badge={clinicMembers.length > 0 ? String(clinicMembers.length) : null}
          isOpen={openProfileSection === 'members'}
          onToggle={() => toggleProfileSection('members')}
        >
          <ClinicMembersManager
            t={t}
            members={clinicMembers}
            onMembersChanged={setClinicMembers}
            formatMoney={formatMoney}
          />
        </ProfileAccordionSection>
      )}

      <ProfileAccordionSection
        title={t('servicesAndPrices')}
        icon={<ClipboardList className="h-4.5 w-4.5" />}
        iconTone="indigo"
        badge={String(catalogServices.length)}
        isOpen={openProfileSection === 'services'}
        onToggle={() => toggleProfileSection('services')}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t('portalServicesSubtitle')}
            </p>
            <button
              type="button"
              onClick={() => {
                setServiceCatalogError('');
                setServiceCatalogNotice('');
                setIsAddingServiceOpen((prev) => !prev);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-200/80 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>{t('addService')}</span>
            </button>
          </div>

          {serviceCatalogNotice && (
            <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{serviceCatalogNotice}</span>
            </p>
          )}
          {serviceCatalogError && (
            <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
              {serviceCatalogError}
            </p>
          )}

          {isAddingServiceOpen && (
            <form
              ref={addServiceFormRef}
              onSubmit={handleCreateCatalogService}
              className="space-y-2.5 rounded-2xl border border-sky-200/80 bg-white/75 p-3 dark:border-white/15 dark:bg-slate-950/65"
            >
              <div>
                <input
                  id="new-catalog-service-name"
                  type="text"
                  value={newServiceDraft.name}
                  onChange={(e) => setNewServiceDraft({ ...newServiceDraft, name: e.target.value })}
                  placeholder={t('serviceName')}
                  disabled={isCreatingService}
                  className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                  required
                />
                <label
                  htmlFor="new-catalog-service-name"
                  className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  {t('serviceName')}
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <input
                    id="new-catalog-service-duration"
                    type="number"
                    min="15"
                    max="240"
                    step="5"
                    value={newServiceDraft.duration_minutes}
                    onChange={(e) => setNewServiceDraft({ ...newServiceDraft, duration_minutes: e.target.value })}
                    placeholder={t('serviceDurationMinutes')}
                    disabled={isCreatingService}
                    className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                    required
                  />
                  <label
                    htmlFor="new-catalog-service-duration"
                    className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    {t('serviceDurationMinutes')}
                  </label>
                </div>
                <div>
                  <input
                    id="new-catalog-service-price"
                    type="text"
                    inputMode="decimal"
                    value={newServiceDraft.price}
                    onChange={(e) => setNewServiceDraft({ ...newServiceDraft, price: e.target.value })}
                    placeholder={t('servicePrice')}
                    disabled={isCreatingService}
                    className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                    required
                  />
                  <label
                    htmlFor="new-catalog-service-price"
                    className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    {t('servicePrice')}
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddingServiceOpen(false)}
                  disabled={isCreatingService}
                  className="rounded-xl border border-slate-200/80 bg-white/75 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200"
                >
                  {t('cancel')}
                </button>
                <SaveActionButton
                  type="submit"
                  isLoading={isCreatingService}
                  hasError={Boolean(serviceCatalogError)}
                  label={t('save')}
                  loadingLabel={t('saving')}
                  doneLabel={t('saved')}
                  spinnerClassName="h-3.5 w-3.5"
                  className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                />
              </div>
            </form>
          )}

          <div className="space-y-2">
            {catalogServices.map((service) => {
              const isEditingThis = editingServiceId === service.id;
              const isSavingThis = savingServiceId === service.id;
              const isDeletingThis = deletingServiceId === service.id;
              const isPlaceholder = typeof service.id === 'string' && service.id.startsWith('default-');
              return (
                <div
                  key={service.id ?? service.name}
                  className="rounded-2xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 dark:border-white/14 dark:bg-slate-900/70"
                >
                  {isEditingThis ? (
                    <form ref={editServiceFormRef} onSubmit={(e) => handleSaveCatalogService(e, service)} className="space-y-2">
                      <div>
                        <input
                          id={`edit-catalog-service-name-${service.id}`}
                          type="text"
                          value={serviceDraft.name}
                          onChange={(e) => setServiceDraft({ ...serviceDraft, name: e.target.value })}
                          placeholder={t('serviceName')}
                          disabled={isSavingThis}
                          className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                          required
                        />
                        <label
                          htmlFor={`edit-catalog-service-name-${service.id}`}
                          className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                        >
                          {t('serviceName')}
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <input
                            id={`edit-catalog-service-duration-${service.id}`}
                            type="number"
                            min="15"
                            max="240"
                            step="5"
                            value={serviceDraft.duration_minutes}
                            onChange={(e) => setServiceDraft({ ...serviceDraft, duration_minutes: e.target.value })}
                            placeholder={t('serviceDurationMinutes')}
                            disabled={isSavingThis}
                            className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                            required
                          />
                          <label
                            htmlFor={`edit-catalog-service-duration-${service.id}`}
                            className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                          >
                            {t('serviceDurationMinutes')}
                          </label>
                        </div>
                        <div>
                          <input
                            id={`edit-catalog-service-price-${service.id}`}
                            type="text"
                            inputMode="decimal"
                            value={serviceDraft.price}
                            onChange={(e) => setServiceDraft({ ...serviceDraft, price: e.target.value })}
                            placeholder={t('servicePrice')}
                            disabled={isSavingThis}
                            className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                            required
                          />
                          <label
                            htmlFor={`edit-catalog-service-price-${service.id}`}
                            className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                          >
                            {t('servicePrice')}
                          </label>
                        </div>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={cancelServiceEditor}
                          disabled={isSavingThis}
                          className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200"
                        >
                          {t('cancel')}
                        </button>
                        <SaveActionButton
                          type="submit"
                          isLoading={isSavingThis}
                          hasError={Boolean(serviceCatalogError)}
                          label={t('save')}
                          loadingLabel={t('saving')}
                          doneLabel={t('saved')}
                          spinnerClassName="h-3.5 w-3.5"
                          className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                        />
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {getCatalogServiceLabel(service, t)}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {t('portalDurationMinutes', { minutes: service.duration_minutes || 30 })}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-sm font-bold text-sky-600 dark:text-sky-400">
                          {formatMoney(service.price)}
                        </span>
                        <button
                          type="button"
                          onClick={() => openServiceEditor(service)}
                          disabled={savingServiceId !== null || deletingServiceId !== null}
                          aria-label={t('editPrice')}
                          title={t('edit')}
                          className="rounded-xl border border-slate-200/80 bg-slate-50 p-1.5 text-slate-700 transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {!isPlaceholder && catalogServices.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCatalogService(service)}
                            disabled={savingServiceId !== null || deletingServiceId !== null}
                            aria-label={t('delete')}
                            className="rounded-xl border border-rose-200/70 bg-rose-50/80 p-1.5 text-rose-600 transition hover:bg-rose-100 dark:border-rose-400/20 dark:bg-rose-500/15 dark:text-rose-300"
                          >
                            {isDeletingThis
                              ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              : <Trash2 className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </ProfileAccordionSection>

      <ProfileAccordionSection
        title={t('revenueStats')}
        icon={<Wallet className="h-4.5 w-4.5" />}
        iconTone="emerald"
        badge={stats?.monthly_revenue ? formatMoney(stats.monthly_revenue) : null}
        isOpen={openProfileSection === 'revenue'}
        onToggle={() => toggleProfileSection('revenue')}
      >
        <RevenueChartCard
          t={t}
          formatMoney={formatMoney}
          fallbackMonthlyRevenue={stats?.monthly_revenue}
          refreshTrigger={revenueRefreshTick}
          embedded
        />
      </ProfileAccordionSection>

      {staffRole === 'CLINIC_ADMIN' && (
        <ProfileAccordionSection
          title={t('subscriptionTitle')}
          subtitle={t('subscriptionSubtitle')}
          icon={<Crown className="h-4.5 w-4.5" />}
          iconTone="indigo"
          badge={
            subscriptionInfo
              ? subscriptionInfo.is_active_now === false
                ? t('subscriptionExpired')
                : subscriptionInfo.plan_display || subscriptionInfo.plan
              : null
          }
          isOpen={openProfileSection === 'subscription'}
          onToggle={() => toggleProfileSection('subscription')}
        >
          <ClinicSubscriptionManager
            t={t}
            formatMoney={formatMoney}
            onSubscriptionUpdated={(sub) => setSubscriptionInfo(sub)}
          />
        </ProfileAccordionSection>
      )}

      {staffRole === 'CLINIC_ADMIN' && (
        <ProfileAccordionSection
          title={t('integrationsTitle')}
          subtitle={t('integrationsSubtitle')}
          icon={<Link2 className="h-4.5 w-4.5" />}
          iconTone="sky"
          isOpen={openProfileSection === 'integrations'}
          onToggle={() => toggleProfileSection('integrations')}
        >
          <ClinicIntegrationsManager t={t} />
        </ProfileAccordionSection>
      )}

      {staffRole === 'CLINIC_ADMIN' && (
        <ProfileAccordionSection
          title={t('bannersManagerTitle')}
          icon={<Megaphone className="h-4.5 w-4.5" />}
          iconTone="sky"
          badge={promoBanners.length > 0 ? String(promoBanners.length) : null}
          isOpen={openProfileSection === 'banners'}
          onToggle={() => toggleProfileSection('banners')}
        >
          <PromoBannersManager
            t={t}
            banners={promoBanners}
            services={catalogServices}
            onBannersChanged={setPromoBanners}
          />
        </ProfileAccordionSection>
      )}

      <ProfileAccordionSection
        title={t('aboutApp')}
        subtitle={t('appVersion', { version: APP_VERSION })}
        icon={<Sparkles className="h-4.5 w-4.5" />}
        iconTone="slate"
        isOpen={openProfileSection === 'about'}
        onToggle={() => toggleProfileSection('about')}
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('aboutAppText')}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/90 pt-2.5 dark:border-slate-700/80">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {t('appVersion', { version: APP_VERSION })}
          </p>
          <button
            type="button"
            onClick={reopenOnboarding}
            className="inline-flex items-center gap-1 rounded-xl border border-sky-200/70 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t('onboardingReplay')}
          </button>
        </div>
      </ProfileAccordionSection>
    </section>
  );
}

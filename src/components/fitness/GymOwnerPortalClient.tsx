'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Dumbbell,
  ExternalLink,
  ImagePlus,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { StatusPill, type StatusTone } from '@/components/common/BrandUI';
import { EmptyState } from '@/components/common/EmptyState';
import { FieldInfoTooltip } from '@/components/common/FieldInfoTooltip';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { HeaderSettingsPopover } from '@/components/customer/HeaderSettingsPopover';
import { GymAnnouncementSheet } from '@/components/fitness/GymAnnouncementSheet';
import { GymMembersTrackerPanel } from '@/components/fitness/GymMembersTrackerPanel';
import { readSavedTownChoice } from '@/components/storefront/TownDetectionPrompt';
import { apiFetch } from '@/lib/api/client';
import { createSignInHref } from '@/lib/auth/return-to';
import {
  FITNESS_FACILITY_OPTIONS,
  type GymBatch,
  type GymBatchGender,
  type GymCoach,
  type GymPlan,
  type PublicServiceBusiness,
  type ServiceLead,
  type ServiceLeadStatus,
} from '@/lib/fitness/types';
import {
  addMonthsToYmd,
  formatYmdDisplay,
  getTodayIstYmd,
  inferMonthsFromPlanLabel,
  isValidUpiId,
} from '@/lib/fitness/validation';
import { buildGoogleMapsUrl } from '@/lib/maps';
import { uploadTownHubPhoto } from '@/lib/town-hub/compress-image';
import { formatInrAmount, normalizeIndianPhoneDigits } from '@/lib/town-hub/validation';

interface GymOwnerPortalClientProps {
  locale: 'en' | 'kn';
}

type ProfileSectionId =
  | 'basic'
  | 'location'
  | 'payment'
  | 'batches'
  | 'plans'
  | 'trainers';

const DEFAULT_BATCH: GymBatch = {
  label: 'Morning Batch',
  labelKn: '',
  startTime: '05:30',
  endTime: '10:00',
  gender: 'unisex',
};

const DEFAULT_PLANS: GymPlan[] = [
  { durationLabel: '1 Month', priceInr: 1000, months: 1 },
  { durationLabel: '3 Months', priceInr: 2700, months: 3 },
  { durationLabel: '12 Months', priceInr: 8500, months: 12 },
];

// Standardized CR-58 Gym Partner form classes (data-surface="fitness" accents)
const FIELD_LABEL = 'block text-xs font-semibold leading-[1.4] text-ink-secondary';
const FIELD_BASE =
  'min-h-[44px] w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted transition-colors duration-150 focus:border-sf-accent focus:outline-none focus:ring-2 focus:ring-sf-accent/20';
const FIELD_COMPACT =
  'min-h-[40px] w-full min-w-0 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink placeholder:text-muted transition-colors duration-150 focus:border-sf-accent focus:outline-none focus:ring-2 focus:ring-sf-accent/20';
const SUBCARD = 'rounded-xl border border-line bg-surface-subtle p-2.5';

function AccordionSection({
  id,
  open,
  title,
  pillLabel,
  pillTone,
  onToggle,
  children,
}: {
  id: ProfileSectionId;
  open: boolean;
  title: string;
  pillLabel: string;
  pillTone: StatusTone;
  onToggle: (id: ProfileSectionId) => void;
  children: ReactNode;
}) {
  const panelId = `gym-sec-${id}`;
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-2xs">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => onToggle(id)}
        className="flex min-h-[54px] w-full items-center justify-between gap-2.5 px-3.5 py-3 text-left transition-colors duration-150 hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sf-accent"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-sm font-bold leading-[1.35] text-ink">
            {title}
          </span>
          <StatusPill tone={pillTone} className="shrink-0 tabular-nums">
            {pillLabel}
          </StatusPill>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            open ? 'rotate-180 text-sf-accent-ink' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={panelId}
          className="space-y-3 border-t border-line px-3.5 py-3.5"
        >
          {children}
        </div>
      )}
    </section>
  );
}

export function GymOwnerPortalClient({ locale }: GymOwnerPortalClientProps) {
  const t = useTranslations('fitness');
  const { user, ready: authReady } = useAuthSession();
  const { config } = usePublicConfig();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cities = Object.values(config.cities || {});

  const [tab, setTab] = useState<'profile' | 'leads' | 'members'>('profile');
  const [openSection, setOpenSection] = useState<ProfileSectionId | null>('basic');
  const [loading, setLoading] = useState(true);
  const [existing, setExisting] = useState<PublicServiceBusiness | null>(null);
  const [leads, setLeads] = useState<ServiceLead[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);

  // Lead -> Member conversion sheet
  const [convertLead, setConvertLead] = useState<ServiceLead | null>(null);
  const [convertPlan, setConvertPlan] = useState('1 Month');
  const [convertAmount, setConvertAmount] = useState('');
  const [convertStart, setConvertStart] = useState(getTodayIstYmd());
  const [convertBusy, setConvertBusy] = useState(false);

  // Quick Gym Offer / Notice sheet
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [clearingAnn, setClearingAnn] = useState(false);

  // Form state (English-only input; Kannada auto-translated server-side via autoTranslateKn.ts)
  const [townId, setTownId] = useState('');
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const [landmark, setLandmark] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [instagram, setInstagram] = useState('');
  const [upiId, setUpiId] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [admissionFeeInr, setAdmissionFeeInr] = useState('');
  const [facilities, setFacilities] = useState<string[]>(['Weights', 'Cardio']);
  const [batches, setBatches] = useState<GymBatch[]>([DEFAULT_BATCH]);
  const [plans, setPlans] = useState<GymPlan[]>(DEFAULT_PLANS);
  const [coaches, setCoaches] = useState<GymCoach[]>([]);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [leadBusyId, setLeadBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const toggleSection = (id: ProfileSectionId) => {
    setOpenSection((prev) => (prev === id ? null : id));
  };

  const hydrateFromGym = useCallback((gym: PublicServiceBusiness) => {
    setExisting(gym);
    setTownId(gym.townId);
    setName(gym.name);
    setAbout(gym.about);
    setLandmark(gym.landmark);
    setAddress(gym.address);
    setPhone(gym.phone);
    setWhatsapp(gym.whatsapp || '');
    setInstagram(gym.instagram || '');
    setUpiId(gym.upiId || '');
    setCoverImage(gym.coverImage || '');
    setAdmissionFeeInr(
      gym.admissionFeeInr !== undefined && gym.admissionFeeInr !== null
        ? String(gym.admissionFeeInr)
        : ''
    );
    setFacilities(gym.facilities?.length ? gym.facilities : []);
    setBatches(gym.batches?.length ? gym.batches : [DEFAULT_BATCH]);
    setPlans(gym.plans?.length ? gym.plans : DEFAULT_PLANS);
    setCoaches(gym.coaches || []);
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      queueMicrotask(() => setLoading(false));
      return;
    }
    let active = true;
    void apiFetch('/api/v1/fitness/gyms?mine=1', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: PublicServiceBusiness[] } | null) => {
        if (!active) return;
        const first = data?.items?.[0];
        if (first) {
          hydrateFromGym(first);
        } else {
          const saved = readSavedTownChoice();
          const fallbackTown =
            (saved?.cityId && config.cities?.[saved.cityId] ? saved.cityId : '') ||
            cities[0]?.id ||
            '';
          setTownId(fallbackTown);
          setPhone((user.phone || '').replace(/\D/g, '').slice(-10));
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user, hydrateFromGym, config.cities, cities]);

  useEffect(() => {
    if (!existing && !townId && cities.length > 0) {
      const saved = readSavedTownChoice();
      const next = (saved?.cityId && config.cities?.[saved.cityId] ? saved.cityId : '') || cities[0].id;
      queueMicrotask(() => setTownId(next));
    }
  }, [existing, townId, cities, config.cities]);

  const loadLeads = useCallback(async (businessId: string) => {
    setLeadsLoading(true);
    try {
      const res = await apiFetch(
        `/api/v1/fitness/leads?businessId=${encodeURIComponent(businessId)}&limit=20`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const json = (await res.json()) as { items?: ServiceLead[] };
        setLeads(Array.isArray(json.items) ? json.items : []);
      }
    } finally {
      setLeadsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'leads' || !existing?.id) return;
    let active = true;
    const bizId = existing.id;
    queueMicrotask(() => {
      if (active) void loadLeads(bizId);
    });
    return () => {
      active = false;
    };
  }, [tab, existing?.id, loadLeads]);

  const handleCoverUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const uploaded = await uploadTownHubPhoto(
        file,
        'hylodirect/fitness/gyms',
        name || 'Gym cover'
      );
      setCoverImage(uploaded.src);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFeedback(null);

    // Client-side validation with automatic accordion expansion (CR-58)
    if (!townId || name.trim().length < 2) {
      setOpenSection('basic');
      setFeedback({ kind: 'err', text: t('errFixBasic') });
      return;
    }
    if (!landmark.trim() || !address.trim() || !normalizeIndianPhoneDigits(phone)) {
      setOpenSection('location');
      setFeedback({ kind: 'err', text: t('errFixLocation') });
      return;
    }
    if (upiId.trim() && !isValidUpiId(upiId)) {
      setOpenSection('payment');
      setFeedback({ kind: 'err', text: t('errFixUpi') });
      return;
    }
    const validBatches = batches.filter((b) => b.label.trim() && b.startTime && b.endTime);
    if (validBatches.length === 0) {
      setOpenSection('batches');
      setFeedback({ kind: 'err', text: t('errFixBatches') });
      return;
    }
    const validPlans = plans.filter((p) => p.durationLabel.trim() && Number(p.priceInr) >= 100);
    if (validPlans.length === 0) {
      setOpenSection('plans');
      setFeedback({ kind: 'err', text: t('errFixPlans') });
      return;
    }

    setSaving(true);
    const townObj = config.cities?.[townId];
    const townName = townObj?.name?.en || townId;

    const payload = {
      townId,
      townName,
      name: name.trim(),
      about: about.trim(),
      landmark: landmark.trim(),
      address: address.trim(),
      phone: phone.trim(),
      whatsapp: whatsapp.trim(),
      instagram: instagram.trim(),
      upiId: upiId.trim(),
      coverImage: coverImage.trim(),
      facilities,
      batches: validBatches.map((b) => ({
        label: b.label.trim(),
        startTime: b.startTime,
        endTime: b.endTime,
        gender: b.gender,
      })),
      plans: validPlans.map((p) => ({
        durationLabel: p.durationLabel.trim(),
        priceInr: Math.round(Number(p.priceInr)),
        ...(p.months ? { months: p.months } : {}),
      })),
      coaches: coaches
        .filter((c) => c.name.trim())
        .map((c) => ({ name: c.name.trim(), specialty: c.specialty.trim() || 'Fitness Coach' })),
      admissionFeeInr: admissionFeeInr.trim() ? Number(admissionFeeInr) : 0,
    };

    try {
      const res = existing
        ? await apiFetch(`/api/v1/fitness/gyms/${encodeURIComponent(existing.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await apiFetch('/api/v1/fitness/gyms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const json = (await res.json()) as {
        item?: PublicServiceBusiness;
        requiresApproval?: boolean;
        error?: string;
      };
      if (!res.ok || !json.item) {
        setFeedback({ kind: 'err', text: json.error || 'Could not save gym profile.' });
        return;
      }
      hydrateFromGym(json.item);
      setFeedback({
        kind: 'ok',
        text: json.requiresApproval ? t('ownerPendingNote') : t('ownerSavedMsg'),
      });
    } catch {
      setFeedback({ kind: 'err', text: 'Could not save gym profile.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (action: 'pause' | 'activate') => {
    if (!existing || statusBusy) return;
    setStatusBusy(true);
    try {
      const res = await apiFetch(`/api/v1/fitness/gyms/${encodeURIComponent(existing.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { item?: PublicServiceBusiness; error?: string };
      if (res.ok && json.item) {
        hydrateFromGym(json.item);
      } else {
        setFeedback({ kind: 'err', text: json.error || 'Status update failed.' });
      }
    } finally {
      setStatusBusy(false);
    }
  };

  const handleLeadStatus = async (leadId: string, status: ServiceLeadStatus) => {
    if (status === 'converted') {
      const target = leads.find((l) => l.id === leadId);
      if (target && existing) {
        const firstPlan = existing.plans[0];
        setConvertLead(target);
        setConvertPlan(firstPlan?.durationLabel || '1 Month');
        setConvertAmount(String(firstPlan?.priceInr ?? ''));
        setConvertStart(getTodayIstYmd());
        return;
      }
    }
    if (leadBusyId) return;
    setLeadBusyId(leadId);
    try {
      const res = await apiFetch(`/api/v1/fitness/leads/${encodeURIComponent(leadId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setLeads((prev) =>
          prev.map((lead) => (lead.id === leadId ? { ...lead, status } : lead))
        );
      }
    } finally {
      setLeadBusyId(null);
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertLead || !existing || convertBusy) return;
    setConvertBusy(true);
    try {
      const expiryDate = addMonthsToYmd(convertStart, inferMonthsFromPlanLabel(convertPlan));
      const res = await apiFetch('/api/v1/fitness/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessId: existing.id,
          sourceLeadId: convertLead.id,
          name: convertLead.userName,
          phone: convertLead.userPhone,
          planLabel: convertPlan,
          amountPaidInr: Number(convertAmount || 0),
          startDate: convertStart,
          expiryDate,
          batchLabel: convertLead.preferredSlot || existing.batches[0]?.label || 'General',
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ kind: 'err', text: json.error || t('membersErrorMsg') });
        return;
      }
      setLeads((prev) =>
        prev.map((lead) => (lead.id === convertLead.id ? { ...lead, status: 'converted' } : lead))
      );
      setConvertLead(null);
      setFeedback({ kind: 'ok', text: t('membersConvertedMsg') });
    } finally {
      setConvertBusy(false);
    }
  };

  const handleClearAnnouncement = async () => {
    if (!existing || clearingAnn) return;
    setClearingAnn(true);
    try {
      const res = await apiFetch(`/api/v1/fitness/gyms/${encodeURIComponent(existing.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear_announcement' }),
      });
      const json = (await res.json()) as { item?: PublicServiceBusiness };
      if (res.ok && json.item) hydrateFromGym(json.item);
    } finally {
      setClearingAnn(false);
    }
  };

  const returnPath = `/${locale}/partner/fitness`;
  const basicComplete = Boolean(townId && name.trim().length >= 2);
  const locationComplete = Boolean(
    landmark.trim() && address.trim() && normalizeIndianPhoneDigits(phone)
  );
  const validCoachCount = coaches.filter((c) => c.name.trim()).length;
  const activeTownName = config.cities?.[townId]?.name?.en || townId;
  const mapsPreviewHref =
    address.trim() || landmark.trim()
      ? buildGoogleMapsUrl({
          name: name.trim() || 'Gym',
          address: [address.trim(), landmark.trim()].filter(Boolean).join(', '),
          townName: activeTownName,
        })
      : '';

  return (
    <div
      data-surface="fitness"
      data-module="gyms"
      className="min-h-screen w-full max-w-full overflow-x-clip bg-canvas pb-28 text-ink"
    >
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={`/${locale}/town-hub?tab=gyms`}
              aria-label={t('ownerBackToGyms')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-surface-subtle"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold leading-[1.35] text-ink">
                {t('ownerPortalTitle')}
              </h1>
              <p className="truncate text-xs leading-[1.4] text-ink-secondary">
                {t('ownerPortalSubtitle')}
              </p>
            </div>
          </div>
          <HeaderSettingsPopover />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-3 px-3.5 pt-3.5 sm:px-6">
        {!authReady || loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
          </div>
        ) : !user ? (
          <div className="space-y-4 rounded-2xl border border-line bg-surface p-6 text-center">
            <EmptyState
              icon={Dumbbell}
              title={t('ownerSignInTitle')}
              description={t('ownerSignInDesc')}
            />
            <Link
              href={createSignInHref(locale, returnPath)}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-sf-cta px-6 text-sm font-semibold text-white hover:bg-sf-cta-hover"
            >
              {t('signInCta')}
            </Link>
          </div>
        ) : (
          <>
            {/* Status strip + Segmented Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-2.5">
              <div className="flex items-center gap-2">
                <StatusPill
                  tone={
                    existing?.status === 'active'
                      ? 'success'
                      : existing?.status === 'pending'
                        ? 'accent'
                        : 'neutral'
                  }
                >
                  {existing?.status === 'active'
                    ? t('ownerStatusActive')
                    : existing?.status === 'pending'
                      ? t('ownerStatusPending')
                      : existing?.status === 'paused'
                        ? t('ownerStatusPaused')
                        : t('planStarter')}
                </StatusPill>
                {existing && existing.status !== 'pending' && (
                  <button
                    type="button"
                    disabled={statusBusy}
                    onClick={() =>
                      void handleToggleStatus(existing.status === 'active' ? 'pause' : 'activate')
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50"
                  >
                    {existing.status === 'active' ? (
                      <>
                        <Pause className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        <span>{t('ownerPauseBtn')}</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        <span>{t('ownerActivateBtn')}</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="grid w-full grid-cols-3 gap-1 rounded-xl bg-surface-subtle p-1 sm:w-auto sm:inline-flex">
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className={`min-h-[36px] rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    tab === 'profile' ? 'bg-sf-cta text-white' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {t('ownerTabProfile')}
                </button>
                <button
                  type="button"
                  disabled={!existing}
                  onClick={() => setTab('leads')}
                  className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    tab === 'leads' ? 'bg-sf-cta text-white' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{t('ownerTabLeads')}</span>
                </button>
                <button
                  type="button"
                  disabled={!existing}
                  onClick={() => setTab('members')}
                  className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    tab === 'members' ? 'bg-sf-cta text-white' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{t('ownerTabMembers')}</span>
                </button>
              </div>
            </div>

            {existing && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sf-accent-border bg-sf-accent-soft p-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Megaphone className="h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-sf-accent-ink">
                      {existing.announcement ? existing.announcement.title : t('announcementCardTitle')}
                    </p>
                    {existing.announcement?.expiresAt && (
                      <p className="text-xs text-ink-secondary tabular-nums">
                        {formatYmdDisplay(existing.announcement.expiresAt, locale)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAnnouncementOpen(true)}
                    className="min-h-[34px] rounded-xl bg-sf-cta px-3 text-xs font-semibold text-white hover:bg-sf-cta-hover"
                  >
                    {existing.announcement ? t('announcementEditBtn') : t('announcementAddBtn')}
                  </button>
                  {existing.announcement && (
                    <button
                      type="button"
                      disabled={clearingAnn}
                      onClick={() => void handleClearAnnouncement()}
                      className="min-h-[34px] rounded-xl border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink-secondary hover:text-danger disabled:opacity-50"
                    >
                      {t('announcementClearBtn')}
                    </button>
                  )}
                </div>
              </div>
            )}

            {feedback && (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-[1.45] ${
                  feedback.kind === 'ok'
                    ? 'border-sf-accent-border bg-sf-accent-soft text-sf-accent-ink'
                    : 'border-danger/30 bg-danger-surface text-danger'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {tab === 'profile' ? (
              <form
                id="gym-profile-form"
                noValidate
                onSubmit={(e) => void handleSave(e)}
                className="space-y-2.5"
              >
                <div className="flex items-center gap-1.5 px-1">
                  <span className="text-xs font-medium text-muted">
                    {t('ownerAutoTranslateTip')}
                  </span>
                </div>

                {/* Section 1: Basic Info (open by default) */}
                <AccordionSection
                  id="basic"
                  open={openSection === 'basic'}
                  title={t('secBasicTitle')}
                  pillLabel={basicComplete ? t('pillComplete') : t('pillRequired')}
                  pillTone={basicComplete ? 'success' : 'accent'}
                  onToggle={toggleSection}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className={FIELD_LABEL}>{t('ownerFieldTown')}</span>
                      <select
                        value={townId}
                        onChange={(e) => setTownId(e.target.value)}
                        className={FIELD_BASE}
                      >
                        {cities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name?.en || c.id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className={FIELD_LABEL}>{t('ownerFieldName')}</span>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className={FIELD_BASE}
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className={FIELD_LABEL}>{t('ownerFieldAbout')}</span>
                    <textarea
                      rows={3}
                      value={about}
                      onChange={(e) => setAbout(e.target.value)}
                      className="w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm leading-[1.55] text-ink placeholder:text-muted transition-colors duration-150 focus:border-sf-accent focus:outline-none focus:ring-2 focus:ring-sf-accent/20"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleCoverUpload(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50"
                    >
                      {uploading ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <ImagePlus className="h-4 w-4 text-sf-accent-ink" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{t('ownerUploadCover')}</span>
                    </button>
                    {coverImage && (
                      <button
                        type="button"
                        onClick={() => setCoverImage('')}
                        className="min-h-[42px] text-xs font-semibold text-danger hover:underline"
                      >
                        {t('ownerRemoveCover')}
                      </button>
                    )}
                  </div>
                </AccordionSection>

                {/* Section 2: Location & Contact */}
                <AccordionSection
                  id="location"
                  open={openSection === 'location'}
                  title={t('secLocationTitle')}
                  pillLabel={locationComplete ? t('pillComplete') : t('pillRequired')}
                  pillTone={locationComplete ? 'success' : 'accent'}
                  onToggle={toggleSection}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className={FIELD_LABEL}>{t('ownerFieldLandmark')}</span>
                      <input
                        type="text"
                        value={landmark}
                        onChange={(e) => setLandmark(e.target.value)}
                        className={FIELD_BASE}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={FIELD_LABEL}>{t('ownerFieldAddress')}</span>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className={FIELD_BASE}
                      />
                    </label>
                  </div>

                  {mapsPreviewHref && (
                    <a
                      href={mapsPreviewHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-sf-accent-ink underline decoration-sf-accent-border underline-offset-2"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t('previewOnMaps')}</span>
                    </a>
                  )}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block space-y-1">
                      <span className={FIELD_LABEL}>{t('ownerFieldPhone')}</span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        className={`${FIELD_BASE} tabular-nums`}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={FIELD_LABEL}>{t('ownerFieldWhatsapp')}</span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        className={`${FIELD_BASE} tabular-nums`}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={FIELD_LABEL}>{t('ownerFieldInstagram')}</span>
                      <input
                        type="text"
                        value={instagram}
                        onChange={(e) => setInstagram(e.target.value)}
                        placeholder="@yourgym"
                        className={FIELD_BASE}
                      />
                    </label>
                  </div>
                </AccordionSection>

                {/* Section 3: Payment & Facilities */}
                <AccordionSection
                  id="payment"
                  open={openSection === 'payment'}
                  title={t('secPaymentTitle')}
                  pillLabel={t('pillSelectedCount', { count: facilities.length })}
                  pillTone={facilities.length > 0 ? 'info' : 'neutral'}
                  onToggle={toggleSection}
                >
                  <label className="block max-w-sm space-y-1">
                    <span className="flex items-center gap-1.5 text-xs font-semibold leading-[1.4] text-ink-secondary">
                      <span>{t('ownerFieldUpi')}</span>
                      <FieldInfoTooltip
                        text={t('ownerFieldUpiTooltip')}
                        ariaLabel={t('ownerFieldUpi')}
                      />
                    </span>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="mygym@ybl"
                      className={FIELD_BASE}
                    />
                    {upiId.trim() && !isValidUpiId(upiId) && (
                      <span className="block text-xs font-medium text-danger">
                        {t('ownerFieldUpiInvalid')}
                      </span>
                    )}
                  </label>

                  <div className="space-y-2 pt-1">
                    <span className={FIELD_LABEL}>{t('facilitiesTitle')}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {FITNESS_FACILITY_OPTIONS.map((opt) => {
                        const active = facilities.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setFacilities((prev) =>
                                prev.includes(opt) ? prev.filter((f) => f !== opt) : [...prev, opt]
                              )
                            }
                            className={`min-h-[36px] rounded-full border px-3 text-xs font-medium transition-colors ${
                              active
                                ? 'border-sf-cta bg-sf-cta text-white'
                                : 'border-line bg-surface-subtle text-ink-secondary hover:text-ink'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </AccordionSection>

                {/* Section 4: Workout Batches */}
                <AccordionSection
                  id="batches"
                  open={openSection === 'batches'}
                  title={t('secBatchesTitle')}
                  pillLabel={
                    batches.length === 1
                      ? t('pillBatchCountOne')
                      : t('pillBatchCountMany', { count: batches.length })
                  }
                  pillTone={batches.length > 0 ? 'success' : 'accent'}
                  onToggle={toggleSection}
                >
                  <div className="space-y-2">
                    {batches.map((b, idx) => (
                      <div key={idx} className={`${SUBCARD} space-y-2`}>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={b.label}
                            onChange={(e) =>
                              setBatches((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row))
                              )
                            }
                            placeholder="Batch label"
                            className={FIELD_COMPACT}
                          />
                          {batches.length > 1 && (
                            <button
                              type="button"
                              aria-label="Remove batch"
                              onClick={() => setBatches((prev) => prev.filter((_, i) => i !== idx))}
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-danger hover:bg-danger-surface"
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="time"
                            value={b.startTime}
                            onChange={(e) =>
                              setBatches((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, startTime: e.target.value } : row))
                              )
                            }
                            className={`${FIELD_COMPACT} px-2 tabular-nums`}
                          />
                          <input
                            type="time"
                            value={b.endTime}
                            onChange={(e) =>
                              setBatches((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, endTime: e.target.value } : row))
                              )
                            }
                            className={`${FIELD_COMPACT} px-2 tabular-nums`}
                          />
                          <select
                            value={b.gender}
                            onChange={(e) =>
                              setBatches((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, gender: e.target.value as GymBatchGender } : row
                                )
                              )
                            }
                            className={`${FIELD_COMPACT} px-2`}
                          >
                            <option value="unisex">{t('genderUnisex')}</option>
                            <option value="ladies">{t('genderLadies')}</option>
                            <option value="men">{t('genderMen')}</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setBatches((prev) => [
                        ...prev,
                        { label: 'Evening Batch', labelKn: '', startTime: '16:30', endTime: '21:30', gender: 'unisex' },
                      ])
                    }
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sf-accent-border bg-sf-accent-soft/60 px-3 text-xs font-semibold text-sf-accent-ink hover:bg-sf-accent-soft"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>{t('ownerAddBatch')}</span>
                  </button>
                </AccordionSection>

                {/* Section 5: Membership Plans & Fees (360px overflow fixed!) */}
                <AccordionSection
                  id="plans"
                  open={openSection === 'plans'}
                  title={t('secPlansTitle')}
                  pillLabel={
                    plans.length === 1
                      ? t('pillPlanCountOne')
                      : t('pillPlanCountMany', { count: plans.length })
                  }
                  pillTone={plans.length > 0 ? 'success' : 'accent'}
                  onToggle={toggleSection}
                >
                  <div className="space-y-2">
                    {plans.map((p, idx) => (
                      <div
                        key={idx}
                        className={`${SUBCARD} grid items-center gap-2 ${
                          plans.length > 1
                            ? 'grid-cols-[minmax(0,1fr)_6.5rem_2.25rem]'
                            : 'grid-cols-[minmax(0,1fr)_6.5rem]'
                        }`}
                      >
                        <input
                          type="text"
                          value={p.durationLabel}
                          onChange={(e) =>
                            setPlans((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, durationLabel: e.target.value } : row))
                            )
                          }
                          placeholder={t('planLabelPlaceholder')}
                          className={FIELD_COMPACT}
                        />
                        <div className="relative min-w-0">
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-semibold text-muted"
                          >
                            ₹
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={100}
                            value={p.priceInr}
                            onChange={(e) =>
                              setPlans((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, priceInr: Number(e.target.value) } : row
                                )
                              )
                            }
                            placeholder={t('planFeePlaceholder')}
                            className={`${FIELD_COMPACT} pl-6 pr-2 tabular-nums`}
                          />
                        </div>
                        {plans.length > 1 && (
                          <button
                            type="button"
                            aria-label="Remove plan"
                            onClick={() => setPlans((prev) => prev.filter((_, i) => i !== idx))}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-danger hover:bg-danger-surface"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPlans((prev) => [...prev, { durationLabel: '6 Months', priceInr: 4999, months: 6 }])
                    }
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sf-accent-border bg-sf-accent-soft/60 px-3 text-xs font-semibold text-sf-accent-ink hover:bg-sf-accent-soft"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>{t('ownerAddPlan')}</span>
                  </button>

                  <label className="block max-w-xs space-y-1 pt-1">
                    <span className={FIELD_LABEL}>{t('ownerFieldAdmission')}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={admissionFeeInr}
                      onChange={(e) => setAdmissionFeeInr(e.target.value)}
                      placeholder="0"
                      className={`${FIELD_BASE} tabular-nums`}
                    />
                  </label>
                </AccordionSection>

                {/* Section 6: Trainers (Optional) */}
                <AccordionSection
                  id="trainers"
                  open={openSection === 'trainers'}
                  title={t('secTrainersTitle')}
                  pillLabel={
                    validCoachCount > 0
                      ? t('pillTrainerCount', { count: validCoachCount })
                      : t('pillOptional')
                  }
                  pillTone={validCoachCount > 0 ? 'info' : 'neutral'}
                  onToggle={toggleSection}
                >
                  <div className="space-y-2">
                    {coaches.map((c, idx) => (
                      <div key={idx} className={`${SUBCARD} grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-center gap-2`}>
                        <input
                          type="text"
                          value={c.name}
                          onChange={(e) =>
                            setCoaches((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                            )
                          }
                          placeholder="Trainer name"
                          className={FIELD_COMPACT}
                        />
                        <input
                          type="text"
                          value={c.specialty}
                          onChange={(e) =>
                            setCoaches((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, specialty: e.target.value } : row))
                            )
                          }
                          placeholder="Specialty"
                          className={FIELD_COMPACT}
                        />
                        <button
                          type="button"
                          aria-label="Remove trainer"
                          onClick={() => setCoaches((prev) => prev.filter((_, i) => i !== idx))}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-danger hover:bg-danger-surface"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCoaches((prev) => [...prev, { name: '', specialty: '' }])}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface-subtle px-3 text-xs font-semibold text-ink-secondary hover:text-ink"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>{t('ownerAddCoach')}</span>
                  </button>
                </AccordionSection>
              </form>
            ) : tab === 'members' && existing ? (
              <GymMembersTrackerPanel
                gym={existing}
                locale={locale}
                onFeedback={(kind, text) => setFeedback({ kind, text })}
              />
            ) : (
              <div className="space-y-3">
                {leadsLoading ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-6 w-6 animate-spin text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                  </div>
                ) : leads.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title={t('ownerLeadsEmpty')}
                    description={t('ownerLeadsEmptyDesc')}
                  />
                ) : (
                  leads.map((lead) => (
                    <div
                      key={lead.id}
                      className="space-y-2.5 rounded-2xl border border-line bg-surface p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink">{lead.userName}</p>
                          <p className="text-xs text-ink-secondary tabular-nums">
                            {lead.userPhone} · {lead.preferredSlot}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg border border-sf-accent-border bg-sf-accent-soft px-2.5 py-1 text-xs font-bold text-sf-accent-ink tabular-nums">
                            #{lead.passCode}
                          </span>
                          <StatusPill
                            tone={
                              lead.status === 'converted'
                                ? 'success'
                                : lead.status === 'visited'
                                  ? 'info'
                                  : lead.status === 'no_show'
                                    ? 'danger'
                                    : 'accent'
                            }
                          >
                            {lead.status === 'converted'
                              ? t('leadStatusConverted')
                              : lead.status === 'visited'
                                ? t('leadStatusVisited')
                                : lead.status === 'no_show'
                                  ? t('leadStatusNoShow')
                                  : t('leadStatusBooked')}
                          </StatusPill>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 border-t border-line pt-2.5">
                        {(['visited', 'converted', 'no_show'] as const).map((nextStatus) => (
                          <button
                            key={nextStatus}
                            type="button"
                            disabled={leadBusyId === lead.id || lead.status === nextStatus}
                            onClick={() => void handleLeadStatus(lead.id, nextStatus)}
                            className={`min-h-[38px] flex-1 rounded-xl border px-3 text-xs font-semibold disabled:opacity-50 ${
                              lead.status === nextStatus
                                ? 'border-sf-cta bg-sf-cta text-white'
                                : 'border-line-strong bg-surface text-ink hover:bg-surface-subtle'
                            }`}
                          >
                            {nextStatus === 'visited'
                              ? t('leadMarkVisited')
                              : nextStatus === 'converted'
                                ? t('leadMarkConverted')
                                : t('leadMarkNoShow')}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}

                {existing && existing.plans[0] && (
                  <p className="text-center text-xs text-muted tabular-nums">
                    {formatInrAmount(existing.plans[0].priceInr)} · {existing.plans[0].durationLabel}
                  </p>
                )}
              </div>
            )}

            {/* 1-Tap Lead -> Member Conversion Sheet */}
            {existing && (
              <>
                <ActionBottomSheet
                  open={Boolean(convertLead)}
                  onClose={() => {
                    if (!convertBusy) setConvertLead(null);
                  }}
                  busy={convertBusy}
                  title={t('membersConvertTitle')}
                  subtitle={convertLead ? `${convertLead.userName} · ${convertLead.userPhone}` : undefined}
                  footer={
                    <button
                      type="submit"
                      form="convert-lead-member-form"
                      disabled={convertBusy}
                      data-surface="fitness"
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sf-cta px-4 text-sm font-semibold text-white hover:bg-sf-cta-hover disabled:opacity-50"
                    >
                      {convertBusy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />}
                      <span>{t('membersConvertSubmit')}</span>
                    </button>
                  }
                >
                  {convertLead && (
                    <form id="convert-lead-member-form" onSubmit={(e) => void handleConvertSubmit(e)} className="space-y-3">
                      <label className="block space-y-1">
                        <span className={FIELD_LABEL}>{t('membersFieldPlan')}</span>
                        <select
                          value={convertPlan}
                          onChange={(e) => {
                            const val = e.target.value;
                            setConvertPlan(val);
                            const found = existing.plans.find((p) => p.durationLabel === val);
                            if (found) setConvertAmount(String(found.priceInr));
                          }}
                          className={FIELD_BASE}
                        >
                          {existing.plans.map((p) => (
                            <option key={p.durationLabel} value={p.durationLabel}>
                              {p.durationLabel}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className={FIELD_LABEL}>{t('membersFieldAmount')}</span>
                        <input
                          type="number"
                          required
                          min={0}
                          value={convertAmount}
                          onChange={(e) => setConvertAmount(e.target.value)}
                          className={`${FIELD_BASE} tabular-nums`}
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block space-y-1">
                          <span className={FIELD_LABEL}>{t('membersFieldStart')}</span>
                          <input
                            type="date"
                            required
                            value={convertStart}
                            onChange={(e) => setConvertStart(e.target.value)}
                            className={`${FIELD_BASE} px-2.5 tabular-nums`}
                          />
                        </label>
                        <div className="space-y-1">
                          <span className={FIELD_LABEL}>{t('membersFieldExpiry')}</span>
                          <p className="flex min-h-[44px] items-center rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3 text-sm font-bold text-sf-accent-ink tabular-nums">
                            {formatYmdDisplay(
                              addMonthsToYmd(convertStart, inferMonthsFromPlanLabel(convertPlan)),
                              locale
                            )}
                          </p>
                        </div>
                      </div>
                    </form>
                  )}
                </ActionBottomSheet>

                <GymAnnouncementSheet
                  open={announcementOpen}
                  gym={existing}
                  onClose={() => setAnnouncementOpen(false)}
                  onSaved={(updated) => {
                    hydrateFromGym(updated);
                    setFeedback({ kind: 'ok', text: t('announcementSavedMsg') });
                  }}
                />
              </>
            )}
          </>
        )}
      </main>

      {/* Sticky Bottom Save Footer (Profile Tab only, safe-area padded) */}
      {authReady && user && tab === 'profile' && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
          <div className="mx-auto max-w-3xl">
            <button
              type="submit"
              form="gym-profile-form"
              disabled={saving || uploading}
              className="hd-press-surface flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sf-cta px-4 text-sm font-semibold text-white hover:bg-sf-cta-hover disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{saving ? t('ownerSaving') : t('ownerSaveBtn')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

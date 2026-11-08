// Company profile — 🛡️ Company admin (/admin/company).
//
// The admin owns the company profile (their version wins over anything a
// recruiter typed at signup):
//   • logo, industry, size, city, founded year, about → "Save profile";
//   • name, website, LinkedIn — what HireLens matches recruiters and trust
//     on — only through "Request a change", which a HireLens super-admin
//     approves. The old values stay live until then.

import { useState } from "react";
import {
  Badge,
  Banner,
  Button,
  Card,
  Modal,
  PageHeader,
  SelectField,
  Skeleton,
  StateWrapper,
  TextAreaField,
  TextField,
  humanizeError,
} from "../../components/ui";
import { BuildingIcon, GlobeIcon, HourglassIcon, LinkIcon, PencilIcon } from "../../components/ui/icons";
import { useMyCompany, useRequestCompanyChange, useSignupOptions, useUpdateCompanyProfile } from "../../hooks/usePlatform";
import { ABOUT_MAX, ABOUT_MIN, LOGO_ACCEPT, validateLogo } from "../../lib/api";
import { toast } from "../../stores/uiStore";
import { useImageUpload } from "../../features/upload/useImageUpload";
import { UploadProgress } from "../../features/upload/UploadProgress";
import {
  COMPANY_SIZES,
  COMPANY_SIZE_LABEL,
  COMPANY_STATUS_COLOR,
  COMPANY_STATUS_LABEL,
  OTHER_INDUSTRY_ID,
  type CompanyProfileInput,
  type CompanyView,
} from "@shared/types";
import { EmailUpdatesSwitch } from "../../components/shared/EmailUpdatesSwitch";

export default function CompanyProfile() {
  const company = useMyCompany();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Company profile" description="What candidates see about your company, and the details HireLens verified." />
      <StateWrapper
        isLoading={company.isLoading}
        isError={company.isError}
        error={company.error}
        data={company.data}
        isEmpty={() => false}
        onRetry={() => company.refetch()}
        loading={
          <Card className="flex flex-col gap-4">
            <Skeleton className="h-16 w-64" />
            <Skeleton className="h-40 w-full" />
          </Card>
        }
        empty={null}
      >
        {(c) => <CompanyBody key={c.updatedAt} company={c} />}
      </StateWrapper>

      <EmailUpdatesSwitch />
    </div>
  );
}

function CompanyBody({ company: c }: { company: CompanyView }) {
  const options = useSignupOptions();
  const update = useUpdateCompanyProfile();
  const [changing, setChanging] = useState(false);

  const initial: CompanyProfileInput = {
    size: c.size,
    industryId: c.industryId,
    industryOther: c.industryOther,
    hqCity: c.hqCity,
    foundedYear: c.foundedYear,
    about: c.about,
  };
  const [form, setForm] = useState(initial);
  const [founded, setFounded] = useState(c.foundedYear ? String(c.foundedYear) : "");
  const [foundedTouched, setFoundedTouched] = useState(false);
  // What saving does with the logo: `key` left out = keep the stored one, a
  // key = the file just uploaded, null = remove it. `removed` overrides a
  // freshly uploaded result when "Remove logo" was clicked afterwards.
  const [removed, setRemoved] = useState(false);
  const [logoPickError, setLogoPickError] = useState<string | null>(null);
  const logoUpload = useImageUpload("logo");
  const logoError = logoPickError ?? logoUpload.error;
  const logo: { url: string | null; key?: string | null } = removed
    ? { url: null, key: null }
    : logoUpload.result
      ? { url: logoUpload.result.thumbnailUrl, key: logoUpload.result.uploaded.key }
      : { url: c.logoUrl };

  const foundedOk = founded === "" || (/^\d{4}$/.test(founded) && +founded >= 1800 && +founded <= new Date().getFullYear());
  const aboutLen = form.about.trim().length;
  const valid =
    foundedOk &&
    form.hqCity.trim() !== "" &&
    aboutLen >= ABOUT_MIN &&
    aboutLen <= ABOUT_MAX &&
    (form.industryId !== OTHER_INDUSTRY_ID || Boolean(form.industryOther?.trim()));
  const dirty =
    logo.key !== undefined || JSON.stringify({ ...form, foundedYear: founded ? +founded : null }) !== JSON.stringify(initial);

  const industries = [
    ...(options.data?.industries ?? []).map((i) => ({ value: i.id, label: i.name })),
    ...(options.data && !options.data.industries.some((i) => i.id === c.industryId) && c.industryId !== OTHER_INDUSTRY_ID
      ? [{ value: c.industryId, label: c.industryName }]
      : []),
    { value: OTHER_INDUSTRY_ID, label: "Other (type it)" },
  ];

  // The logo goes through the shared crop + compress + upload flow (BUG-002)
  // as soon as it is picked (B6); "Save profile" then attaches that upload
  // to the company (B8).
  const onLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const check = validateLogo(file);
    if (!check.ok) return setLogoPickError(check.error ?? "Use a PNG, JPG or WebP image.");
    setLogoPickError(null);
    setRemoved(false);
    logoUpload.pick(file);
  };

  const save = async () => {
    try {
      await update.mutateAsync({
        ...form,
        foundedYear: founded ? Number(founded) : null,
        ...(logo.key !== undefined ? { logoKey: logo.key } : {}),
      });
      toast.success("Profile saved", "Candidates see the new details on your jobs.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <>
      <Card className="flex flex-wrap items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[var(--glass-border-soft)] bg-white/60">
          {logo.url ? <img src={logo.url} alt={`${c.name} logo`} className="h-full w-full object-cover" /> : <BuildingIcon size={26} />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xl font-bold text-[var(--ink)]">{c.name}</p>
          <p className="text-sm text-[var(--ink-muted)]">
            {c.industryName} · {COMPANY_SIZE_LABEL[c.size]} · {c.hqCity}
          </p>
        </div>
        <Badge color={COMPANY_STATUS_COLOR[c.status]}>{COMPANY_STATUS_LABEL[c.status]}</Badge>
      </Card>

      {c.pendingChange && (
        <Banner tone="info">
          <span className="inline-flex items-center gap-1.5">
            <HourglassIcon size={15} />
            Waiting for HireLens to approve your change:{" "}
            {Object.entries(c.pendingChange)
              .map(([k, v]) => `${k === "linkedInUrl" ? "LinkedIn" : k} → ${v.to}`)
              .join(", ")}
            . Your current details stay live until then.
          </span>
        </Banner>
      )}

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink)]">Verified details</h2>
            <p className="text-sm text-[var(--ink-muted)]">HireLens matches recruiters to your company by these. Changing them needs HireLens approval.</p>
          </div>
          <Button variant="secondary" size="sm" leftIcon={<PencilIcon size={14} />} disabled={Boolean(c.pendingChange)} onClick={() => setChanging(true)}>
            Request a change
          </Button>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Company name</dt>
            <dd className="font-medium text-[var(--ink)]">{c.name}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
              <GlobeIcon size={13} /> Website
            </dt>
            <dd className="truncate">
              <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-[var(--role)] hover:underline">
                {c.website.replace(/^https?:\/\//, "")}
              </a>
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
              <LinkIcon size={13} /> LinkedIn
            </dt>
            <dd className="truncate">
              <a href={c.linkedInUrl} target="_blank" rel="noopener noreferrer" className="text-[var(--role)] hover:underline">
                {c.linkedInUrl.replace(/^https?:\/\/(www\.)?/, "")}
              </a>
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--ink)]">Profile</h2>
          <p className="text-sm text-[var(--ink-muted)]">Saved straight away.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input id="company-logo" type="file" accept={LOGO_ACCEPT} className="hidden" onChange={onLogo} />
          <Button variant="secondary" size="sm" onClick={() => document.getElementById("company-logo")?.click()}>
            {logo.url ? "Replace logo" : "Upload logo"}
          </Button>
          {logo.url && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRemoved(true);
                logoUpload.reset();
              }}
            >
              Remove logo
            </Button>
          )}
          <span className="text-xs text-[var(--ink-muted)]">PNG, JPG or WebP, up to 1 MB</span>
          {logoError && <span className="text-xs text-[var(--danger)]">{logoError}</span>}
        </div>
        {logoUpload.phase && (
          <UploadProgress
            phase={logoUpload.phase}
            percent={logoUpload.percent}
            fileName={logoUpload.result?.uploaded.fileName ?? "logo"}
            thumbnailUrl={logoUpload.result?.thumbnailUrl}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Industry"
            value={form.industryId}
            options={industries}
            onChange={(e) => setForm((f) => ({ ...f, industryId: e.target.value }))}
          />
          {form.industryId === OTHER_INDUSTRY_ID && (
            <TextField
              label="Other industry"
              required
              value={form.industryOther ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, industryOther: e.target.value }))}
            />
          )}
          <SelectField
            label="Company size"
            value={form.size}
            options={COMPANY_SIZES.map((s) => ({ value: s, label: COMPANY_SIZE_LABEL[s] }))}
            onChange={(e) => setForm((f) => ({ ...f, size: e.target.value as CompanyProfileInput["size"] }))}
          />
          <TextField label="Head-office city" required value={form.hqCity} onChange={(e) => setForm((f) => ({ ...f, hqCity: e.target.value }))} />
          <TextField
            label="Founded"
            numeric="int"
            maxLength={4}
            placeholder={`e.g. ${new Date().getFullYear() - 5}`}
            value={founded}
            error={foundedTouched && !foundedOk ? `Enter a year like ${new Date().getFullYear() - 5}, or leave it empty.` : undefined}
            onChange={(e) => setFounded(e.target.value.replace(/\D/g, "").slice(0, 4))}
            onBlur={() => setFoundedTouched(true)}
          />
        </div>
        <TextAreaField
          label="About the company"
          required
          rows={4}
          spellCheck
          value={form.about}
          count={{ value: aboutLen, max: ABOUT_MAX }}
          error={aboutLen < ABOUT_MIN ? `At least ${ABOUT_MIN} characters.` : undefined}
          onChange={(e) => setForm((f) => ({ ...f, about: e.target.value }))}
        />
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            disabled={!dirty}
            onClick={() => {
              setForm(initial);
              setRemoved(false);
              logoUpload.reset();
              setFounded(c.foundedYear ? String(c.foundedYear) : "");
              setFoundedTouched(false);
            }}
          >
            Reset
          </Button>
          <Button onClick={save} disabled={!dirty || !valid} loading={update.isPending}>
            Save profile
          </Button>
        </div>
      </Card>

      {logoUpload.cropModal}
      {logoUpload.warningModal}
      {changing && <ChangeRequestModal company={c} onClose={() => setChanging(false)} />}
    </>
  );
}

function ChangeRequestModal({ company: c, onClose }: { company: CompanyView; onClose: () => void }) {
  const request = useRequestCompanyChange();
  const [name, setName] = useState(c.name);
  const [website, setWebsite] = useState(c.website);
  const [linkedIn, setLinkedIn] = useState(c.linkedInUrl);
  const [error, setError] = useState<string | null>(null);
  const changed = name.trim() !== c.name || website.trim() !== c.website || linkedIn.trim() !== c.linkedInUrl;

  const submit = async () => {
    setError(null);
    try {
      await request.mutateAsync({ name, website, linkedInUrl: linkedIn });
      toast.success("Change requested", "HireLens will review it. You'll get an email and a notification with the decision.");
      onClose();
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Request a change"
      description="HireLens checks name, website and LinkedIn changes before they go live, so nobody can take over another company's identity."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!changed} loading={request.isPending}>
            Send for review
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField label="Company name" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Website" value={website} onChange={(e) => setWebsite(e.target.value)} />
        <TextField label="LinkedIn" value={linkedIn} onChange={(e) => setLinkedIn(e.target.value)} />
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

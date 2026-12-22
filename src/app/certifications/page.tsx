'use client';

import { useEffect, useState } from 'react';
import { loadData, saveData, deleteRow } from '@/lib/storage';
import { Certification, CertStatus, CertPayment, RenewalMethod, FeePeriod, PastReason, CpdEntry } from '@/lib/types';
import { seedCertifications, seedCpd } from '@/lib/seeds';
import { format, parseISO, addYears, addMonths, addDays, differenceInCalendarDays } from 'date-fns';

type Tab = 'active' | 'planned' | 'past';
type TextKey = 'name' | 'fullName' | 'issuer' | 'certNumber' | 'notes' | 'link';
type DateKey = 'targetExamDate' | 'earnedDate' | 'cycleStart' | 'cycleEnd' | 'nextFeeDue' | 'pastDate';
type NumKey = 'cpeRequired' | 'cpeMinPerYear' | 'feeCustomMonths';
type PayStatus = 'unpaid' | 'paid' | 'waiting' | 'ready' | 'submitted' | 'reimbursed';
type PayKind = 'membership' | 'exam';
type PayAction = { certId: string; kind: 'pay' | 'submit' | 'reimburse'; payId?: string };
type PayForm = {
  kind: PayKind;
  label: string;
  amount?: number;
  currency: string;
  paidDate: string;
  claimOpensOn: string;
  claimSubmittedDate: string;
  reimbursedDate: string;
};
type PayDateKey = 'paidDate' | 'claimOpensOn' | 'claimSubmittedDate' | 'reimbursedDate';

const inputCls = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200';
const smallInputCls = 'w-36 border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200';
const okCls = 'bg-green-100 text-green-800';
const warnCls = 'bg-amber-100 text-amber-800';
const dangerCls = 'bg-red-100 text-red-800';
const neutralCls = 'bg-gray-100 text-gray-600';
const accentCls = 'bg-blue-100 text-blue-800';
const miniBtnCls = 'text-xs border border-gray-200 text-gray-600 px-2.5 py-1 rounded-md hover:bg-gray-50 transition-colors';

const COMMON_CURRENCIES = ['HKD', 'USD', 'CNY', 'EUR', 'GBP', 'SGD', 'JPY', 'AUD', 'CAD'];

const planStatusLabels: Record<string, string> = {
  planned: 'Planned', studying: 'Studying', exam_booked: 'Exam booked',
};
const pastLabels: Record<PastReason, string> = {
  lapsed: 'Lapsed', expired: 'Expired', retired: 'No longer maintaining',
};

// ---------- small helpers ----------

function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function validDate(s?: string): boolean {
  if (!s || s.length !== 10) return false;
  const d = parseISO(s);
  return !isNaN(d.getTime());
}

function iso(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

function isoToday(): string {
  return iso(new Date());
}

function fmt(s?: string): string {
  return validDate(s) ? format(parseISO(s as string), 'd MMM yyyy') : '';
}

// Amounts always show with their currency code, e.g. "HKD 760" or "USD 450"
function money(n?: number, currency?: string): string {
  return `${currency || 'HKD'} ${(n || 0).toLocaleString('en-US')}`;
}

function periodText(c: Certification): string {
  switch (c.feePeriod) {
    case '2years': return 'every 2 years';
    case '3years': return 'every 3 years';
    case 'onetime': return 'one-time';
    case 'custom': return `every ${c.feeCustomMonths || '?'} months`;
    default: return 'yearly';
  }
}

function groupOf(status: CertStatus): Tab {
  if (status === 'active') return 'active';
  if (status === 'past') return 'past';
  return 'planned';
}

function autoCycleEnd(start: string, years?: number): string {
  if (!validDate(start) || !years || years <= 0) return '';
  return iso(addDays(addYears(parseISO(start), years), -1));
}

// The current "cycle year" (anniversary year counted from the cycle start)
function cycleYearRange(start: string, today: Date) {
  const s = parseISO(start);
  let n = 0;
  while (n < 50 && addYears(s, n + 1) <= today) n++;
  return {
    from: iso(addYears(s, n)),
    to: iso(addDays(addYears(s, n + 1), -1)),
    yearNo: n + 1,
  };
}

function dueBadge(dateStr?: string): { text: string; cls: string } | null {
  if (!validDate(dateStr)) return null;
  const days = differenceInCalendarDays(parseISO(dateStr as string), new Date());
  if (days < 0) return { text: 'Overdue', cls: dangerCls };
  if (days === 0) return { text: 'Due today', cls: warnCls };
  return { text: `Due in ${days} day${days !== 1 ? 's' : ''}`, cls: days <= 60 ? warnCls : neutralCls };
}

function numOrUndef(v: string): number | undefined {
  return v === '' ? undefined : Number(v);
}

// The next fee due date after a payment, based on how often the fee is paid
function advanceDue(c: Certification): string {
  if (!validDate(c.nextFeeDue)) return '';
  const d = parseISO(c.nextFeeDue as string);
  switch (c.feePeriod) {
    case '2years': return iso(addYears(d, 2));
    case '3years': return iso(addYears(d, 3));
    case 'onetime': return '';
    case 'custom': return iso(addMonths(d, c.feeCustomMonths || 12));
    default: return iso(addYears(d, 1));
  }
}

// ---------- claim helpers ----------

// The day a claim can be made: your own date if you set one, otherwise 1 year after paying
function claimOpens(p: CertPayment): string {
  if (validDate(p.claimOpensOn)) return p.claimOpensOn as string;
  return iso(addYears(parseISO(p.paidDate as string), 1));
}

// Exam fees and membership fees each have their own "claimable from company" setting
function isClaimable(c: Certification, p: CertPayment): boolean {
  return p.kind === 'exam' ? c.examFeeClaimable !== false : !!c.feeClaimable;
}

function payStatus(p: CertPayment, claimable: boolean): PayStatus {
  if (!validDate(p.paidDate)) return 'unpaid';
  if (!claimable) return 'paid';
  if (validDate(p.reimbursedDate)) return 'reimbursed';
  if (validDate(p.claimSubmittedDate)) return 'submitted';
  return isoToday() >= claimOpens(p) ? 'ready' : 'waiting';
}

function payBadge(p: CertPayment, st: PayStatus): { text: string; cls: string } {
  switch (st) {
    case 'unpaid': return { text: 'Unpaid', cls: dangerCls };
    case 'paid': return { text: 'Paid', cls: okCls };
    case 'waiting': {
      const d = differenceInCalendarDays(parseISO(claimOpens(p)), new Date());
      return { text: `Waiting · ${d} day${d !== 1 ? 's' : ''}`, cls: neutralCls };
    }
    case 'ready': return { text: 'Ready to claim', cls: warnCls };
    case 'submitted': return { text: 'Claim submitted', cls: accentCls };
    default: return { text: 'Reimbursed', cls: okCls };
  }
}

function payDetail(p: CertPayment, st: PayStatus): string {
  if (st === 'waiting' || st === 'ready') return `Claim opens ${fmt(claimOpens(p))}`;
  if (st === 'submitted') return `Claim submitted ${fmt(p.claimSubmittedDate)}`;
  if (st === 'reimbursed') {
    return validDate(p.claimSubmittedDate)
      ? `Claimed ${fmt(p.claimSubmittedDate)} · received ${fmt(p.reimbursedDate)}`
      : `Received ${fmt(p.reimbursedDate)}`;
  }
  return '';
}

// Amounts that can be claimed right now, kept separate for each currency
function readyTotals(c: Certification): Record<string, number> {
  const totals: Record<string, number> = {};
  (c.payments || []).forEach(p => {
    if (payStatus(p, isClaimable(c, p)) === 'ready') {
      const cur = p.currency || 'HKD';
      totals[cur] = (totals[cur] || 0) + p.amount;
    }
  });
  return totals;
}

// e.g. "HKD 1,050 + USD 200" (empty text when nothing is ready)
function readyText(c: Certification): string {
  return Object.entries(readyTotals(c))
    .map(([cur, amt]) => money(amt, cur))
    .join(' + ');
}

const emptyForm: Omit<Certification, 'id'> = {
  name: '', fullName: '', issuer: '', certNumber: '', status: 'planned',
  targetExamDate: '', examFee: undefined, examFeeCurrency: 'HKD', examFeeClaimable: true,
  earnedDate: '', renewalMethod: 'cpe', cycleYears: 3, cycleStart: '', cycleEnd: '',
  cpeRequired: undefined, cpeMinPerYear: undefined,
  feeAmount: undefined, feeCurrency: 'HKD', feePeriod: 'yearly', feeCustomMonths: undefined,
  feeClaimable: true, nextFeeDue: '',
  payments: [], pastReason: 'lapsed', pastDate: '', notes: '', link: '',
};

const emptyPayForm: PayForm = {
  kind: 'membership', label: '', amount: undefined, currency: 'HKD',
  paidDate: '', claimOpensOn: '', claimSubmittedDate: '', reimbursedDate: '',
};

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-gray-400 mb-0.5">{label}</div>
      <div className="text-sm text-gray-800">{children}</div>
    </div>
  );
}

// Currency dropdown: common currencies, or "Other…" to type any code
function CurrencyPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const common = COMMON_CURRENCIES.includes(value);
  return (
    <div className="flex gap-2 shrink-0">
      <select
        className="w-24 border border-gray-200 rounded-lg px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
        value={common ? value : 'OTHER'}
        onChange={e => onChange(e.target.value === 'OTHER' ? '' : e.target.value)}
      >
        {COMMON_CURRENCIES.map(cur => <option key={cur} value={cur}>{cur}</option>)}
        <option value="OTHER">Other…</option>
      </select>
      {!common && (
        <input
          className="w-20 border border-gray-200 rounded-lg px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
          placeholder="e.g. KRW"
          maxLength={5}
          value={value}
          onChange={e => onChange(e.target.value.toUpperCase())}
        />
      )}
    </div>
  );
}

export default function CertificationsPage() {
  const [certs, setCerts] = useState<Certification[]>([]);
  const [cpd, setCpd] = useState<CpdEntry[]>([]);
  const [tab, setTab] = useState<Tab>('active');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Certification | null>(null);
  const [form, setForm] = useState<Omit<Certification, 'id'>>(emptyForm);
  const [formError, setFormError] = useState('');

  // payments
  const [action, setAction] = useState<PayAction | null>(null);
  const [actionDate, setActionDate] = useState('');
  const [actionError, setActionError] = useState('');
  const [payModal, setPayModal] = useState<{ certId: string; payId?: string } | null>(null);
  const [payForm, setPayForm] = useState<PayForm>(emptyPayForm);
  const [payError, setPayError] = useState('');

  useEffect(() => {
    loadData('certifications', seedCertifications).then(setCerts);
    loadData('cpd', seedCpd).then(setCpd);
  }, []);

  // ---------- calculations ----------

  // CPE hours counted toward a certification between two dates (inclusive)
  function cpeInRange(certId: string, from: string, to: string): number {
    return cpd
      .filter(e => e.certIds?.includes(certId) && e.date >= from && e.date <= to)
      .reduce((s, e) => s + e.hours, 0);
  }

  const selected = certs.find(c => c.id === selectedId) || null;

  const activeList = certs
    .filter(c => c.status === 'active')
    .sort((a, b) => (a.cycleEnd || '9999').localeCompare(b.cycleEnd || '9999'));
  const plannedList = certs
    .filter(c => ['planned', 'studying', 'exam_booked'].includes(c.status))
    .sort((a, b) => (a.targetExamDate || '9999').localeCompare(b.targetExamDate || '9999'));
  const pastList = certs
    .filter(c => c.status === 'past')
    .sort((a, b) => (b.pastDate || '').localeCompare(a.pastDate || ''));

  // ---------- add / edit certification ----------

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setShowModal(true);
  }

  function openEdit(c: Certification) {
    setEditing(c);
    setForm({ ...emptyForm, ...c });
    setFormError('');
    setSelectedId(null);
    setShowModal(true);
  }

  async function save() {
    if (!form.name.trim() || !form.issuer.trim()) {
      setFormError('Name and issuer are required.');
      return;
    }

    const checks: [string, string | undefined][] = [];
    if (['planned', 'studying', 'exam_booked'].includes(form.status)) {
      checks.push(['target exam date', form.targetExamDate]);
    }
    if (form.status === 'active') {
      checks.push(['earned date', form.earnedDate], ['cycle start', form.cycleStart],
        ['cycle end', form.cycleEnd], ['next fee due date', form.nextFeeDue]);
    }
    if (form.status === 'past') {
      checks.push(['earned date', form.earnedDate], ['date it ended', form.pastDate]);
    }
    for (const [label, val] of checks) {
      if (val && !validDate(val)) {
        setFormError(`Please check the ${label} (use YYYY-MM-DD).`);
        return;
      }
    }

    const cleaned = {
      ...form,
      payments: form.payments || [],
      feeCurrency: (form.feeCurrency || '').trim().toUpperCase() || 'HKD',
      examFeeCurrency: (form.examFeeCurrency || '').trim().toUpperCase() || 'HKD',
    };
    let updated: Certification[];
    if (editing) {
      updated = certs.map(c => c.id === editing.id ? { ...c, ...cleaned } : c);
    } else {
      updated = [...certs, { ...cleaned, id: `cert-${Date.now()}` }];
    }
    setCerts(updated);
    await saveData('certifications', updated);
    setTab(groupOf(form.status));
    setShowModal(false);
    setEditing(null);
  }

  async function remove(id: string) {
    if (!confirm('Remove this certification?')) return;
    const updated = certs.filter(c => c.id !== id);
    setCerts(updated);
    deleteRow('certifications', id);
    setSelectedId(null);
  }

  // ---------- payments ----------

  async function updateCert(id: string, change: (c: Certification) => Certification) {
    const updated = certs.map(c => c.id === id ? change(c) : c);
    setCerts(updated);
    await saveData('certifications', updated);
  }

  function startAction(a: PayAction) {
    setAction(a);
    setActionDate(isoToday());
    setActionError('');
  }

  async function confirmAction() {
    if (!action) return;
    if (!validDate(actionDate)) {
      setActionError('Use YYYY-MM-DD');
      return;
    }
    const a = action;
    const date = actionDate;
    await updateCert(a.certId, c => {
      if (a.kind === 'pay') {
        const due = c.nextFeeDue || date;
        const newPay: CertPayment = {
          id: `pay-${Date.now()}`,
          kind: 'membership',
          label: String(parseISO(due).getFullYear()),
          amount: c.feeAmount || 0,
          currency: c.feeCurrency || 'HKD',
          dueDate: c.nextFeeDue || undefined,
          paidDate: date,
        };
        return { ...c, payments: [...(c.payments || []), newPay], nextFeeDue: advanceDue(c) };
      }
      return {
        ...c,
        payments: (c.payments || []).map(p => {
          if (p.id !== a.payId) return p;
          return a.kind === 'submit'
            ? { ...p, claimSubmittedDate: date }
            : { ...p, reimbursedDate: date };
        }),
      };
    });
    setAction(null);
    setActionDate('');
  }

  // Step a payment back by one stage (reimbursed -> submitted -> ready)
  async function undoStep(certId: string, payId: string) {
    await updateCert(certId, c => ({
      ...c,
      payments: (c.payments || []).map(p => {
        if (p.id !== payId) return p;
        if (p.reimbursedDate) return { ...p, reimbursedDate: undefined };
        if (p.claimSubmittedDate) return { ...p, claimSubmittedDate: undefined };
        return p;
      }),
    }));
  }

  async function deletePayment(certId: string, payId: string) {
    if (!confirm('Remove this payment record?')) return;
    await updateCert(certId, c => ({
      ...c,
      payments: (c.payments || []).filter(p => p.id !== payId),
    }));
  }

  function openPayModal(certId: string, p?: CertPayment, kind: PayKind = 'membership') {
    const c = certs.find(x => x.id === certId);
    setPayModal({ certId, payId: p?.id });
    if (p) {
      setPayForm({
        kind: p.kind || 'membership',
        label: p.label,
        amount: p.amount,
        currency: p.currency || 'HKD',
        paidDate: p.paidDate || '',
        claimOpensOn: p.claimOpensOn || '',
        claimSubmittedDate: p.claimSubmittedDate || '',
        reimbursedDate: p.reimbursedDate || '',
      });
    } else {
      setPayForm({
        ...emptyPayForm,
        kind,
        label: kind === 'exam' ? 'Exam' : String(new Date().getFullYear()),
        amount: kind === 'exam' ? c?.examFee : c?.feeAmount,
        currency: (kind === 'exam' ? c?.examFeeCurrency : c?.feeCurrency) || 'HKD',
        paidDate: kind === 'exam' && validDate(c?.earnedDate) ? (c?.earnedDate as string) : '',
      });
    }
    setPayError('');
  }

  async function savePayment() {
    if (!payModal) return;
    const pm = payModal;
    if (!payForm.label.trim() || !payForm.amount || payForm.amount <= 0) {
      setPayError('Label and amount are required.');
      return;
    }
    if (!validDate(payForm.paidDate)) {
      setPayError('Please enter the date (YYYY-MM-DD).');
      return;
    }
    if (payForm.claimOpensOn && !validDate(payForm.claimOpensOn)) {
      setPayError('Please check the "claim opens on" date.');
      return;
    }
    if (payForm.claimSubmittedDate && !validDate(payForm.claimSubmittedDate)) {
      setPayError('Please check the claim submitted date.');
      return;
    }
    if (payForm.reimbursedDate && !validDate(payForm.reimbursedDate)) {
      setPayError('Please check the reimbursed date.');
      return;
    }
    const amount = payForm.amount;
    const currency = payForm.currency.trim().toUpperCase() || 'HKD';
    await updateCert(pm.certId, c => {
      const rec: CertPayment = {
        id: pm.payId || `pay-${Date.now()}`,
        kind: payForm.kind,
        label: payForm.label.trim(),
        amount,
        currency,
        paidDate: payForm.paidDate,
        claimOpensOn: payForm.claimOpensOn || undefined,
        claimSubmittedDate: payForm.claimSubmittedDate || undefined,
        reimbursedDate: payForm.reimbursedDate || undefined,
      };
      const list = c.payments || [];
      return {
        ...c,
        payments: pm.payId
          ? list.map(p => p.id === pm.payId ? { ...p, ...rec } : p)
          : [...list, rec],
      };
    });
    setPayModal(null);
  }

  // ---------- form field helpers ----------

  function renderText(label: string, key: TextKey, placeholder: string, required = false) {
    return (
      <div key={key}>
        <label className="block text-xs text-gray-500 mb-1">
          {label}{!required && <span className="text-gray-300"> (optional)</span>}
        </label>
        <input
          className={inputCls}
          value={form[key] || ''}
          onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
          placeholder={placeholder}
        />
      </div>
    );
  }

  function renderDate(label: string, key: DateKey, optional = true) {
    return (
      <div key={key}>
        <label className="block text-xs text-gray-500 mb-1">
          {label}{optional && <span className="text-gray-300"> (optional)</span>}
        </label>
        <input
          type="text"
          placeholder="YYYY-MM-DD"
          maxLength={10}
          className={inputCls}
          value={form[key] || ''}
          onChange={e => setForm(f => ({ ...f, [key]: formatDateInput(e.target.value) }))}
        />
      </div>
    );
  }

  function renderNum(label: string, key: NumKey, placeholder: string, optional = true, step = 1) {
    return (
      <div key={key}>
        <label className="block text-xs text-gray-500 mb-1">
          {label}{optional && <span className="text-gray-300"> (optional)</span>}
        </label>
        <input
          type="number"
          min={0}
          step={step}
          className={inputCls}
          placeholder={placeholder}
          value={form[key] ?? ''}
          onChange={e => setForm(f => ({ ...f, [key]: numOrUndef(e.target.value) }))}
        />
      </div>
    );
  }

  // Amount box with a currency dropdown beside it
  function renderAmount(
    label: string,
    amountKey: 'examFee' | 'feeAmount',
    currencyKey: 'examFeeCurrency' | 'feeCurrency',
    placeholder: string,
  ) {
    return (
      <div key={amountKey}>
        <label className="block text-xs text-gray-500 mb-1">{label}<span className="text-gray-300"> (optional)</span></label>
        <div className="flex gap-2">
          <input
            type="number"
            min={0}
            step={1}
            className={`${inputCls} min-w-0 flex-1`}
            placeholder={placeholder}
            value={form[amountKey] ?? ''}
            onChange={e => setForm(f => ({ ...f, [amountKey]: numOrUndef(e.target.value) }))}
          />
          <CurrencyPicker
            value={form[currencyKey] ?? 'HKD'}
            onChange={v => setForm(f => ({ ...f, [currencyKey]: v }))}
          />
        </div>
      </div>
    );
  }

  function renderYesNo(label: string, key: 'examFeeClaimable' | 'feeClaimable') {
    return (
      <div key={key}>
        <label className="block text-xs text-gray-500 mb-2">{label}</label>
        <div className="flex gap-2">
          {[true, false].map(v => (
            <button key={String(v)} type="button"
              onClick={() => setForm(f => ({ ...f, [key]: v }))}
              className={`flex-1 text-sm py-2 rounded-lg border transition-colors ${!!form[key] === v ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
              {v ? 'Yes' : 'No'}
            </button>
          ))}
        </div>
      </div>
    );
  }

  function renderPayDate(label: string, key: PayDateKey, optional: boolean) {
    return (
      <div key={key}>
        <label className="block text-xs text-gray-500 mb-1">
          {label}{optional && <span className="text-gray-300"> (optional)</span>}
        </label>
        <input
          type="text"
          placeholder="YYYY-MM-DD"
          maxLength={10}
          className={inputCls}
          value={payForm[key]}
          onChange={e => setPayForm(f => ({ ...f, [key]: formatDateInput(e.target.value) }))}
        />
      </div>
    );
  }

  // Small inline "enter a date and confirm" row used by the payment buttons
  function renderActionForm(text: string) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-xs text-gray-500">{text}</span>
        <input
          type="text"
          placeholder="YYYY-MM-DD"
          maxLength={10}
          className={smallInputCls}
          value={actionDate}
          onChange={e => setActionDate(formatDateInput(e.target.value))}
        />
        <button onClick={confirmAction} className="text-xs bg-gray-900 text-white px-3 py-1.5 rounded-md hover:bg-gray-700 transition-colors">Confirm</button>
        <button onClick={() => setAction(null)} className="text-xs text-gray-500 px-2 py-1.5 rounded-md hover:bg-gray-50 transition-colors">Cancel</button>
        {actionError && <span className="text-xs text-red-500">{actionError}</span>}
      </div>
    );
  }

  // ---------- cards ----------

  function renderActiveCard(c: Certification) {
    const today = new Date();
    const hasCycle = validDate(c.cycleStart) && validDate(c.cycleEnd) &&
      parseISO(c.cycleEnd as string) > parseISO(c.cycleStart as string);

    let cyclePct = 0;
    let yearText = '';
    if (hasCycle) {
      const s = parseISO(c.cycleStart as string).getTime();
      const e = parseISO(c.cycleEnd as string).getTime();
      cyclePct = Math.max(0, Math.min(100, Math.round(((today.getTime() - s) / (e - s)) * 100)));
      const total = c.cycleYears || Math.max(1, Math.round((e - s) / (365.25 * 86400000)));
      const yr = Math.min(cycleYearRange(c.cycleStart as string, today).yearNo, total);
      yearText = `year ${yr} of ${total}`;
    }

    const cycleEnded = validDate(c.cycleEnd) && differenceInCalendarDays(parseISO(c.cycleEnd as string), today) < 0;

    const cpeDone = hasCycle ? cpeInRange(c.id, c.cycleStart as string, c.cycleEnd as string) : 0;
    const cpePct = c.cpeRequired ? Math.min(100, Math.round((cpeDone / c.cpeRequired) * 100)) : 0;

    let minDone = 0;
    if (c.cpeMinPerYear && validDate(c.cycleStart)) {
      const r = cycleYearRange(c.cycleStart as string, today);
      minDone = cpeInRange(c.id, r.from, r.to);
    }

    const fee = dueBadge(c.nextFeeDue);
    const ready = readyText(c);

    return (
      <button
        key={c.id}
        onClick={() => setSelectedId(c.id)}
        className="w-full text-left bg-white border border-gray-100 rounded-xl p-5 hover:border-gray-300 transition-colors"
      >
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <span className="text-base font-semibold text-gray-900">{c.name}</span>
          <span className="text-xs text-gray-400">{c.issuer}</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${cycleEnded ? dangerCls : okCls}`}>
            {cycleEnded ? 'Cycle ended' : 'Active'}
          </span>
          {validDate(c.cycleEnd) && (
            <span className="text-xs text-gray-400 ml-auto">Cycle ends {fmt(c.cycleEnd)}</span>
          )}
          <span className="text-gray-300 text-sm">›</span>
        </div>

        {c.renewalMethod === 'none' && (
          <div className="text-xs text-gray-400">Never expires · no renewal needed</div>
        )}

        {c.renewalMethod === 'exam' && (
          <>
            <div className="text-xs text-gray-400 mb-1">Renew by re-taking the exam</div>
            {hasCycle && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-gray-400">Cycle · {yearText}</span><span className="text-gray-700">{cyclePct}%</span>
                </div>
                <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-400 rounded-full" style={{ width: `${cyclePct}%` }} />
                </div>
              </div>
            )}
          </>
        )}

        {c.renewalMethod === 'cpe' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {hasCycle && (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-gray-400">Cycle · {yearText}</span><span className="text-gray-700">{cyclePct}%</span>
                  </div>
                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-400 rounded-full" style={{ width: `${cyclePct}%` }} />
                  </div>
                </div>
              )}
              {c.cpeRequired ? (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-gray-400">CPE this cycle</span><span className="text-gray-700">{cpeDone} / {c.cpeRequired} hrs</span>
                  </div>
                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-400 rounded-full" style={{ width: `${cpePct}%` }} />
                  </div>
                </div>
              ) : null}
            </div>
            {c.cpeMinPerYear && validDate(c.cycleStart) ? (
              <div className="flex justify-between items-center text-xs mt-3">
                <span className="text-gray-400">This year&apos;s minimum · {c.cpeMinPerYear} hrs</span>
                <span className="text-gray-700">
                  {minDone} hrs
                  <span className={`ml-2 px-2 py-0.5 rounded-md font-medium ${minDone >= c.cpeMinPerYear ? okCls : warnCls}`}>
                    {minDone >= c.cpeMinPerYear ? 'On track' : `${c.cpeMinPerYear - minDone} to go`}
                  </span>
                </span>
              </div>
            ) : null}
          </>
        )}

        {(c.feeAmount || ready) ? (
          <div className="flex items-center justify-between gap-2 border-t border-gray-100 mt-3 pt-3 text-xs">
            <span className="text-gray-400">
              {c.feeAmount
                ? `Membership fee · ${money(c.feeAmount, c.feeCurrency)} · ${periodText(c)}${validDate(c.nextFeeDue) ? ` · due ${fmt(c.nextFeeDue)}` : ''}`
                : 'Fees'}
            </span>
            <span className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              {ready ? (
                <span className={`px-2 py-0.5 rounded-md font-medium ${warnCls}`}>{ready} ready to claim</span>
              ) : null}
              {fee && c.feeAmount ? (
                <span className={`px-2 py-0.5 rounded-md font-medium ${fee.cls}`}>{fee.text}</span>
              ) : null}
            </span>
          </div>
        ) : null}
      </button>
    );
  }

  function renderPlannedCard(c: Certification) {
    return (
      <button
        key={c.id}
        onClick={() => setSelectedId(c.id)}
        className="w-full text-left bg-white border border-gray-100 rounded-xl p-5 hover:border-gray-300 transition-colors"
      >
        <div className="flex items-center gap-2 flex-wrap mb-2">
          <span className="text-base font-semibold text-gray-900">{c.name}</span>
          <span className="text-xs text-gray-400">{c.issuer}</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${c.status === 'planned' ? neutralCls : accentCls}`}>
            {planStatusLabels[c.status]}
          </span>
          <span className="text-gray-300 text-sm ml-auto">›</span>
        </div>
        <div className="flex justify-between text-xs mb-1">
          <span className="text-gray-400">Target exam</span>
          <span className="text-gray-700">{validDate(c.targetExamDate) ? fmt(c.targetExamDate) : <span className="text-gray-400">Not set</span>}</span>
        </div>
        {c.examFee ? (
          <div className="flex justify-between text-xs">
            <span className="text-gray-400">Exam fee{c.examFeeClaimable ? ' · claimable from company' : ''}</span>
            <span className="text-gray-700">{money(c.examFee, c.examFeeCurrency)}</span>
          </div>
        ) : null}
      </button>
    );
  }

  function renderPastCard(c: Certification) {
    const bits = [
      validDate(c.earnedDate) ? `Earned ${fmt(c.earnedDate)}` : '',
      validDate(c.pastDate) ? `${(pastLabels[c.pastReason || 'lapsed'] || '').toLowerCase()} ${fmt(c.pastDate)}` : '',
    ].filter(Boolean);
    const ready = readyText(c);
    return (
      <button
        key={c.id}
        onClick={() => setSelectedId(c.id)}
        className="w-full text-left bg-white border border-gray-100 rounded-xl p-5 hover:border-gray-300 transition-colors"
      >
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <span className="text-base font-semibold text-gray-900">{c.name}</span>
          <span className="text-xs text-gray-400">{c.issuer}</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${neutralCls}`}>{pastLabels[c.pastReason || 'lapsed']}</span>
          {ready ? (
            <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${warnCls}`}>{ready} ready to claim</span>
          ) : null}
          <span className="text-gray-300 text-sm ml-auto">›</span>
        </div>
        {bits.length > 0 && <div className="text-xs text-gray-400">{bits.join(' · ')}</div>}
      </button>
    );
  }

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'active', label: 'Active', count: activeList.length },
    { key: 'planned', label: 'Planned', count: plannedList.length },
    { key: 'past', label: 'Past', count: pastList.length },
  ];

  return (
    <div className="p-4 md:p-8 max-w-4xl pb-24">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Certifications</h1>
          <p className="text-sm text-gray-500 mt-0.5">{activeList.length} active · {plannedList.length} planned</p>
        </div>
        <button onClick={openNew} className="text-sm bg-gray-900 text-white px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors self-start sm:self-auto">
          + Add certification
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${tab === t.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
            {t.label} · {t.count}
          </button>
        ))}
      </div>

      {/* Lists */}
      <div className="space-y-3">
        {tab === 'active' && activeList.map(renderActiveCard)}
        {tab === 'planned' && plannedList.map(renderPlannedCard)}
        {tab === 'past' && pastList.map(renderPastCard)}

        {tab === 'active' && activeList.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-12">No active certifications yet.</p>
        )}
        {tab === 'planned' && plannedList.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-12">No planned certifications.</p>
        )}
        {tab === 'past' && pastList.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-12">Nothing here yet.</p>
        )}
      </div>

      {/* Detail popup */}
      {selected && (() => {
        const c = selected;
        const isPlanned = ['planned', 'studying', 'exam_booked'].includes(c.status);
        const payments = [...(c.payments || [])].sort((a, b) =>
          (b.paidDate || '').localeCompare(a.paidDate || '') || b.label.localeCompare(a.label));
        const examHint = c.status === 'active' && !!c.examFee && !payments.some(p => p.kind === 'exam');
        const showFee = (c.status === 'active' && !!c.feeAmount) || payments.length > 0 || examHint;
        const upcoming = c.status === 'active' && !!c.feeAmount && validDate(c.nextFeeDue);
        const upcomingBadge = dueBadge(c.nextFeeDue);
        const ready = readyText(c);

        return (
          <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50" onClick={() => setSelectedId(null)}>
            <div
              className="bg-white rounded-t-2xl sm:rounded-2xl p-5 w-full sm:max-w-lg shadow-xl max-h-[75vh] overflow-y-auto overflow-x-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-lg font-semibold text-gray-900">{c.name}</span>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${c.status === 'active' ? okCls : c.status === 'past' ? neutralCls : accentCls}`}>
                      {c.status === 'past' ? pastLabels[c.pastReason || 'lapsed'] : c.status === 'active' ? 'Active' : planStatusLabels[c.status]}
                    </span>
                  </div>
                  <div className="text-xs text-gray-400 mt-1">{c.fullName ? `${c.fullName} · ` : ''}{c.issuer}</div>
                </div>
                <button onClick={() => setSelectedId(null)} className="text-gray-400 hover:text-gray-600 shrink-0">✕</button>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                {c.certNumber && <DetailRow label="Certification number">{c.certNumber}</DetailRow>}
                {validDate(c.earnedDate) && <DetailRow label="Earned">{fmt(c.earnedDate)}</DetailRow>}

                {isPlanned && (
                  <>
                    <DetailRow label="Target exam">{validDate(c.targetExamDate) ? fmt(c.targetExamDate) : 'Not set'}</DetailRow>
                    {c.examFee ? <DetailRow label="Exam fee">{money(c.examFee, c.examFeeCurrency)}{c.examFeeClaimable ? ' · claimable' : ''}</DetailRow> : null}
                  </>
                )}

                {c.status === 'active' && (
                  <>
                    <DetailRow label="Renewal method">
                      {c.renewalMethod === 'cpe' ? 'CPE credits' : c.renewalMethod === 'exam' ? 'Re-take the exam' : 'Never expires'}
                    </DetailRow>
                    {c.renewalMethod !== 'none' && validDate(c.cycleStart) && (
                      <DetailRow label="Current cycle">{fmt(c.cycleStart)} – {fmt(c.cycleEnd)}</DetailRow>
                    )}
                    {c.renewalMethod !== 'none' && c.cycleYears ? <DetailRow label="Cycle length">{c.cycleYears} years</DetailRow> : null}
                    {c.renewalMethod === 'cpe' && c.cpeRequired ? <DetailRow label="CPE per cycle">{c.cpeRequired} hrs</DetailRow> : null}
                    {c.renewalMethod === 'cpe' && c.cpeMinPerYear ? <DetailRow label="Minimum per year">{c.cpeMinPerYear} hrs</DetailRow> : null}
                  </>
                )}

                {c.status === 'past' && validDate(c.pastDate) && (
                  <DetailRow label={pastLabels[c.pastReason || 'lapsed']}>{fmt(c.pastDate)}</DetailRow>
                )}
              </div>

              {/* Fees + payments (membership and exam) */}
              {showFee && (
                <div className="mt-5 pt-4 border-t border-gray-100">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="text-xs font-medium text-gray-500">Fees and claims</div>
                    <button onClick={() => openPayModal(c.id)} className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded hover:bg-gray-50 transition-colors">
                      + Add payment record
                    </button>
                  </div>
                  {c.feeAmount ? (
                    <div className="text-xs text-gray-400 mb-1">
                      Membership fee {money(c.feeAmount, c.feeCurrency)} · {periodText(c)}{c.feeClaimable ? ' · claimable from company' : ' · not claimable'}
                    </div>
                  ) : null}
                  {ready ? (
                    <div className="mb-1">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${warnCls}`}>{ready} ready to claim</span>
                    </div>
                  ) : null}

                  {/* Exam fee not recorded yet */}
                  {examHint && (
                    <div className="py-2.5 mt-2 border-t border-gray-100 flex items-center gap-3">
                      <span className="flex-1 text-sm text-gray-600">Exam fee {money(c.examFee, c.examFeeCurrency)} not recorded yet</span>
                      <button onClick={() => openPayModal(c.id, undefined, 'exam')} className={miniBtnCls}>Record exam fee</button>
                    </div>
                  )}

                  {/* Upcoming membership fee */}
                  {upcoming && (
                    <div className="py-2.5 mt-2 border-t border-gray-100">
                      <div className="flex items-center gap-3">
                        <span className="w-12 text-sm font-medium text-gray-800 shrink-0">{parseISO(c.nextFeeDue as string).getFullYear()}</span>
                        <span className="flex-1 text-sm text-gray-700">Membership fee due {fmt(c.nextFeeDue)}</span>
                        {upcomingBadge && (
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${upcomingBadge.cls}`}>{upcomingBadge.text}</span>
                        )}
                      </div>
                      {action && action.certId === c.id && action.kind === 'pay' ? (
                        <div className="pl-[3.75rem]">{renderActionForm('Date you paid:')}</div>
                      ) : (
                        <div className="pl-[3.75rem] mt-2">
                          <button onClick={() => startAction({ certId: c.id, kind: 'pay' })} className={miniBtnCls}>Mark as paid</button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Payment history */}
                  {payments.length === 0 && !upcoming && !examHint && (
                    <p className="text-xs text-gray-400 py-2">No payments recorded yet.</p>
                  )}
                  {payments.map(p => {
                    const st = payStatus(p, isClaimable(c, p));
                    const badge = payBadge(p, st);
                    const detail = payDetail(p, st);
                    const acting = !!action && action.certId === c.id && action.payId === p.id;
                    return (
                      <div key={p.id} className="py-2.5 border-t border-gray-100">
                        <div className="flex items-start gap-3">
                          <span className="w-12 text-sm font-medium text-gray-800 shrink-0">{p.label}</span>
                          <div className="flex-1 min-w-0 text-sm text-gray-700">
                            {p.kind === 'exam' ? 'Exam fee' : 'Membership fee'} · {money(p.amount, p.currency)} · paid {fmt(p.paidDate)}
                            {detail && <div className="text-xs text-gray-400 mt-0.5">{detail}</div>}
                          </div>
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-md whitespace-nowrap ${badge.cls}`}>{badge.text}</span>
                        </div>

                        {acting && action ? (
                          <div className="pl-[3.75rem]">
                            {renderActionForm(action.kind === 'submit' ? 'Date claim submitted:' : 'Date money received:')}
                          </div>
                        ) : (
                          <div className="pl-[3.75rem] mt-2 flex flex-wrap items-center gap-2">
                            {st === 'ready' && (
                              <button onClick={() => startAction({ certId: c.id, kind: 'submit', payId: p.id })} className={miniBtnCls}>Mark claim submitted</button>
                            )}
                            {st === 'submitted' && (
                              <button onClick={() => startAction({ certId: c.id, kind: 'reimburse', payId: p.id })} className={miniBtnCls}>Mark reimbursed</button>
                            )}
                            <button onClick={() => openPayModal(c.id, p)} className="text-xs text-gray-400 hover:text-gray-700 px-1.5 py-1 rounded hover:bg-gray-50 transition-colors">Edit</button>
                            {(st === 'submitted' || st === 'reimbursed') && (
                              <button onClick={() => undoStep(c.id, p.id)} className="text-xs text-gray-400 hover:text-gray-700 px-1.5 py-1 rounded hover:bg-gray-50 transition-colors">Undo</button>
                            )}
                            <button onClick={() => deletePayment(c.id, p.id)} className="text-xs text-gray-400 hover:text-red-600 px-1.5 py-1 rounded hover:bg-red-50 transition-colors">Remove</button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {(c.notes || c.link) && (
                <div className="mt-5 pt-4 border-t border-gray-100 space-y-3">
                  {c.notes && <DetailRow label="Notes"><span className="whitespace-pre-wrap">{c.notes}</span></DetailRow>}
                  {c.link && (
                    <DetailRow label="Link">
                      <a href={c.link} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline break-all">{c.link}</a>
                    </DetailRow>
                  )}
                </div>
              )}

              <div className="flex justify-between mt-6">
                <button onClick={() => remove(c.id)} className="text-xs text-red-400 hover:text-red-600 px-3 py-1.5 rounded hover:bg-red-50 transition-colors">Remove</button>
                <div className="flex gap-2">
                  <button onClick={() => openEdit(c)} className="text-sm text-gray-500 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors">Edit</button>
                  <button onClick={() => setSelectedId(null)} className="text-sm text-gray-500 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors">Close</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add / edit payment record modal */}
      {payModal && (
        <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-5 w-full sm:max-w-md shadow-xl max-h-[75vh] overflow-y-auto overflow-x-hidden">
            <h2 className="text-base font-semibold text-gray-900 mb-1">{payModal.payId ? 'Edit payment' : 'Add payment record'}</h2>
            <p className="text-xs text-gray-400 mb-5">Use this for fees you have already paid. Claim dates are optional.</p>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-gray-500 mb-2">Type of fee</label>
                <div className="flex gap-2">
                  {([['membership', 'Membership fee'], ['exam', 'Exam fee']] as [PayKind, string][]).map(([k, label]) => (
                    <button key={k} type="button"
                      onClick={() => setPayForm(f => ({
                        ...f,
                        kind: k,
                        label: (f.label === '' || f.label === 'Exam' || f.label === String(new Date().getFullYear()))
                          ? (k === 'exam' ? 'Exam' : String(new Date().getFullYear()))
                          : f.label,
                      }))}
                      className={`flex-1 text-sm py-2 rounded-lg border transition-colors ${payForm.kind === k ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Label (e.g. the year, or Exam)</label>
                <input
                  className={inputCls}
                  placeholder="e.g. 2026"
                  value={payForm.label}
                  onChange={e => setPayForm(f => ({ ...f, label: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Amount</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    className={`${inputCls} min-w-0 flex-1`}
                    placeholder="e.g. 760"
                    value={payForm.amount ?? ''}
                    onChange={e => setPayForm(f => ({ ...f, amount: numOrUndef(e.target.value) }))}
                  />
                  <CurrencyPicker
                    value={payForm.currency}
                    onChange={v => setPayForm(f => ({ ...f, currency: v }))}
                  />
                </div>
              </div>
              {renderPayDate(payForm.kind === 'exam' ? 'Exam date (or date paid)' : 'Date paid', 'paidDate', false)}
              {renderPayDate('Claim opens on (blank = 1 year after the date above)', 'claimOpensOn', true)}
              {renderPayDate('Claim submitted on', 'claimSubmittedDate', true)}
              {renderPayDate('Money received on', 'reimbursedDate', true)}
            </div>
            {payError && <p className="text-xs text-red-500 mt-4">{payError}</p>}
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setPayModal(null)} className="text-sm text-gray-500 px-4 py-2 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={savePayment} className="text-sm bg-gray-900 text-white px-4 py-2 rounded-lg hover:bg-gray-700">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Add / edit certification modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-5 w-full sm:max-w-lg shadow-xl max-h-[75vh] overflow-y-auto overflow-x-hidden">
            <h2 className="text-base font-semibold text-gray-900 mb-5">{editing ? 'Edit certification' : 'New certification'}</h2>

            <div className="space-y-4">
              {renderText('Name', 'name', 'e.g. CISA', true)}
              {renderText('Full name', 'fullName', 'e.g. Certified Information Systems Auditor')}
              {renderText('Issuer', 'issuer', 'e.g. ISACA', true)}
              {renderText('Certification number', 'certNumber', '')}

              {/* Status */}
              <div>
                <label className="block text-xs text-gray-500 mb-2">Status</label>
                <div className="flex flex-wrap gap-2">
                  {([
                    ['planned', 'Planned'], ['studying', 'Studying'], ['exam_booked', 'Exam booked'],
                    ['active', 'Active'], ['past', 'Past'],
                  ] as [CertStatus, string][]).map(([key, label]) => (
                    <button key={key} type="button"
                      onClick={() => setForm(f => ({ ...f, status: key }))}
                      className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${form.status === key ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Planned / studying / exam booked */}
              {['planned', 'studying', 'exam_booked'].includes(form.status) && (
                <div className="space-y-4 bg-gray-50 border border-gray-100 rounded-lg p-3">
                  {renderDate('Target exam date', 'targetExamDate')}
                  {renderAmount('Exam fee', 'examFee', 'examFeeCurrency', 'e.g. 4500')}
                  {renderYesNo('Claimable from company?', 'examFeeClaimable')}
                </div>
              )}

              {/* Active */}
              {form.status === 'active' && (
                <>
                  {renderDate('Date earned', 'earnedDate')}

                  <div>
                    <label className="block text-xs text-gray-500 mb-2">How is it renewed?</label>
                    <div className="flex flex-wrap gap-2">
                      {([
                        ['cpe', 'CPE credits'], ['exam', 'Re-take exam'], ['none', 'Never expires'],
                      ] as [RenewalMethod, string][]).map(([key, label]) => (
                        <button key={key} type="button"
                          onClick={() => setForm(f => ({ ...f, renewalMethod: key }))}
                          className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${form.renewalMethod === key ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {form.renewalMethod !== 'none' && (
                    <div className="space-y-4 bg-gray-50 border border-gray-100 rounded-lg p-3">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Cycle length (years)</label>
                        <input
                          type="number" min={1} step={1} className={inputCls}
                          value={form.cycleYears ?? ''}
                          onChange={e => {
                            const years = numOrUndef(e.target.value);
                            setForm(f => ({ ...f, cycleYears: years, cycleEnd: autoCycleEnd(f.cycleStart || '', years) || f.cycleEnd }));
                          }}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Cycle start date</label>
                        <input
                          type="text" placeholder="YYYY-MM-DD" maxLength={10} className={inputCls}
                          value={form.cycleStart || ''}
                          onChange={e => {
                            const v = formatDateInput(e.target.value);
                            setForm(f => ({ ...f, cycleStart: v, cycleEnd: autoCycleEnd(v, f.cycleYears) || f.cycleEnd }));
                          }}
                        />
                      </div>
                      {renderDate('Cycle end date (filled in automatically, you can change it)', 'cycleEnd', false)}
                      {form.renewalMethod === 'cpe' && (
                        <>
                          {renderNum('CPE hours needed per cycle', 'cpeRequired', 'e.g. 120', false)}
                          {renderNum('Minimum hours per year', 'cpeMinPerYear', 'e.g. 20')}
                        </>
                      )}
                    </div>
                  )}

                  {/* Membership fee */}
                  <div className="space-y-4 bg-gray-50 border border-gray-100 rounded-lg p-3">
                    <div className="text-xs font-medium text-gray-500">Membership fee <span className="text-gray-300">(leave blank if none)</span></div>
                    {renderAmount('Fee amount', 'feeAmount', 'feeCurrency', 'e.g. 760')}
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">How often is it paid?</label>
                      <select
                        className={inputCls}
                        value={form.feePeriod}
                        onChange={e => setForm(f => ({ ...f, feePeriod: e.target.value as FeePeriod }))}
                      >
                        <option value="yearly">Every year</option>
                        <option value="2years">Every 2 years</option>
                        <option value="3years">Every 3 years</option>
                        <option value="onetime">One-time</option>
                        <option value="custom">Custom (months)</option>
                      </select>
                    </div>
                    {form.feePeriod === 'custom' && renderNum('Every how many months?', 'feeCustomMonths', 'e.g. 18', false)}
                    {renderDate('Next fee due date', 'nextFeeDue')}
                    {renderYesNo('Claimable from company?', 'feeClaimable')}
                  </div>

                  {/* Exam fee */}
                  <div className="space-y-4 bg-gray-50 border border-gray-100 rounded-lg p-3">
                    <div className="text-xs font-medium text-gray-500">Exam fee <span className="text-gray-300">(optional)</span></div>
                    {renderAmount('Exam fee you paid', 'examFee', 'examFeeCurrency', 'e.g. 4500')}
                    {renderYesNo('Claimable from company?', 'examFeeClaimable')}
                    <p className="text-xs text-gray-400">After saving, open the certification and press &quot;Record exam fee&quot; to log when you paid it and track the claim.</p>
                  </div>
                </>
              )}

              {/* Past */}
              {form.status === 'past' && (
                <div className="space-y-4 bg-gray-50 border border-gray-100 rounded-lg p-3">
                  {renderDate('Date earned', 'earnedDate')}
                  <div>
                    <label className="block text-xs text-gray-500 mb-2">What happened?</label>
                    <div className="flex flex-wrap gap-2">
                      {([
                        ['lapsed', 'Lapsed'], ['expired', 'Expired'], ['retired', 'No longer maintaining'],
                      ] as [PastReason, string][]).map(([key, label]) => (
                        <button key={key} type="button"
                          onClick={() => setForm(f => ({ ...f, pastReason: key }))}
                          className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${form.pastReason === key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {renderDate('Date it ended', 'pastDate')}
                </div>
              )}

              {renderText('Link', 'link', 'https://...')}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Notes <span className="text-gray-300">(optional)</span></label>
                <textarea
                  className={`${inputCls} resize-none`}
                  rows={3}
                  value={form.notes || ''}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Renewal rules, login details location, reminders..."
                />
              </div>
            </div>

            {formError && <p className="text-xs text-red-500 mt-4">{formError}</p>}

            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => { setShowModal(false); setEditing(null); }} className="text-sm text-gray-500 px-4 py-2 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={save} className="text-sm bg-gray-900 text-white px-4 py-2 rounded-lg hover:bg-gray-700">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
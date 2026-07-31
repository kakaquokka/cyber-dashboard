'use client';

import { useEffect, useState } from 'react';
import { loadData, saveData, deleteRow } from '@/lib/storage';
import { TimesheetEntry, Engagement } from '@/lib/types';
import { seedTimesheets, seedEngagements } from '@/lib/seeds';

const HOURS_PER_DAY = 7.5;

function calcDaysCanFill(assignedHours: number): number {
  return Math.floor(assignedHours / HOURS_PER_DAY);
}

function calcRemainingDays(assignedHours: number, filledDays: number): number {
  return calcDaysCanFill(assignedHours) - filledDays;
}

const emptyForm: Omit<TimesheetEntry, 'id'> = {
  jobId: '',
  engagementId: '',
  assignedHours: 0,
  filledDays: 0,
};

export default function TimesheetPage() {
  const [entries, setEntries] = useState<TimesheetEntry[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<TimesheetEntry | null>(null);
  const [form, setForm] = useState<Omit<TimesheetEntry, 'id'>>(emptyForm);

  useEffect(() => {
    loadData('timesheets', seedTimesheets).then(setEntries);
    loadData('engagements', seedEngagements).then(setEngagements);
  }, []);

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setShowModal(true);
  }

  function openEdit(e: TimesheetEntry) {
    setEditing(e);
    setForm({
      jobId: e.jobId,
      engagementId: e.engagementId,
      assignedHours: e.assignedHours,
      filledDays: e.filledDays,
    });
    setShowModal(true);
  }

  async function save() {
    if (!form.jobId.trim() || form.assignedHours <= 0) return;
    let updated: TimesheetEntry[];
    if (editing) {
      updated = entries.map(e => e.id === editing.id ? { ...editing, ...form } : e);
    } else {
      updated = [...entries, { ...form, id: `ts-${Date.now()}` }];
    }
    setEntries(updated);
    await saveData('timesheets', updated);
    setShowModal(false);
    setEditing(null);
  }

  async function remove(id: string) {
    if (!confirm('Remove this timesheet entry?')) return;
    const updated = entries.filter(e => e.id !== id);
    setEntries(updated);
    deleteRow('timesheets', id);
  }

  // Split into three groups
  const withRemaining = entries.filter(e => calcRemainingDays(e.assignedHours, e.filledDays) > 0);
  const noRemaining = entries.filter(e => calcRemainingDays(e.assignedHours, e.filledDays) <= 0);

  function renderCard(entry: TimesheetEntry, highlight: boolean) {
    const eng = engagements.find(e => e.id === entry.engagementId);
    const daysCanFill = calcDaysCanFill(entry.assignedHours);
    const remaining = calcRemainingDays(entry.assignedHours, entry.filledDays);
    const fillPct = daysCanFill > 0 ? Math.min((entry.filledDays / daysCanFill) * 100, 100) : 0;

    return (
      <div key={entry.id} className={`rounded-xl p-5 border ${highlight ? 'bg-white border-blue-100' : 'bg-white border-gray-100'}`}>
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-gray-900">{entry.jobId}</span>
              {highlight && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-blue-100 text-blue-800">
                  {remaining} day{remaining !== 1 ? 's' : ''} remaining
                </span>
              )}
              {!highlight && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-500">
                  Fully filled
                </span>
              )}
            </div>
            {eng && (
              <div className="text-xs text-gray-400 mt-0.5">
                {eng.clientName}{eng.engagementName ? ` — ${eng.engagementName}` : ''}
              </div>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={() => openEdit(entry)} className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1 rounded hover:bg-gray-50 transition-colors">Edit</button>
            <button onClick={() => remove(entry.id)} className="text-xs text-gray-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50 transition-colors">Remove</button>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-2 mb-3">
          <div className="bg-gray-50 rounded-lg p-2.5 text-center">
            <div className="text-base font-semibold text-gray-900">{entry.assignedHours}</div>
            <div className="text-[10px] text-gray-400 mt-0.5">Assigned hrs</div>
          </div>
          <div className="bg-gray-50 rounded-lg p-2.5 text-center">
            <div className="text-base font-semibold text-gray-900">{daysCanFill}</div>
            <div className="text-[10px] text-gray-400 mt-0.5">Days can fill</div>
          </div>
          <div className="bg-gray-50 rounded-lg p-2.5 text-center">
            <div className="text-base font-semibold text-amber-600">{entry.filledDays}</div>
            <div className="text-[10px] text-gray-400 mt-0.5">Filled days</div>
          </div>
          <div className={`rounded-lg p-2.5 text-center ${remaining > 0 ? 'bg-blue-50' : 'bg-gray-50'}`}>
            <div className={`text-base font-semibold ${remaining > 0 ? 'text-blue-600' : 'text-gray-400'}`}>{remaining}</div>
            <div className="text-[10px] text-gray-400 mt-0.5">Remaining</div>
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${fillPct >= 100 ? 'bg-green-400' : 'bg-blue-400'}`}
            style={{ width: `${fillPct}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] text-gray-400 mt-1">
          <span>{Math.round(fillPct)}% filled</span>
          <span>{entry.filledDays} of {daysCanFill} days</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-4xl pb-24">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between mb-8">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Timesheet</h1>
          <p className="text-sm text-gray-500 mt-0.5">{entries.length} entries · {HOURS_PER_DAY} hrs per day</p>
        </div>
        <button onClick={openNew} className="text-sm bg-gray-900 text-white px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors self-start sm:self-auto">
          + New entry
        </button>
      </div>

      {entries.length === 0 && (
        <p className="text-sm text-gray-400 text-center py-12">No timesheet entries yet.</p>
      )}

      {/* Section 1 — Has remaining days */}
      {withRemaining.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            Still fillable
            <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-blue-100 text-blue-800">{withRemaining.length}</span>
          </h2>
          <div className="space-y-3">
            {withRemaining.map(e => renderCard(e, true))}
          </div>
        </div>
      )}

      {/* Section 2 — All */}
      {entries.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            All entries
            <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">{entries.length}</span>
          </h2>
          <div className="space-y-3">
            {entries.map(e => renderCard(e, calcRemainingDays(e.assignedHours, e.filledDays) > 0))}
          </div>
        </div>
      )}

      {/* Section 3 — No remaining */}
      {noRemaining.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            Fully filled
            <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">{noRemaining.length}</span>
          </h2>
          <div className="space-y-3">
            {noRemaining.map(e => renderCard(e, false))}
          </div>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-5 w-full sm:max-w-md shadow-xl max-h-[75vh] overflow-y-auto">
            <h2 className="text-base font-semibold text-gray-900 mb-5">
              {editing ? 'Edit entry' : 'New timesheet entry'}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Job ID</label>
                <input
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                  placeholder="e.g. JOB-2025-001"
                  value={form.jobId}
                  onChange={e => setForm(f => ({ ...f, jobId: e.target.value }))}
                />
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Engagement</label>
                <select
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                  value={form.engagementId}
                  onChange={e => setForm(f => ({ ...f, engagementId: e.target.value }))}
                >
                  <option value="">— none —</option>
                  {engagements.filter(e => e.phase !== 'closed').map(e => (
                    <option key={e.id} value={e.id}>
                      {e.clientName}{e.engagementName ? ` — ${e.engagementName}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Assigned hours</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                  placeholder="e.g. 343"
                  value={form.assignedHours || ''}
                  onChange={e => setForm(f => ({ ...f, assignedHours: Number(e.target.value) }))}
                />
              </div>

              {/* Auto-calculated read-only field */}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Days can be filled <span className="text-gray-300">(auto-calculated)</span></label>
                <div className="w-full border border-gray-100 bg-gray-50 rounded-lg px-3 py-2 text-sm text-gray-600">
                  {form.assignedHours > 0 ? calcDaysCanFill(form.assignedHours) : '—'}
                  {form.assignedHours > 0 && (
                    <span className="text-xs text-gray-400 ml-2">
                      ({form.assignedHours} ÷ {HOURS_PER_DAY} = {(form.assignedHours / HOURS_PER_DAY).toFixed(2)} → {calcDaysCanFill(form.assignedHours)} days)
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Filled days</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                  placeholder="e.g. 10"
                  value={form.filledDays || ''}
                  onChange={e => setForm(f => ({ ...f, filledDays: Number(e.target.value) }))}
                />
              </div>

              {/* Auto-calculated remaining */}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Remaining days <span className="text-gray-300">(auto-calculated)</span></label>
                <div className={`w-full border rounded-lg px-3 py-2 text-sm font-medium ${
                  calcRemainingDays(form.assignedHours, form.filledDays) > 0
                    ? 'border-blue-100 bg-blue-50 text-blue-700'
                    : 'border-gray-100 bg-gray-50 text-gray-500'
                }`}>
                  {form.assignedHours > 0 ? calcRemainingDays(form.assignedHours, form.filledDays) : '—'}
                </div>
              </div>
            </div>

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

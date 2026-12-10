'use client';

import { useEffect, useState } from 'react';
import { loadData, saveData, deleteRow } from '@/lib/storage';
import { Connection, ConnectionType, ClientStatus, ColleagueStatus } from '@/lib/types';
import { seedConnections } from '@/lib/seeds';

const avatarColors = [
  'bg-blue-100 text-blue-800', 'bg-green-100 text-green-800',
  'bg-purple-100 text-purple-800', 'bg-amber-100 text-amber-800',
  'bg-pink-100 text-pink-800', 'bg-teal-100 text-teal-800',
];

function initials(name: string) {
  return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
}

const clientStatusStyles: Record<ClientStatus, string> = {
  engaging: 'bg-blue-100 text-blue-800',
  potential: 'bg-amber-100 text-amber-800',
};

const colleagueStatusStyles: Record<ColleagueStatus, string> = {
  current: 'bg-green-100 text-green-800',
  past: 'bg-gray-100 text-gray-600',
};

type TextKey = 'name' | 'company' | 'role' | 'email' | 'companyPhone' | 'mobilePhone' | 'newCompany' | 'newRole';

const emptyForm: Omit<Connection, 'id'> = {
  name: '', company: '', role: '', email: '', companyPhone: '', mobilePhone: '',
  type: 'client', clientStatus: 'engaging', colleagueStatus: 'current',
  hasLeft: false, newCompany: '', newRole: '', notes: '',
};

// What to show as their "recent" company / role
function currentCompany(c: Connection): string {
  return c.hasLeft ? (c.newCompany?.trim() || '') : c.company;
}
function currentRole(c: Connection): string {
  return c.hasLeft ? (c.newRole?.trim() || '') : (c.role || '');
}

// Only current colleagues count as "Colleagues". Everyone else is "Not colleagues".
function isColleague(c: Connection): boolean {
  return c.type === 'colleague' && c.colleagueStatus !== 'past';
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-gray-400 mb-0.5">{label}</div>
      <div>{children}</div>
    </div>
  );
}

export default function ConnectionsPage() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [selected, setSelected] = useState<Connection | null>(null);
  const [form, setForm] = useState<Omit<Connection, 'id'>>(emptyForm);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'colleagues' | 'others'>('all');

  useEffect(() => {
    loadData('connections', seedConnections).then(setConnections);
  }, []);

  const q = search.toLowerCase();
  const filtered = connections.filter(c => {
    const matchesSearch =
      c.name.toLowerCase().includes(q) ||
      c.company.toLowerCase().includes(q) ||
      (c.newCompany || '').toLowerCase().includes(q) ||
      (c.role || '').toLowerCase().includes(q);
    const matchesFilter =
      filter === 'all' ? true :
      filter === 'colleagues' ? isColleague(c) :
      !isColleague(c);
    return matchesSearch && matchesFilter;
  });

  const colleagueList = filtered.filter(c => isColleague(c));
  const notColleagueList = filtered.filter(c => !isColleague(c));

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setShowModal(true);
  }

  function openEdit(c: Connection) {
    setEditing(c);
    setForm({
      name: c.name,
      company: c.company,
      role: c.role || '',
      email: c.email || '',
      companyPhone: c.companyPhone || '',
      mobilePhone: c.mobilePhone || '',
      type: c.type,
      clientStatus: c.clientStatus || 'engaging',
      colleagueStatus: c.colleagueStatus || 'current',
      hasLeft: !!c.hasLeft,
      newCompany: c.newCompany || '',
      newRole: c.newRole || '',
      notes: c.notes || '',
    });
    setSelected(null);
    setShowModal(true);
  }

  async function save() {
    if (!form.name.trim() || !form.company.trim()) return;
    const cleaned = {
      ...form,
      newCompany: form.hasLeft ? form.newCompany : '',
      newRole: form.hasLeft ? form.newRole : '',
    };
    let updated: Connection[];
    if (editing) {
      updated = connections.map(c => c.id === editing.id ? { ...editing, ...cleaned } : c);
    } else {
      updated = [...connections, { ...cleaned, id: `conn-${Date.now()}` }];
    }
    setConnections(updated);
    await saveData('connections', updated);
    setShowModal(false);
    setEditing(null);
  }

  async function remove(id: string) {
    if (!confirm('Remove this connection?')) return;
    const updated = connections.filter(c => c.id !== id);
    setConnections(updated);
    deleteRow('connections', id);
    setSelected(null);
  }

  function renderCard(c: Connection, i: number) {
    const company = currentCompany(c);
    const role = currentRole(c);
    return (
      <button
        key={c.id}
        onClick={() => setSelected(c)}
        className="w-full text-left bg-white border border-gray-100 rounded-xl p-4 hover:border-gray-300 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${avatarColors[i % avatarColors.length]}`}>
            {initials(c.name)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-gray-900 truncate">{c.name}</div>
            <div className="text-xs mt-0.5 truncate">
              {company
                ? <span className="text-gray-500">{company}{role ? ` · ${role}` : ''}</span>
                : <span className="text-amber-600">Company unknown</span>}
            </div>
          </div>
          {!isColleague(c) && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 shrink-0">
              {c.type === 'client' ? 'Client' : 'Past colleague'}
            </span>
          )}
          <span className="text-gray-300 text-sm shrink-0">›</span>
        </div>
      </button>
    );
  }

  function renderField(label: string, key: TextKey, placeholder: string, required = false) {
    return (
      <div key={key}>
        <label className="block text-xs text-gray-500 mb-1">
          {label}{!required && <span className="text-gray-300"> (optional)</span>}
        </label>
        <input
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
          value={form[key] || ''}
          onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
          placeholder={placeholder}
        />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-5xl pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Connections</h1>
          <p className="text-sm text-gray-500 mt-0.5">{connections.length} total</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3">
          <input
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 w-full sm:w-56"
            placeholder="Search connections..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button onClick={openNew} className="text-sm bg-gray-900 text-white px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors">
            + Add connection
          </button>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap gap-2 mb-6">
        {([
          { key: 'all', label: 'All' },
          { key: 'others', label: 'External contacts' },
          { key: 'colleagues', label: 'Colleagues' },
        ] as const).map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${filter === f.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
            {f.label}
          </button>
        ))}
      </div>

      {/* External contacts (clients + past colleagues) — shown first */}
      {filter !== 'colleagues' && notColleagueList.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            External contacts
            <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">{notColleagueList.length}</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {notColleagueList.map((c, i) => renderCard(c, i))}
          </div>
        </div>
      )}

      {/* Colleagues */}
      {filter !== 'others' && colleagueList.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            Colleagues
            <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-green-100 text-green-800">{colleagueList.length}</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {colleagueList.map((c, i) => renderCard(c, i))}
          </div>
        </div>
      )}

      {filtered.length === 0 && (
        <p className="text-sm text-gray-400 text-center py-12">No connections found.</p>
      )}      

      {/* Detail popup */}
      {selected && (() => {
        const c = selected;
        const company = currentCompany(c);
        const role = currentRole(c);
        const colorIdx = Math.max(connections.findIndex(x => x.id === c.id), 0) % avatarColors.length;
        const statusLabel = c.type === 'client'
          ? (c.clientStatus === 'potential' ? 'Potential client' : 'Engaging client')
          : (c.colleagueStatus === 'past' ? 'Past colleague' : 'Current colleague');
        const statusStyle = c.type === 'client'
          ? clientStatusStyles[c.clientStatus || 'engaging']
          : colleagueStatusStyles[c.colleagueStatus || 'current'];

        return (
          <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50" onClick={() => setSelected(null)}>
            <div
              className="bg-white rounded-t-2xl sm:rounded-2xl p-5 w-full sm:max-w-md shadow-xl max-h-[75vh] overflow-y-auto overflow-x-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${avatarColors[colorIdx]}`}>
                    {initials(c.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-gray-900 truncate">{c.name}</div>
                    <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded-md mt-1 ${statusStyle}`}>{statusLabel}</span>
                  </div>
                </div>
                <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600 shrink-0">✕</button>
              </div>

              <div className="space-y-4 text-sm">
                <DetailRow label="Currently at">
                  {company
                    ? <span className="text-gray-800">{company}{role ? ` · ${role}` : ''}</span>
                    : <span className="text-amber-600">Company unknown</span>}
                </DetailRow>

                {c.hasLeft && (
                  <DetailRow label="Previously at">
                    <span className="text-gray-800">{c.company}{c.role ? ` · ${c.role}` : ''}</span>
                  </DetailRow>
                )}

                {c.email && (
                  <DetailRow label="Email">
                    <a href={`mailto:${c.email}`} className="text-blue-600 hover:underline break-all">{c.email}</a>
                    {c.hasLeft && <span className="text-xs text-amber-600 ml-2">may be outdated</span>}
                  </DetailRow>
                )}

                {c.companyPhone && (
                  <DetailRow label="Company phone">
                    <a href={`tel:${c.companyPhone}`} className="text-gray-800 hover:underline">{c.companyPhone}</a>
                    {c.hasLeft && <span className="text-xs text-amber-600 ml-2">may be outdated</span>}
                  </DetailRow>
                )}

                {c.mobilePhone && (
                  <DetailRow label="Mobile phone">
                    <a href={`tel:${c.mobilePhone}`} className="text-gray-800 hover:underline">{c.mobilePhone}</a>
                  </DetailRow>
                )}

                {c.notes && (
                  <DetailRow label="Notes">
                    <span className="text-gray-700 whitespace-pre-wrap">{c.notes}</span>
                  </DetailRow>
                )}
              </div>

              <div className="flex justify-between mt-6">
                <button onClick={() => remove(c.id)} className="text-xs text-red-400 hover:text-red-600 px-3 py-1.5 rounded hover:bg-red-50 transition-colors">Remove</button>
                <div className="flex gap-2">
                  <button onClick={() => openEdit(c)} className="text-sm text-gray-500 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors">Edit</button>
                  <button onClick={() => setSelected(null)} className="text-sm text-gray-500 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors">Close</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add / edit modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-5 w-full sm:max-w-md shadow-xl max-h-[75vh] overflow-y-auto overflow-x-hidden">
            <h2 className="text-base font-semibold text-gray-900 mb-5">{editing ? 'Edit connection' : 'New connection'}</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-gray-500 mb-2">Type</label>
                <div className="flex gap-2">
                  {(['client', 'colleague'] as ConnectionType[]).map(t => (
                    <button key={t} type="button" onClick={() => setForm(f => ({ ...f, type: t }))}
                      className={`flex-1 text-sm py-2 rounded-lg border transition-colors ${form.type === t ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                      {t === 'client' ? 'Client' : 'Colleague'}
                    </button>
                  ))}
                </div>
              </div>

              {renderField('Full name', 'name', 'e.g. Tanaka Noboru', true)}
              {renderField(form.hasLeft ? 'Former company' : 'Company', 'company', 'e.g. Bank A', true)}

              {/* Still working there? */}
              <div>
                <label className="block text-xs text-gray-500 mb-2">Still working at this company?</label>
                <div className="flex gap-2">
                  {[false, true].map(left => (
                    <button key={String(left)} type="button"
                      onClick={() => setForm(f => ({ ...f, hasLeft: left }))}
                      className={`flex-1 text-sm py-2 rounded-lg border transition-colors ${!!form.hasLeft === left ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                      {left ? 'No, moved on' : 'Yes'}
                    </button>
                  ))}
                </div>
              </div>

              {form.hasLeft && (
                <div className="space-y-4 bg-gray-50 border border-gray-100 rounded-lg p-3">
                  {renderField('New company', 'newCompany', 'Leave blank if you don\'t know')}
                  {renderField('New role', 'newRole', 'e.g. Head of Security')}
                </div>
              )}

              {renderField(form.hasLeft ? 'Former role' : 'Role', 'role', 'e.g. IT Audit Lead')}
              {renderField('Email', 'email', 'name@company.com')}
              {renderField('Company phone', 'companyPhone', '+81 3-1234-5678')}
              {renderField('Mobile phone', 'mobilePhone', '+81 90-1234-5678')}

              {form.type === 'client' ? (
                <div>
                  <label className="block text-xs text-gray-500 mb-2">Status</label>
                  <div className="flex gap-2">
                    {(['engaging', 'potential'] as ClientStatus[]).map(s => (
                      <button key={s} type="button" onClick={() => setForm(f => ({ ...f, clientStatus: s }))}
                        className={`flex-1 text-sm py-2 rounded-lg border capitalize transition-colors ${form.clientStatus === s ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs text-gray-500 mb-2">Status</label>
                  <div className="flex gap-2">
                    {(['current', 'past'] as ColleagueStatus[]).map(s => (
                      <button key={s} type="button" onClick={() => setForm(f => ({ ...f, colleagueStatus: s }))}
                        className={`flex-1 text-sm py-2 rounded-lg border capitalize transition-colors ${form.colleagueStatus === s ? 'bg-gray-900 text-white border-gray-900' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-gray-500 mb-1">Notes <span className="text-gray-300">(optional)</span></label>
                <textarea
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 resize-none"
                  rows={3}
                  value={form.notes || ''}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g. Found on LinkedIn, met at conference"
                />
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
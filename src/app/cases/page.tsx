"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useCollection } from "@/components/use-collection";
import { CASE_CATEGORIES, CASE_STATUSES, WARDS, type CaseStatus, type ConstituentCase } from "@/lib/types";

const STATUS_CLASS: Record<CaseStatus, string> = {
  new: "bg-sky-100 text-sky-950",
  in_progress: "bg-amber-100 text-amber-950",
  referred: "bg-violet-100 text-violet-950",
  resolved: "bg-brand-100 text-brand-900",
};

export default function CasesPage() {
  const { items, loading, error, create, update, remove } = useCollection<ConstituentCase>("cases");
  const [ward, setWard] = useState<string>(WARDS[0]);
  const [category, setCategory] = useState<string>(CASE_CATEGORIES[0]);
  const [assignedTo, setAssignedTo] = useState("");
  const [summary, setSummary] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState("");
  const [filterWard, setFilterWard] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");

  const needsConsent = (contactName.trim() || contactPhone.trim()) && !consent;
  const visible = useMemo(
    () =>
      items.filter((item) => (filterWard === "all" || item.ward === filterWard) && (filterStatus === "all" || item.status === filterStatus)),
    [items, filterWard, filterStatus],
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    try {
      await create({
        ward,
        category,
        summary,
        assignedTo: assignedTo.trim() || undefined,
        contactName: contactName.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        consent,
      });
      setSummary("");
      setContactName("");
      setContactPhone("");
      setAssignedTo("");
      setConsent(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-brand-900">Cases</h1>
      <form onSubmit={onSubmit} className="card grid gap-3 md:grid-cols-2">
        <label>
          <span className="label">Ward</span>
          <select className="input" value={ward} onChange={(event) => setWard(event.target.value)}>
            {WARDS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Category</span>
          <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
            {CASE_CATEGORIES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Assignee</span>
          <input className="input" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} />
        </label>
        <label className="md:col-span-2">
          <span className="label">Summary</span>
          <textarea className="input min-h-20" value={summary} onChange={(event) => setSummary(event.target.value)} required />
        </label>
        <label>
          <span className="label">Name (optional)</span>
          <input className="input" value={contactName} onChange={(event) => setContactName(event.target.value)} />
        </label>
        <label>
          <span className="label">Phone (optional)</span>
          <input className="input" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          The constituent consented to storing contact details
        </label>
        {needsConsent ? <p className="text-sm text-amber-800 md:col-span-2">Tick consent to store a name or phone.</p> : null}
        {formError ? <p className="text-sm text-red-700 md:col-span-2">{formError}</p> : null}
        <div>
          <button className="btn" type="submit" disabled={needsConsent || !summary.trim()}>
            Add case
          </button>
        </div>
      </form>
      <div className="flex flex-wrap gap-2">
        <select className="input w-auto" value={filterWard} onChange={(event) => setFilterWard(event.target.value)}>
          <option value="all">All wards</option>
          {WARDS.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <select className="input w-auto" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
          <option value="all">All statuses</option>
          {CASE_STATUSES.map((item) => (
            <option key={item} value={item}>
              {item.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>
      {loading ? <p className="text-sm">Loading cases…</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <div className="overflow-x-auto card p-0">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-brand-50 text-xs uppercase tracking-wide text-brand-900">
            <tr>
              <th className="px-3 py-2">Ward</th>
              <th className="px-3 py-2">Summary</th>
              <th className="px-3 py-2">Contact</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item.id} className="border-t border-brand-100">
                <td className="px-3 py-2 align-top">
                  {item.ward}
                  <div className="text-xs text-stone-500">{item.category}</div>
                </td>
                <td className="px-3 py-2 align-top">
                  {item.summary}
                  {item.assignedTo ? <div className="text-xs text-stone-500">Assigned: {item.assignedTo}</div> : null}
                </td>
                <td className="px-3 py-2 align-top">
                  {item.consent ? (
                    <>
                      <div>{item.contactName}</div>
                      <div>{item.contactPhone}</div>
                    </>
                  ) : (
                    <span className="text-stone-500">Hidden</span>
                  )}
                </td>
                <td className="px-3 py-2 align-top">
                  <select
                    className={`input w-auto min-w-36 ${STATUS_CLASS[item.status]}`}
                    value={item.status}
                    onChange={(event) => update(item.id, { status: event.target.value }).catch((err) => setFormError(err.message))}
                  >
                    {CASE_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 align-top">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => {
                      if (window.confirm("Delete this case?")) {
                        remove(item.id).catch((err) => setFormError(err.message));
                      }
                    }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

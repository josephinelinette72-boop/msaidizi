"use client";

import { useState, type FormEvent } from "react";
import { useCollection } from "@/components/use-collection";
import { CHANNEL_PLATFORMS, WARD_OR_WIDE, type Channel, type ChannelPlatform } from "@/lib/types";

const PLATFORM_LABEL: Record<ChannelPlatform, string> = {
  whatsapp_group: "WhatsApp group",
  whatsapp_channel: "WhatsApp channel",
  facebook_page: "Facebook page",
  facebook_group: "Facebook group",
};

export default function NetworkPage() {
  const { items, loading, error, create, update } = useCollection<Channel>("channels");
  const [platform, setPlatform] = useState<string>(CHANNEL_PLATFORMS[0]);
  const [name, setName] = useState("");
  const [ward, setWard] = useState<string>(WARD_OR_WIDE[0]);
  const [audience, setAudience] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminPhone, setAdminPhone] = useState("");
  const [members, setMembers] = useState("");
  const [formError, setFormError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    try {
      await create({
        platform,
        name,
        ward,
        audience: audience.trim() || undefined,
        adminName: adminName.trim() || undefined,
        adminPhone: adminPhone.trim() || undefined,
        members: members.trim() ? Number(members) : undefined,
      });
      setName("");
      setAudience("");
      setAdminName("");
      setAdminPhone("");
      setMembers("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold text-brand-900">Groups and pages</h1>
      <form onSubmit={onSubmit} className="card grid gap-3 md:grid-cols-2">
        <label>
          <span className="label">Type</span>
          <select className="input" value={platform} onChange={(event) => setPlatform(event.target.value)}>
            {CHANNEL_PLATFORMS.map((item) => (
              <option key={item} value={item}>
                {PLATFORM_LABEL[item]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Name</span>
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label>
          <span className="label">Ward</span>
          <select className="input" value={ward} onChange={(event) => setWard(event.target.value)}>
            {WARD_OR_WIDE.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Audience</span>
          <input className="input" value={audience} onChange={(event) => setAudience(event.target.value)} placeholder="traders, youth, church" />
        </label>
        <label>
          <span className="label">Admin</span>
          <input className="input" value={adminName} onChange={(event) => setAdminName(event.target.value)} />
        </label>
        <label>
          <span className="label">Admin phone</span>
          <input className="input" value={adminPhone} onChange={(event) => setAdminPhone(event.target.value)} />
        </label>
        <label>
          <span className="label">Members</span>
          <input className="input" inputMode="numeric" value={members} onChange={(event) => setMembers(event.target.value)} />
        </label>
        {formError ? <p className="text-sm text-red-700 md:col-span-2">{formError}</p> : null}
        <div>
          <button className="btn" type="submit">
            Add channel
          </button>
        </div>
      </form>
      {loading ? <p className="text-sm">Loading the network…</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {WARD_OR_WIDE.map((area) => {
          const channels = items.filter((item) => item.ward === area);
          const membersTotal = channels.reduce((sum, channel) => sum + (channel.members ?? 0), 0);
          return (
            <section key={area} className="card space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">{area}</h2>
                <p className="text-sm text-stone-600">
                  {channels.length} {channels.length === 1 ? "channel" : "channels"} · {membersTotal} members
                </p>
              </div>
              {channels.length === 0 ? (
                <p className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950">No groups yet — find an admin here</p>
              ) : (
                <ul className="space-y-2">
                  {channels.map((channel) => (
                    <li key={channel.id} className="rounded-md bg-brand-50 px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">{channel.name}</p>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() =>
                            update(channel.id, { lastPostedAt: new Date().toISOString() }).catch((err) => setFormError(err.message))
                          }
                        >
                          Posted today
                        </button>
                      </div>
                      <p className="text-stone-600">
                        {PLATFORM_LABEL[channel.platform]}
                        {channel.audience ? ` · ${channel.audience}` : ""}
                        {channel.members ? ` · ${channel.members} members` : ""}
                      </p>
                      {channel.adminName || channel.adminPhone ? (
                        <p className="text-stone-600">
                          Admin: {channel.adminName} {channel.adminPhone}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

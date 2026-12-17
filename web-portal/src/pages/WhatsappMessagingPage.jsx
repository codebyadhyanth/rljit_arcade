import React, { useState, useEffect, useCallback } from 'react';
import api from '../config/api';
import {
  MessageCircle,
  Search,
  Send,
  ExternalLink,
  Users,
  CheckSquare,
  Square,
  Clock,
  RefreshCw,
} from 'lucide-react';

export default function WhatsappMessagingPage() {
  const [templates, setTemplates] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState([]);
  const [customPhone, setCustomPhone] = useState('');
  const [customName, setCustomName] = useState('');
  const [targetType, setTargetType] = useState('SELF');
  const [category, setCategory] = useState('LOW_ATTENDANCE');
  const [message, setMessage] = useState('');
  const [bulkQueue, setBulkQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, recRes, logRes] = await Promise.all([
        api.get('/api/v1/whatsapp/templates'),
        api.get('/api/v1/whatsapp/recipients', { params: { limit: 40 } }),
        api.get('/api/v1/whatsapp/logs', { params: { limit: 20 } }),
      ]);
      const tplList = tplRes.data?.templates || [];
      setTemplates(tplList);
      if (tplList.length > 0 && !message) {
        setCategory(tplList[0].id);
        setMessage(tplList[0].body);
      }
      setRecipients(recRes.data?.recipients || []);
      setLogs(logRes.data?.logs || []);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.response?.data?.error || 'Failed to load WhatsApp messaging data',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const handleSearchRecipients = async (e) => {
    e?.preventDefault();
    try {
      const res = await api.get('/api/v1/whatsapp/recipients', {
        params: { search: search.trim(), role: roleFilter, limit: 50 },
      });
      setRecipients(res.data?.recipients || []);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.response?.data?.error || 'Failed to search recipients',
      });
    }
  };

  const toggleRecipient = (userId) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const applyTemplate = (tpl) => {
    setCategory(tpl.id);
    setMessage(tpl.body);
  };

  const handleSend = async () => {
    if (!message.trim()) {
      setStatusMsg({ type: 'error', text: 'Please enter a message before sending.' });
      return;
    }

    setSending(true);
    setStatusMsg(null);
    setBulkQueue([]);

    try {
      if (selectedIds.length > 1) {
        const res = await api.post('/api/v1/whatsapp/prepare-bulk', {
          recipients: selectedIds.map((id) => ({ recipientUserId: id, targetType })),
          targetType,
          category,
          message,
        });
        setBulkQueue(res.data?.items || []);
        setStatusMsg({
          type: 'success',
          text: `Prepared ${res.data?.count || 0} zero-cost WhatsApp links below. Click each link to send.`,
        });
      } else if (selectedIds.length === 1) {
        const res = await api.post('/api/v1/whatsapp/prepare', {
          recipientUserId: selectedIds[0],
          targetType,
          category,
          message,
        });
        const waLink = res.data?.waLink;
        if (waLink) {
          window.open(waLink, '_blank', 'noopener,noreferrer');
        }
        setStatusMsg({
          type: 'success',
          text: 'Opened WhatsApp Click-to-Chat link and logged the message.',
        });
      } else if (customPhone.trim()) {
        const res = await api.post('/api/v1/whatsapp/prepare', {
          phone: customPhone.trim(),
          recipientName: customName.trim() || 'Recipient',
          targetType: 'CUSTOM',
          category,
          message,
        });
        const waLink = res.data?.waLink;
        if (waLink) {
          window.open(waLink, '_blank', 'noopener,noreferrer');
        }
        setStatusMsg({
          type: 'success',
          text: 'Opened WhatsApp Click-to-Chat link and logged the message.',
        });
      } else {
        setStatusMsg({
          type: 'error',
          text: 'Select at least one recipient or enter a custom phone number.',
        });
      }

      const logRes = await api.get('/api/v1/whatsapp/logs', { params: { limit: 20 } });
      setLogs(logRes.data?.logs || []);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.response?.data?.error || 'Failed to prepare WhatsApp message',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#EBEBEF] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <MessageCircle size={20} className="text-emerald-700" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-zinc-900">WhatsApp Messaging</h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              Zero-cost Click-to-Chat integration (wa.me) with campus templates & PostgreSQL audit trail.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadInitialData}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#EBEBEF] bg-zinc-50 hover:bg-zinc-100 text-xs font-semibold text-zinc-700 transition self-start sm:self-auto"
        >
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {statusMsg && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium ${
            statusMsg.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Recipient Picker */}
        <div className="lg:col-span-5 bg-white border border-[#EBEBEF] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Users size={16} className="text-zinc-600" />
              <span>1. Select Recipients ({selectedIds.length} selected)</span>
            </h2>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-800"
              >
                Clear
              </button>
            )}
          </div>

          <form onSubmit={handleSearchRecipients} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, USN, or dept..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#EBEBEF] text-xs focus:outline-none focus:border-zinc-400"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-[#EBEBEF] text-xs bg-white text-zinc-700"
            >
              <option value="ALL">All Roles</option>
              <option value="STUDENT">Students</option>
              <option value="FACULTY">Faculty</option>
              <option value="ADMIN">Admins</option>
            </select>
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition"
            >
              Find
            </button>
          </form>

          <div className="flex items-center gap-3 text-xs text-zinc-600">
            <span className="font-medium">Target Number:</span>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="targetType"
                value="SELF"
                checked={targetType === 'SELF'}
                onChange={() => setTargetType('SELF')}
              />
              <span>Student / Staff</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="targetType"
                value="PARENT"
                checked={targetType === 'PARENT'}
                onChange={() => setTargetType('PARENT')}
              />
              <span>Parent WhatsApp</span>
            </label>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 border border-[#EBEBEF] rounded-xl">
            {loading ? (
              <p className="p-4 text-xs text-zinc-400">Loading directory...</p>
            ) : recipients.length === 0 ? (
              <p className="p-4 text-xs text-zinc-400">No matching recipients found.</p>
            ) : (
              recipients.map((r) => {
                const isSelected = selectedIds.includes(r.userId);
                return (
                  <button
                    key={r.userId}
                    type="button"
                    onClick={() => toggleRecipient(r.userId)}
                    className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-zinc-50 transition ${
                      isSelected ? 'bg-emerald-50/60' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isSelected ? (
                        <CheckSquare size={15} className="text-emerald-700 shrink-0" />
                      ) : (
                        <Square size={15} className="text-zinc-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-800 truncate">{r.fullName}</p>
                        <p className="text-[11px] text-zinc-500 font-mono truncate">
                          {r.username} • {r.baseRole} {r.department ? `• ${r.department}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                      {targetType === 'PARENT' && r.maskedParentPhone
                        ? r.maskedParentPhone
                        : r.maskedPhone}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="pt-2 border-t border-zinc-100 space-y-2">
            <p className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wide">
              Or Custom Phone Number
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Recipient Name"
                className="px-3 py-2 rounded-xl border border-[#EBEBEF] text-xs"
              />
              <input
                type="text"
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                placeholder="10-digit mobile / +91..."
                className="px-3 py-2 rounded-xl border border-[#EBEBEF] text-xs"
              />
            </div>
          </div>
        </div>

        {/* Right: Composer & Bulk Queue */}
        <div className="lg:col-span-7 bg-white border border-[#EBEBEF] rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-zinc-900">2. Compose WhatsApp Message</h2>

          <div className="flex flex-wrap gap-2">
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                  category === tpl.id
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-zinc-50 text-zinc-700 border-[#EBEBEF] hover:bg-zinc-100'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <div>
            <textarea
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your message... Use {name} and {username} for automatic personalization."
              className="w-full p-3.5 rounded-xl border border-[#EBEBEF] text-xs text-zinc-800 focus:outline-none focus:border-zinc-400"
            />
            <div className="flex items-center justify-between mt-1.5 text-[11px] text-zinc-400">
              <span>Supports {'{name}'} and {'{username}'} placeholders</span>
              <span>{message.length} / 2000</span>
            </div>
          </div>

          <button
            type="button"
            disabled={sending}
            onClick={handleSend}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition disabled:opacity-60"
          >
            <Send size={14} />
            <span>
              {sending
                ? 'Preparing...'
                : selectedIds.length > 1
                ? `Prepare ${selectedIds.length} WhatsApp Links (Free)`
                : 'Open in WhatsApp (Free)'}
            </span>
          </button>

          {bulkQueue.length > 0 && (
            <div className="pt-3 border-t border-zinc-100 space-y-2">
              <p className="text-xs font-bold text-zinc-800">
                Ready-to-Send Queue ({bulkQueue.length})
              </p>
              <div className="max-h-44 overflow-y-auto divide-y divide-zinc-100 border border-[#EBEBEF] rounded-xl">
                {bulkQueue.map((item) => (
                  <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-800 truncate">
                        {item.recipient_name}
                      </p>
                      <p className="text-[11px] font-mono text-zinc-500">
                        {item.recipient_username || 'CUSTOM'} • {item.recipient_phone_masked}
                      </p>
                    </div>
                    <a
                      href={item.wa_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 shrink-0"
                    >
                      <span>Send</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Audit Logs */}
      <div className="bg-white border border-[#EBEBEF] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
          <Clock size={16} className="text-zinc-600" />
          <span>Recent WhatsApp Message Audit Log</span>
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 text-zinc-500">
                <th className="py-2 pr-3 font-semibold">Recipient</th>
                <th className="py-2 pr-3 font-semibold">Phone</th>
                <th className="py-2 pr-3 font-semibold">Category</th>
                <th className="py-2 pr-3 font-semibold">Message</th>
                <th className="py-2 font-semibold">Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-zinc-400">
                    No WhatsApp messages logged yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 font-medium text-zinc-800">
                      {log.recipient_name}{' '}
                      <span className="text-zinc-400 font-mono text-[11px]">
                        ({log.recipient_username || log.target_type})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-zinc-600">
                      {log.recipient_phone_masked}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 text-[11px] font-medium">
                        {log.category}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-zinc-600 max-w-xs truncate">
                      {log.message_text}
                    </td>
                    <td className="py-2.5">
                      <a
                        href={log.wa_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                      >
                        <span>Re-open</span>
                        <ExternalLink size={12} />
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

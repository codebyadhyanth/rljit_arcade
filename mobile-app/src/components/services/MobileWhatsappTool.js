import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MessageCircle, Send } from 'lucide-react-native';
import api from '../../config/api';
import Colors from '../../theme/colors';

export default function MobileWhatsappTool() {
  const [templates, setTemplates] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [targetType, setTargetType] = useState('SELF');
  const [customPhone, setCustomPhone] = useState('');
  const [customName, setCustomName] = useState('');
  const [category, setCategory] = useState('LOW_ATTENDANCE');
  const [message, setMessage] = useState('');
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, recRes, logRes] = await Promise.all([
        api.get('/api/v1/whatsapp/templates'),
        api.get('/api/v1/whatsapp/recipients', { params: { limit: 25 } }),
        api.get('/api/v1/whatsapp/logs', { params: { limit: 10 } }),
      ]);
      const tpls = tplRes.data?.templates || [];
      setTemplates(tpls);
      if (tpls.length > 0 && !message) {
        setCategory(tpls[0].id);
        setMessage(tpls[0].body);
      }
      setRecipients(recRes.data?.recipients || []);
      setLogs(logRes.data?.logs || []);
    } catch (err) {
      setStatus({
        type: 'error',
        text: err.response?.data?.error || 'Failed to load WhatsApp messaging data',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSearch = async () => {
    try {
      const res = await api.get('/api/v1/whatsapp/recipients', {
        params: { search: search.trim(), limit: 30 },
      });
      setRecipients(res.data?.recipients || []);
    } catch (err) {
      setStatus({
        type: 'error',
        text: err.response?.data?.error || 'Search failed',
      });
    }
  };

  const handleOpenWhatsapp = async () => {
    if (!message.trim()) {
      setStatus({ type: 'error', text: 'Please enter a message.' });
      return;
    }
    if (!selectedUserId && !customPhone.trim()) {
      setStatus({ type: 'error', text: 'Select a recipient or enter a phone number.' });
      return;
    }

    setSending(true);
    setStatus(null);
    try {
      const payload = selectedUserId
        ? { recipientUserId: selectedUserId, targetType, category, message }
        : {
            phone: customPhone.trim(),
            recipientName: customName.trim() || 'Recipient',
            targetType: 'CUSTOM',
            category,
            message,
          };

      const res = await api.post('/api/v1/whatsapp/prepare', payload);
      const waLink = res.data?.waLink;
      if (waLink) {
        await Linking.openURL(waLink);
      }
      setStatus({ type: 'success', text: 'Opened WhatsApp & logged message.' });
      const logRes = await api.get('/api/v1/whatsapp/logs', { params: { limit: 10 } });
      setLogs(logRes.data?.logs || []);
    } catch (err) {
      setStatus({
        type: 'error',
        text: err.response?.data?.error || 'Unable to open WhatsApp',
      });
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="small" color={Colors.brandOrange} />
        <Text style={styles.muted}>Loading WhatsApp messaging...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <MessageCircle size={20} color="#047857" />
        <View style={styles.headerTextBox}>
          <Text style={styles.title}>WhatsApp Alerts (Free)</Text>
          <Text style={styles.subtitle}>
            Zero-cost Click-to-Chat (wa.me) with templates & audit log
          </Text>
        </View>
      </View>

      {status ? (
        <View
          style={[
            styles.banner,
            status.type === 'error' ? styles.errorBanner : styles.successBanner,
          ]}
        >
          <Text style={styles.bannerText}>{status.text}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. Recipient</Text>
        <View style={styles.row}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, USN, dept..."
            placeholderTextColor={Colors.textMuted}
            style={[styles.input, { flex: 1 }]}
          />
          <TouchableOpacity style={styles.smallBtn} onPress={handleSearch}>
            <Text style={styles.smallBtnText}>Find</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.chipRow}>
          {['SELF', 'PARENT'].map((t) => (
            <TouchableOpacity
              key={t}
              style={[styles.chip, targetType === t && styles.chipActive]}
              onPress={() => setTargetType(t)}
            >
              <Text style={[styles.chipText, targetType === t && styles.chipTextActive]}>
                {t === 'SELF' ? 'Student / Staff' : 'Parent WhatsApp'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {recipients.slice(0, 8).map((r) => {
          const active = selectedUserId === r.userId;
          return (
            <TouchableOpacity
              key={r.userId}
              onPress={() => setSelectedUserId(active ? null : r.userId)}
              style={[styles.recipientRow, active && styles.recipientRowActive]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.recName}>{r.fullName}</Text>
                <Text style={styles.recMeta}>
                  {r.username} • {r.baseRole} {r.department ? `• ${r.department}` : ''}
                </Text>
              </View>
              <Text style={styles.recPhone}>
                {targetType === 'PARENT' && r.maskedParentPhone
                  ? r.maskedParentPhone
                  : r.maskedPhone}
              </Text>
            </TouchableOpacity>
          );
        })}

        <Text style={[styles.muted, { marginTop: 8 }]}>Or enter custom phone:</Text>
        <View style={styles.row}>
          <TextInput
            value={customName}
            onChangeText={setCustomName}
            placeholder="Name"
            placeholderTextColor={Colors.textMuted}
            style={[styles.input, { flex: 1 }]}
          />
          <TextInput
            value={customPhone}
            onChangeText={setCustomPhone}
            placeholder="10-digit mobile"
            keyboardType="phone-pad"
            placeholderTextColor={Colors.textMuted}
            style={[styles.input, { flex: 1 }]}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. Message & Template</Text>
        <View style={styles.chipRow}>
          {templates.map((tpl) => (
            <TouchableOpacity
              key={tpl.id}
              style={[styles.chip, category === tpl.id && styles.chipActive]}
              onPress={() => {
                setCategory(tpl.id);
                setMessage(tpl.body);
              }}
            >
              <Text style={[styles.chipText, category === tpl.id && styles.chipTextActive]}>
                {tpl.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput
          value={message}
          onChangeText={setMessage}
          multiline
          numberOfLines={4}
          placeholder="Write your WhatsApp message..."
          placeholderTextColor={Colors.textMuted}
          style={[styles.input, styles.textArea]}
        />

        <TouchableOpacity
          disabled={sending}
          onPress={handleOpenWhatsapp}
          style={styles.sendBtn}
        >
          <Send size={15} color="#FFFFFF" />
          <Text style={styles.sendBtnText}>
            {sending ? 'Opening...' : 'Open in WhatsApp (Free)'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Recent Audit Log ({logs.length})</Text>
        {logs.length === 0 ? (
          <Text style={styles.muted}>No messages logged yet.</Text>
        ) : (
          logs.map((log) => (
            <TouchableOpacity
              key={log.id}
              onPress={() => log.wa_link && Linking.openURL(log.wa_link)}
              style={styles.logRow}
            >
              <Text style={styles.recName}>
                {log.recipient_name} ({log.recipient_phone_masked})
              </Text>
              <Text style={styles.recMeta} numberOfLines={2}>
                [{log.category}] {log.message_text}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  centerBox: { padding: 24, alignItems: 'center', gap: 8 },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surface || '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border || '#E2E8F0',
  },
  headerTextBox: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary || '#0F172A' },
  subtitle: { fontSize: 12, color: Colors.textMuted || '#64748B', marginTop: 2 },
  banner: { padding: 10, borderRadius: 10, borderWidth: 1 },
  errorBanner: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  successBanner: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  bannerText: { fontSize: 12, color: '#0F172A' },
  card: {
    backgroundColor: Colors.surface || '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border || '#E2E8F0',
    gap: 8,
  },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary || '#0F172A' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    borderWidth: 1,
    borderColor: Colors.border || '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: Colors.textPrimary || '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  textArea: { minHeight: 90, textAlignVertical: 'top' },
  smallBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  smallBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  chipActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  chipText: { fontSize: 11, color: '#334155', fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF' },
  recipientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  recipientRowActive: { backgroundColor: '#ECFDF5', borderColor: '#059669' },
  recName: { fontSize: 12, fontWeight: '600', color: '#0F172A' },
  recMeta: { fontSize: 11, color: '#64748B', marginTop: 1 },
  recPhone: { fontSize: 11, color: '#475569' },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#047857',
    borderRadius: 10,
    paddingVertical: 11,
  },
  sendBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  logRow: {
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  muted: { fontSize: 12, color: Colors.textMuted || '#64748B' },
});

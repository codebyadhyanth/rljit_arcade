import { pool } from '../config/db.js';
import { decryptAES } from '../utils/crypto.util.js';

const WHATSAPP_TEMPLATES = [
  {
    id: 'LOW_ATTENDANCE',
    label: 'Low Attendance Alert',
    category: 'ACADEMIC',
    body: 'Hello {name} ({username}), this is an attendance alert from RLJIT Arcade. Your current attendance is below the 75% threshold. Please meet your Proctor/HOD.',
  },
  {
    id: 'CIE_UPDATE',
    label: 'CIE Marks Published',
    category: 'ACADEMIC',
    body: 'Hello {name} ({username}), your latest CIE marks have been updated on RLJIT Arcade. Please review them in the portal.',
  },
  {
    id: 'LG_LEAVE_STATUS',
    label: 'LG Leave Status',
    category: 'MENTORSHIP',
    body: 'Hello {name} ({username}), your LG leave request status has been updated. Check RLJIT Arcade for details.',
  },
  {
    id: 'VENUE_BOOKING',
    label: 'Venue Booking Update',
    category: 'VENUES',
    body: 'Hello {name}, your campus venue booking request on RLJIT Arcade has an approval status update. Please check My Bookings.',
  },
  {
    id: 'FEE_REMINDER',
    label: 'Fee / Finance Reminder',
    category: 'FINANCE',
    body: 'Hello {name} ({username}), this is a friendly reminder regarding your pending fee ledger item on RLJIT Arcade.',
  },
  {
    id: 'CUSTOM',
    label: 'Custom Message',
    category: 'CUSTOM',
    body: 'Hello {name}, ',
  },
];

function safeDecrypt(cipherText) {
  if (!cipherText) return '';
  try {
    return decryptAES(cipherText);
  } catch {
    return '';
  }
}

function normalizeWhatsappPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    digits = `91${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}

function maskPhone(digits) {
  if (!digits) return '';
  const tail = digits.slice(-4);
  return `+${digits.slice(0, 2)} ••••••${tail}`;
}

function buildWaLink(digits, message) {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function personalizeMessage(template, { name = 'there', username = '' }) {
  return String(template || '')
    .replace(/\{name\}/gi, name || 'there')
    .replace(/\{username\}/gi, username || '');
}

function getCallerScope(user) {
  const tier = String(user?.adminTier || '').toUpperCase();
  const baseRole = String(user?.baseRole || '').toUpperCase();
  const isUnrestricted = tier === 'SUPER_ADMIN' || tier === 'REGULAR_ADMIN';
  return {
    isUnrestricted,
    department: user?.department ? String(user.department).toUpperCase() : null,
    roleLabel: tier || baseRole || 'STAFF',
  };
}

export function isWhatsappAuthorized(user) {
  if (!user) return false;
  const baseRole = String(user.baseRole || '').toUpperCase();
  const tier = String(user.adminTier || '').toUpperCase();
  return (
    tier === 'SUPER_ADMIN' ||
    tier === 'REGULAR_ADMIN' ||
    tier === 'HOD_ADMIN' ||
    baseRole === 'ADMIN' ||
    baseRole === 'FACULTY'
  );
}

export async function getWhatsappTemplates(req, res) {
  return res.status(200).json({
    success: true,
    deliveryMode: 'WA_ME_FREE_DEEP_LINK',
    templates: WHATSAPP_TEMPLATES,
  });
}

export async function getWhatsappRecipients(req, res) {
  try {
    const scope = getCallerScope(req.user);
    const search = String(req.query.search || '').trim().toLowerCase();
    const roleFilter = String(req.query.role || '').trim().toUpperCase();
    const deptFilter = String(req.query.department || '').trim().toUpperCase();
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 40, 1), 100);

    const conditions = ['u.is_active = TRUE'];
    const params = [];

    if (!scope.isUnrestricted && scope.department) {
      params.push(scope.department);
      conditions.push(`UPPER(u.department) = $${params.length}`);
    } else if (deptFilter && deptFilter !== 'ALL') {
      params.push(deptFilter);
      conditions.push(`UPPER(u.department) = $${params.length}`);
    }

    if (roleFilter && roleFilter !== 'ALL') {
      params.push(roleFilter);
      conditions.push(`u.base_role = $${params.length}`);
    }

    const sql = `
      SELECT u.id, u.username, u.full_name_encrypted, u.phone_encrypted,
             u.base_role, u.admin_tier, u.department, u.section_code,
             s.semester, s.section AS student_section, s.parent_whatsapp_encrypted
      FROM users u
      LEFT JOIN student s ON s.user_id = u.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY u.base_role ASC, u.username ASC
      LIMIT 400;
    `;

    const { rows } = await pool.query(sql, params);
    const recipients = [];

    for (const row of rows) {
      const fullName = safeDecrypt(row.full_name_encrypted) || row.username;
      const phoneDigits = normalizeWhatsappPhone(safeDecrypt(row.phone_encrypted));
      const parentDigits = normalizeWhatsappPhone(safeDecrypt(row.parent_whatsapp_encrypted));

      if (search) {
        const haystack = `${row.username} ${fullName} ${row.department || ''} ${row.base_role}`.toLowerCase();
        if (!haystack.includes(search)) continue;
      }

      if (!phoneDigits && !parentDigits) continue;

      recipients.push({
        userId: row.id,
        username: row.username,
        fullName,
        baseRole: row.base_role,
        adminTier: row.admin_tier,
        department: row.department,
        semester: row.semester || null,
        section: row.student_section || row.section_code || null,
        hasPhone: Boolean(phoneDigits),
        maskedPhone: phoneDigits ? maskPhone(phoneDigits) : null,
        hasParentWhatsapp: Boolean(parentDigits),
        maskedParentPhone: parentDigits ? maskPhone(parentDigits) : null,
      });

      if (recipients.length >= limit) break;
    }

    return res.status(200).json({
      success: true,
      count: recipients.length,
      recipients,
    });
  } catch (err) {
    console.error('getWhatsappRecipients error:', err);
    return res.status(500).json({ success: false, error: 'Failed to load WhatsApp recipients' });
  }
}

async function resolveTargetPhone(recipientUserId, directPhone, targetType, scope) {
  if (!recipientUserId) {
    const digits = normalizeWhatsappPhone(directPhone);
    if (!digits) {
      return { error: 'Valid phone number (10–15 digits) is required' };
    }
    return { digits, user: null, resolvedTargetType: 'CUSTOM' };
  }

  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.full_name_encrypted, u.phone_encrypted, u.department,
            s.parent_whatsapp_encrypted
     FROM users u
     LEFT JOIN student s ON s.user_id = u.id
     WHERE u.id = $1 AND u.is_active = TRUE
     LIMIT 1;`,
    [recipientUserId]
  );

  if (rows.length === 0) {
    return { error: 'Recipient user not found', status: 404 };
  }

  const target = rows[0];
  if (
    !scope.isUnrestricted &&
    scope.department &&
    target.department &&
    String(target.department).toUpperCase() !== scope.department
  ) {
    return { error: 'Forbidden: Recipient is outside your department scope', status: 403 };
  }

  const useParent = String(targetType || 'SELF').toUpperCase() === 'PARENT';
  const rawPhone = useParent
    ? safeDecrypt(target.parent_whatsapp_encrypted) || safeDecrypt(target.phone_encrypted)
    : safeDecrypt(target.phone_encrypted);
  const digits = normalizeWhatsappPhone(rawPhone);

  if (!digits) {
    return { error: 'Recipient does not have a valid WhatsApp phone number on file', status: 400 };
  }

  return {
    digits,
    user: {
      id: target.id,
      username: target.username,
      fullName: safeDecrypt(target.full_name_encrypted) || target.username,
      department: target.department,
    },
    resolvedTargetType: useParent ? 'PARENT' : 'SELF',
  };
}

export async function prepareWhatsappMessage(req, res) {
  try {
    const { recipientUserId, phone, recipientName, targetType = 'SELF', category = 'CUSTOM', message } = req.body || {};
    const trimmedMessage = String(message || '').trim();
    if (!trimmedMessage) {
      return res.status(400).json({ success: false, error: 'Message text is required' });
    }
    if (trimmedMessage.length > 2000) {
      return res.status(400).json({ success: false, error: 'Message exceeds 2000 characters' });
    }

    const scope = getCallerScope(req.user);
    const resolved = await resolveTargetPhone(recipientUserId, phone, targetType, scope);
    if (resolved.error) {
      return res.status(resolved.status || 400).json({ success: false, error: resolved.error });
    }

    const displayName = resolved.user?.fullName || String(recipientName || '').trim() || 'Recipient';
    const finalMessage = personalizeMessage(trimmedMessage, {
      name: displayName,
      username: resolved.user?.username || '',
    });
    const waLink = buildWaLink(resolved.digits, finalMessage);
    const masked = maskPhone(resolved.digits);

    const insertSql = `
      INSERT INTO whatsapp_logs (
        sender_id, sender_username, sender_role,
        recipient_user_id, recipient_username, recipient_name,
        recipient_phone_masked, target_type, department,
        category, message_text, wa_link
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING id, sender_username, recipient_username, recipient_name,
                recipient_phone_masked, target_type, department, category,
                message_text, wa_link, created_at;
    `;

    const senderId = req.user.userId || req.user.id;
    const { rows } = await pool.query(insertSql, [
      senderId,
      req.user.username,
      scope.roleLabel,
      resolved.user?.id || null,
      resolved.user?.username || null,
      displayName,
      masked,
      resolved.resolvedTargetType,
      resolved.user?.department || scope.department || null,
      String(category || 'CUSTOM').toUpperCase().slice(0, 32),
      finalMessage,
      waLink,
    ]);

    return res.status(201).json({
      success: true,
      deliveryMode: 'WA_ME_FREE_DEEP_LINK',
      waLink,
      log: rows[0],
    });
  } catch (err) {
    console.error('prepareWhatsappMessage error:', err);
    return res.status(500).json({ success: false, error: 'Failed to prepare WhatsApp message' });
  }
}

export async function prepareBulkWhatsappMessages(req, res) {
  try {
    const { recipients = [], targetType = 'SELF', category = 'CUSTOM', message } = req.body || {};
    const trimmedMessage = String(message || '').trim();
    if (!trimmedMessage) {
      return res.status(400).json({ success: false, error: 'Message text is required' });
    }
    if (!Array.isArray(recipients) || recipients.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one recipient is required' });
    }
    if (recipients.length > 50) {
      return res.status(400).json({ success: false, error: 'Maximum 50 recipients per batch' });
    }

    const scope = getCallerScope(req.user);
    const items = [];
    const skipped = [];

    for (const entry of recipients) {
      const resolved = await resolveTargetPhone(
        entry?.recipientUserId,
        entry?.phone,
        entry?.targetType || targetType,
        scope
      );
      if (resolved.error) {
        skipped.push({ entry, reason: resolved.error });
        continue;
      }

      const displayName = resolved.user?.fullName || String(entry?.recipientName || '').trim() || 'Recipient';
      const finalMessage = personalizeMessage(trimmedMessage, {
        name: displayName,
        username: resolved.user?.username || '',
      });
      const waLink = buildWaLink(resolved.digits, finalMessage);
      const masked = maskPhone(resolved.digits);

      const { rows } = await pool.query(
        `INSERT INTO whatsapp_logs (
          sender_id, sender_username, sender_role,
          recipient_user_id, recipient_username, recipient_name,
          recipient_phone_masked, target_type, department,
          category, message_text, wa_link
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING id, recipient_username, recipient_name, recipient_phone_masked, wa_link, created_at;`,
        [
          req.user.userId || req.user.id,
          req.user.username,
          scope.roleLabel,
          resolved.user?.id || null,
          resolved.user?.username || null,
          displayName,
          masked,
          resolved.resolvedTargetType,
          resolved.user?.department || scope.department || null,
          String(category || 'CUSTOM').toUpperCase().slice(0, 32),
          finalMessage,
          waLink,
        ]
      );

      items.push(rows[0]);
    }

    return res.status(201).json({
      success: true,
      deliveryMode: 'WA_ME_FREE_DEEP_LINK',
      count: items.length,
      skippedCount: skipped.length,
      items,
    });
  } catch (err) {
    console.error('prepareBulkWhatsappMessages error:', err);
    return res.status(500).json({ success: false, error: 'Failed to prepare bulk WhatsApp messages' });
  }
}

export async function getWhatsappLogs(req, res) {
  try {
    const scope = getCallerScope(req.user);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 100);

    let sql = `
      SELECT id, sender_username, sender_role, recipient_username, recipient_name,
             recipient_phone_masked, target_type, department, category,
             message_text, wa_link, created_at
      FROM whatsapp_logs
    `;
    const params = [];

    if (!scope.isUnrestricted) {
      params.push(req.user.userId || req.user.id);
      sql += ` WHERE sender_id = $1`;
    }

    params.push(limit);
    sql += ` ORDER BY created_at DESC LIMIT $${params.length};`;

    const { rows } = await pool.query(sql, params);
    return res.status(200).json({
      success: true,
      count: rows.length,
      logs: rows,
    });
  } catch (err) {
    console.error('getWhatsappLogs error:', err);
    return res.status(500).json({ success: false, error: 'Failed to load WhatsApp logs' });
  }
}

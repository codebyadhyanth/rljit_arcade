import jwt from 'jsonwebtoken';
import pool from '../config/db.js';

const JWT_SECRET =
  process.env.JWT_SECRET ||
  'rljit_arcade_jwt_super_secure_secret_key_minimum_32_characters_2026';

/**
 * Middleware to verify JWT, fetch live token_version & is_active from users,
 * and attach decoded user payload to req.user.
 */
export async function verifyJWT(req, res, next) {
  const authHeader = req.headers.authorization || req.headers.Authorization;

  if (!authHeader) {
    return res.status(401).json({
      success: false,
      error: 'Authorization header missing',
    });
  }

  const parts = authHeader.split(' ');
  const token = parts.length === 2 && /^Bearer$/i.test(parts[0]) ? parts[1] : authHeader;

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Bearer token missing from Authorization header',
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid or expired token',
    });
  }

  const userId = decoded.userId || decoded.id;
  if (!userId) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Malformed token payload',
    });
  }

  try {
    // Live database check for token version and active status
    const dbCheck = await pool.query(
      'SELECT token_version, is_active FROM users WHERE id = $1',
      [userId]
    );

    if (dbCheck.rowCount === 0) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: User account not found',
      });
    }

    const dbUser = dbCheck.rows[0];

    if (!dbUser.is_active) {
      return res.status(403).json({
        success: false,
        error: 'Account is deactivated. Please contact administration.',
      });
    }

    // Verify token version matches database (for immediate invalidation on logout/password change)
    if (
      decoded.tokenVersion !== undefined &&
      decoded.tokenVersion !== dbUser.token_version
    ) {
      return res.status(401).json({
        success: false,
        error: 'Session revoked: Token has been invalidated. Please log in again.',
      });
    }

    req.user = {
      ...decoded,
      userId,
      subRoles: Array.isArray(decoded.subRoles) ? decoded.subRoles : [],
      assignedSection: decoded.assignedSection ?? decoded.sectionCode ?? null,
      tokenVersion: dbUser.token_version,
    };

    return next();
  } catch (dbErr) {
    console.error('Error verifying token in database:', dbErr.message);
    return res.status(500).json({
      success: false,
      error: 'Authentication verification service error',
    });
  }
}

/**
 * Middleware requiring SUPER_ADMIN admin_tier
 */
export function requireSuperAdmin(req, res, next) {
  if (!req.user || req.user.adminTier !== 'SUPER_ADMIN') {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Super Admin access required',
    });
  }
  return next();
}

/**
 * Middleware requiring HOD authority (HOD_ADMIN tier or 'HOD' in subRoles, or Super Admin override)
 */
export function requireHOD(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const isHod =
    req.user.adminTier === 'SUPER_ADMIN' ||
    req.user.adminTier === 'HOD_ADMIN' ||
    (Array.isArray(req.user.subRoles) && req.user.subRoles.includes('HOD'));

  if (!isHod) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: HOD or Principal privileges required',
    });
  }
  return next();
}

/**
 * Middleware requiring Faculty role (or Super Admin override)
 */
export function requireFaculty(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const isFaculty =
    req.user.baseRole === 'FACULTY' || req.user.adminTier === 'SUPER_ADMIN';

  if (!isFaculty) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Faculty privileges required',
    });
  }
  return next();
}

/**
 * Middleware requiring Faculty, HOD (HOD_ADMIN / 'HOD' subRole), or Super Admin authority
 */
export function requireFacultyOrHOD(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const isAllowed =
    req.user.adminTier === 'SUPER_ADMIN' ||
    req.user.adminTier === 'HOD_ADMIN' ||
    req.user.baseRole === 'FACULTY' ||
    (Array.isArray(req.user.subRoles) && req.user.subRoles.includes('HOD'));

  if (!isAllowed) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Faculty or HOD privileges required',
    });
  }
  return next();
}

/**
 * Middleware requiring Admission Admin sectionCode 'ADM' (or Super Admin)
 */
export function requireAdmissionAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const isAdm =
    req.user.adminTier === 'SUPER_ADMIN' ||
    (req.user.baseRole === 'ADMIN' && req.user.sectionCode === 'ADM');

  if (!isAdm) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Admission Section Admin privileges required',
    });
  }
  return next();
}

/**
 * Middleware requiring Finance/Accounts Admin sectionCode 'ACC' (or Super Admin)
 */
export function requireFinanceAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const isAcc =
    req.user.adminTier === 'SUPER_ADMIN' ||
    (req.user.baseRole === 'ADMIN' && req.user.sectionCode === 'ACC');

  if (!isAcc) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Finance & Accounts Admin privileges required',
    });
  }
  return next();
}

/**
 * Middleware requiring Principal authority (SUPER_ADMIN, subRoles includes 'PRINCIPAL', or sectionCode 'PRN')
 */
export function requirePrincipal(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const isPrincipal =
    req.user.adminTier === 'SUPER_ADMIN' ||
    (Array.isArray(req.user.subRoles) && req.user.subRoles.includes('PRINCIPAL')) ||
    req.user.sectionCode === 'PRN' ||
    req.user.sectionCode === 'PRINCIPAL';

  if (!isPrincipal) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Principal privileges required',
    });
  }
  return next();
}

/**
 * Middleware allowing STUDENT, FACULTY, or SUPER_ADMIN to initiate venue bookings
 */
export function requireBookingInitiator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const isAllowed =
    req.user.baseRole === 'STUDENT' ||
    req.user.baseRole === 'FACULTY' ||
    req.user.adminTier === 'SUPER_ADMIN';

  if (!isAllowed) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Only Students and Faculty can initiate venue bookings',
    });
  }
  return next();
}

function requireSectionRole(sectionCode, errorMessage, subRoleAlias = null) {
  return function sectionRoleMiddleware(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const hasAccess =
      req.user.adminTier === 'SUPER_ADMIN' ||
      req.user.sectionCode === sectionCode ||
      (subRoleAlias &&
        Array.isArray(req.user.subRoles) &&
        req.user.subRoles.includes(subRoleAlias));

    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        error: errorMessage,
      });
    }
    return next();
  };
}

/**
 * Middleware requiring Management authority (SUPER_ADMIN, sectionCode 'MGT', or 'MANAGEMENT' subRole)
 */
export const requireManagement = requireSectionRole(
  'MGT',
  'Forbidden: Management privileges required',
  'MANAGEMENT'
);

/**
 * Middleware requiring Placement Admin authority (SUPER_ADMIN or sectionCode 'PLC')
 */
export const requirePlacementAdmin = requireSectionRole(
  'PLC',
  'Forbidden: Placement Cell Admin privileges required'
);

/**
 * Middleware requiring Exam Section Admin authority (SUPER_ADMIN or sectionCode 'EXM')
 */
export const requireExamAdmin = requireSectionRole(
  'EXM',
  'Forbidden: Exam Section Admin privileges required'
);

export default {
  verifyJWT,
  requireSuperAdmin,
  requireHOD,
  requireFaculty,
  requireFacultyOrHOD,
  requireAdmissionAdmin,
  requireFinanceAdmin,
  requirePrincipal,
  requireBookingInitiator,
  requireManagement,
  requirePlacementAdmin,
  requireExamAdmin,
};


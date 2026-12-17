import { Router } from 'express';
import {
  getWhatsappTemplates,
  getWhatsappRecipients,
  prepareWhatsappMessage,
  prepareBulkWhatsappMessages,
  getWhatsappLogs,
  isWhatsappAuthorized,
} from '../controllers/whatsapp.controller.js';
import { verifyJWT } from '../middlewares/auth.middleware.js';

const router = Router();

function requireWhatsappAccess(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
  if (!isWhatsappAuthorized(req.user)) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: WhatsApp messaging is restricted to Faculty, HOD, and Admin accounts',
    });
  }
  return next();
}

router.get('/whatsapp/templates', verifyJWT, requireWhatsappAccess, getWhatsappTemplates);
router.get('/whatsapp/recipients', verifyJWT, requireWhatsappAccess, getWhatsappRecipients);
router.post('/whatsapp/prepare', verifyJWT, requireWhatsappAccess, prepareWhatsappMessage);
router.post('/whatsapp/prepare-bulk', verifyJWT, requireWhatsappAccess, prepareBulkWhatsappMessages);
router.get('/whatsapp/logs', verifyJWT, requireWhatsappAccess, getWhatsappLogs);

export default router;

import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase client config (public projectId & firestoreDatabaseId only; zero secrets)
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId?: string;
};

// Initialize Firebase Admin strictly with projectId (verifyIdToken requires no IAM role)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const FIRESTORE_DB_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const SUPER_ADMIN_EMAILS = new Set(['admin@librarypro.com']);

// AES-256-GCM encryption for central WhatsApp credentials held strictly in server memory
const rawEncKey = process.env.WHATSAPP_CREDENTIALS_ENCRYPTION_KEY?.trim();
const ENCRYPTION_KEY: Buffer = rawEncKey
  ? crypto.createHash('sha256').update(rawEncKey).digest()
  : crypto.randomBytes(32);

interface EncryptedSecret {
  iv: string;
  authTag: string;
  ciphertext: string;
}

interface StoredWhatsAppCredential {
  phoneNumberId: string;
  wabaId: string;
  apiVersion: string;
  accessTokenEnc: EncryptedSecret;
  updatedAt: string;
  updatedByUid: string;
  lastVerifiedAt?: string;
  connectionStatus: 'configured' | 'connected' | 'error';
  lastError?: string;
  verifiedDisplayName?: string;
  verifiedPhoneNumber?: string;
  qualityRating?: string;
}

interface RecentErrorEntry {
  id: string;
  libraryId: string;
  eventType: string;
  error: string;
  httpStatus?: number;
  createdAt: string;
}

// Single centralized platform credential (Super Admin managed only)
let centralCredential: StoredWhatsAppCredential | null = null;
const recentErrors: RecentErrorEntry[] = [];
const MAX_RECENT_ERRORS = 100;

function recordBackendError(libraryId: string, eventType: string, error: string, httpStatus?: number) {
  recentErrors.unshift({
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    libraryId,
    eventType,
    error: String(error || 'Unknown error').slice(0, 300),
    httpStatus,
    createdAt: new Date().toISOString(),
  });
  if (recentErrors.length > MAX_RECENT_ERRORS) {
    recentErrors.length = MAX_RECENT_ERRORS;
  }
}

function encryptSecret(plaintext: string): EncryptedSecret {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

function decryptSecret(secret: EncryptedSecret): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    ENCRYPTION_KEY,
    Buffer.from(secret.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(secret.authTag, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(secret.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

function isValidLibraryId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

function isValidDocId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,150}$/.test(val);
}

function isValidApiVersion(val: unknown): string {
  if (typeof val === 'string' && /^v\d{1,2}\.\d{1,2}$/.test(val.trim())) {
    return val.trim();
  }
  const envVer = process.env.WHATSAPP_API_VERSION?.trim();
  if (envVer && /^v\d{1,2}\.\d{1,2}$/.test(envVer)) {
    return envVer;
  }
  return 'v21.0';
}

function normalizePhoneE164Digits(raw: unknown, countryCode?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let digits = raw.replace(/\D/g, '');
  const ccDigits = typeof countryCode === 'string' ? countryCode.replace(/\D/g, '') : '';

  if (ccDigits && digits.length <= 11) {
    if (ccDigits === '91' && digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    if (!digits.startsWith(ccDigits)) {
      digits = `${ccDigits}${digits}`;
    }
  } else if (digits.length === 10) {
    digits = `91${digits}`;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = `91${digits.slice(1)}`;
  }

  if (digits.length >= 8 && digits.length <= 15) return digits;
  return null;
}

function maskTail(val: string, keep: number = 4): string {
  if (!val) return '';
  if (val.length <= keep) return '*'.repeat(val.length);
  return `${'*'.repeat(Math.min(8, val.length - keep))}${val.slice(-keep)}`;
}

interface AuthedUser {
  uid: string;
  email: string;
  idToken: string;
  isSuperAdmin: boolean;
}

interface AuthedRequest extends Request {
  authUser?: AuthedUser;
}

async function fetchFirestoreDocAsCaller(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<Record<string, any> | null> {
  const safePath = `${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/${safePath}`;

  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  if (resp.status === 404 || resp.status === 403) return null;
  if (!resp.ok) return null;
  const data = (await resp.json()) as { fields?: Record<string, any> };
  return data.fields || null;
}

function getStringField(fields: Record<string, any> | null, key: string): string {
  const v = fields?.[key];
  if (!v) return '';
  return typeof v.stringValue === 'string' ? v.stringValue : '';
}

function getBoolField(fields: Record<string, any> | null, key: string): boolean | undefined {
  const v = fields?.[key];
  if (!v || typeof v.booleanValue !== 'boolean') return undefined;
  return v.booleanValue;
}

function getNumberField(fields: Record<string, any> | null, key: string): number | undefined {
  const v = fields?.[key];
  if (!v) return undefined;
  if (typeof v.integerValue === 'string') return Number(v.integerValue);
  if (typeof v.doubleValue === 'number') return v.doubleValue;
  return undefined;
}

async function isVerifiedSuperAdmin(user: AuthedUser): Promise<boolean> {
  if (user.isSuperAdmin) return true;
  const superAdminDoc = await fetchFirestoreDocAsCaller('super_admins', user.uid, user.idToken);
  return Boolean(superAdminDoc);
}

async function verifyLibraryRole(
  user: AuthedUser,
  libraryId: string,
  requireOwnerOrAdmin: boolean
): Promise<boolean> {
  if (await isVerifiedSuperAdmin(user)) return true;
  if (!isValidLibraryId(libraryId)) return false;

  const libDoc = await fetchFirestoreDocAsCaller('libraries', libraryId, user.idToken);
  if (!libDoc) return false;

  const ownerUid = getStringField(libDoc, 'ownerUid');
  const ownerEmail = getStringField(libDoc, 'ownerEmail').toLowerCase();
  if (ownerUid === user.uid || (user.email && ownerEmail === user.email)) {
    return true;
  }

  const userDoc = await fetchFirestoreDocAsCaller('users', user.uid, user.idToken);
  if (!userDoc) return false;

  const userLibId = getStringField(userDoc, 'libraryId');
  const userRole = getStringField(userDoc, 'role');
  const userStatus = getStringField(userDoc, 'status');

  if (userLibId !== libraryId || userStatus === 'inactive') return false;
  if (requireOwnerOrAdmin) {
    return userRole === 'OWNER' || userRole === 'SUPER_ADMIN';
  }
  return userRole === 'OWNER' || userRole === 'LIBRARIAN' || userRole === 'ASSISTANT';
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication token required.' });
      return;
    }
    const idToken = header.slice('Bearer '.length).trim();
    if (!idToken) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email || '').toLowerCase();
    req.authUser = {
      uid: decoded.uid,
      email,
      idToken,
      isSuperAdmin: SUPER_ADMIN_EMAILS.has(email),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
}

async function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const ok = await isVerifiedSuperAdmin(req.authUser);
  if (!ok) {
    res.status(403).json({ error: 'Super Admin privileges required.' });
    return;
  }
  next();
}

function getEffectiveCentralCredential(): {
  source: 'super_admin' | 'env' | 'none';
  phoneNumberId?: string;
  wabaId?: string;
  apiVersion: string;
  accessToken?: string;
  meta?: StoredWhatsAppCredential;
} {
  if (centralCredential) {
    return {
      source: 'super_admin',
      phoneNumberId: centralCredential.phoneNumberId,
      wabaId: centralCredential.wabaId,
      apiVersion: centralCredential.apiVersion,
      accessToken: decryptSecret(centralCredential.accessTokenEnc),
      meta: centralCredential,
    };
  }

  const envPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const envWabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() || '';
  const envToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const envVersion = isValidApiVersion(process.env.WHATSAPP_API_VERSION);

  if (envPhoneId && envToken) {
    return {
      source: 'env',
      phoneNumberId: envPhoneId,
      wabaId: envWabaId,
      apiVersion: envVersion,
      accessToken: envToken,
    };
  }

  return {
    source: 'none',
    apiVersion: envVersion,
  };
}

function buildSuperAdminStatusPayload() {
  const eff = getEffectiveCentralCredential();
  if (eff.source === 'none') {
    return {
      configured: false,
      source: 'none' as const,
      phoneNumberIdMasked: '',
      wabaIdMasked: '',
      apiVersion: eff.apiVersion,
      connectionStatus: 'not_configured' as const,
      volatileNotice: false,
      recentErrorCount: recentErrors.length,
    };
  }
  return {
    configured: true,
    source: eff.source,
    phoneNumberIdMasked: maskTail(eff.phoneNumberId || '', 4),
    wabaIdMasked: maskTail(eff.wabaId || '', 4),
    apiVersion: eff.apiVersion,
    connectionStatus: eff.meta?.connectionStatus || 'configured',
    lastVerifiedAt: eff.meta?.lastVerifiedAt,
    lastError: eff.meta?.lastError,
    verifiedDisplayName: eff.meta?.verifiedDisplayName,
    verifiedPhoneNumber: eff.meta?.verifiedPhoneNumber,
    qualityRating: eff.meta?.qualityRating,
    updatedAt: eff.meta?.updatedAt,
    volatileNotice: eff.source === 'super_admin',
    recentErrorCount: recentErrors.length,
  };
}

// Fetch helper with exponential backoff retry for transient 429/5xx/network failures
async function fetchMetaWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 2
): Promise<{ resp: globalThis.Response; json: any; attempts: number }> {
  let attempt = 0;
  let lastErr: any;

  while (attempt <= maxRetries) {
    attempt += 1;
    try {
      const resp = await fetch(url, options);
      const json = (await resp.json().catch(() => ({}))) as any;
      if (resp.ok) {
        return { resp, json, attempts: attempt };
      }
      // Retry only on rate limit (429) or transient server errors (5xx)
      if ((resp.status === 429 || resp.status >= 500) && attempt <= maxRetries) {
        const delayMs = 400 * Math.pow(2, attempt - 1);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      return { resp, json, attempts: attempt };
    } catch (err) {
      lastErr = err;
      if (attempt <= maxRetries) {
        const delayMs = 400 * Math.pow(2, attempt - 1);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr || new Error('Meta API request failed after retries.');
}

async function countMonthlySentLogsForLibrary(libraryId: string, idToken: string): Promise<number> {
  const monthPrefix = new Date().toISOString().slice(0, 7); // YYYY-MM
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents:runQuery`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'whatsapp_logs' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'libraryId' },
                  op: 'EQUAL',
                  value: { stringValue: libraryId },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'sent' },
                },
              },
            ],
          },
        },
        select: {
          fields: [{ fieldPath: 'createdAt' }],
        },
      },
    }),
  });

  if (!resp.ok) return 0;
  const rows = (await resp.json().catch(() => [])) as Array<{ document?: { fields?: Record<string, any> } }>;
  let count = 0;
  for (const row of rows) {
    const createdAt = getStringField(row.document?.fields || null, 'createdAt');
    if (createdAt.startsWith(monthPrefix)) {
      count += 1;
    }
  }
  return count;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'librarypro-api' });
  });

  // =========================================================================
  // SUPER ADMIN CENTRAL WHATSAPP API ENDPOINTS (Zero exposure to Owners)
  // =========================================================================

  app.get('/api/super-admin/whatsapp/status', requireAuth, requireSuperAdmin, (_req: AuthedRequest, res: Response) => {
    res.json(buildSuperAdminStatusPayload());
  });

  app.get('/api/super-admin/whatsapp/errors', requireAuth, requireSuperAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ errors: recentErrors });
  });

  app.post('/api/super-admin/whatsapp/config', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const { phoneNumberId, wabaId, accessToken, apiVersion, clear } = req.body || {};

    if (clear === true) {
      centralCredential = null;
      res.json({ success: true, status: buildSuperAdminStatusPayload() });
      return;
    }

    const cleanPhoneId = typeof phoneNumberId === 'string' ? phoneNumberId.trim() : '';
    const cleanWabaId = typeof wabaId === 'string' ? wabaId.trim() : '';
    const cleanToken = typeof accessToken === 'string' ? accessToken.trim() : '';
    const cleanVersion = isValidApiVersion(apiVersion);

    if (!/^\d{5,30}$/.test(cleanPhoneId)) {
      res.status(400).json({ error: 'Phone Number ID must be a valid numeric Meta ID.' });
      return;
    }
    if (cleanWabaId && !/^\d{5,30}$/.test(cleanWabaId)) {
      res.status(400).json({ error: 'WhatsApp Business Account ID must be a valid numeric Meta ID.' });
      return;
    }
    if (cleanToken.length < 20) {
      res.status(400).json({ error: 'Please enter a valid Meta WhatsApp Cloud API permanent access token.' });
      return;
    }

    centralCredential = {
      phoneNumberId: cleanPhoneId,
      wabaId: cleanWabaId,
      apiVersion: cleanVersion,
      accessTokenEnc: encryptSecret(cleanToken),
      updatedAt: new Date().toISOString(),
      updatedByUid: req.authUser!.uid,
      connectionStatus: 'configured',
    };

    res.json({
      success: true,
      message: 'Central WhatsApp Business Cloud API credentials encrypted in server memory (never exposed to libraries or Firestore).',
      status: buildSuperAdminStatusPayload(),
    });
  });

  app.post('/api/super-admin/whatsapp/test', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res: Response) => {
    const { recipientPhone, countryCode, testMessage } = req.body || {};
    const eff = getEffectiveCentralCredential();

    if (eff.source === 'none' || !eff.phoneNumberId || !eff.accessToken) {
      res.status(412).json({
        success: false,
        error: 'Central WhatsApp Business Cloud API is not configured yet. Enter Phone Number ID, WABA ID, and Access Token first.',
        status: buildSuperAdminStatusPayload(),
      });
      return;
    }

    try {
      const verifyUrl = `https://graph.facebook.com/${encodeURIComponent(
        eff.apiVersion
      )}/${encodeURIComponent(eff.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`;

      const { resp: verifyResp, json: verifyJson } = await fetchMetaWithRetry(
        verifyUrl,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${eff.accessToken}` },
        },
        1
      );

      if (!verifyResp.ok) {
        const metaErr =
          verifyJson?.error?.message || `Meta Graph API returned HTTP ${verifyResp.status}`;
        if (eff.meta) {
          eff.meta.connectionStatus = 'error';
          eff.meta.lastError = metaErr;
          eff.meta.lastVerifiedAt = new Date().toISOString();
        }
        recordBackendError('platform_central', 'connection_test', metaErr, verifyResp.status);
        res.status(502).json({
          success: false,
          error: metaErr,
          status: buildSuperAdminStatusPayload(),
        });
        return;
      }

      if (eff.meta) {
        eff.meta.connectionStatus = 'connected';
        eff.meta.lastError = undefined;
        eff.meta.lastVerifiedAt = new Date().toISOString();
        eff.meta.verifiedDisplayName = verifyJson?.verified_name || '';
        eff.meta.verifiedPhoneNumber = verifyJson?.display_phone_number || '';
        eff.meta.qualityRating = verifyJson?.quality_rating || '';
      }

      let messageId: string | undefined;
      let messageSent = false;
      let sendError: string | undefined;

      if (recipientPhone) {
        const normalizedTo = normalizePhoneE164Digits(recipientPhone, countryCode || '+91');
        if (!normalizedTo) {
          sendError = 'Invalid test recipient mobile number.';
        } else {
          const msgUrl = `https://graph.facebook.com/${encodeURIComponent(
            eff.apiVersion
          )}/${encodeURIComponent(eff.phoneNumberId)}/messages`;
          const { resp: sendResp, json: sendJson } = await fetchMetaWithRetry(
            msgUrl,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${eff.accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: normalizedTo,
                type: 'text',
                text: {
                  preview_url: false,
                  body:
                    typeof testMessage === 'string' && testMessage.trim()
                      ? testMessage.trim().slice(0, 1000)
                      : 'LibraryPro Centralized WhatsApp Cloud API test message succeeded.',
                },
              }),
            },
            1
          );
          if (!sendResp.ok) {
            const errMsg =
              sendJson?.error?.message || `Failed to send test message (HTTP ${sendResp.status}).`;
            sendError = errMsg;
            recordBackendError('platform_central', 'test_message', errMsg, sendResp.status);
          } else {
            messageSent = true;
            messageId = sendJson?.messages?.[0]?.id;
          }
        }
      }

      res.json({
        success: !sendError,
        verified: true,
        messageSent,
        messageId,
        error: sendError,
        account: {
          verifiedName: verifyJson?.verified_name || '',
          displayPhoneNumber: verifyJson?.display_phone_number || '',
          qualityRating: verifyJson?.quality_rating || '',
        },
        status: buildSuperAdminStatusPayload(),
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to reach Meta WhatsApp Graph API.';
      if (eff.meta) {
        eff.meta.connectionStatus = 'error';
        eff.meta.lastError = msg;
        eff.meta.lastVerifiedAt = new Date().toISOString();
      }
      recordBackendError('platform_central', 'connection_test', msg);
      res.status(502).json({
        success: false,
        error: msg,
        status: buildSuperAdminStatusPayload(),
      });
    }
  });

  // =========================================================================
  // LIBRARY OWNER / STAFF ZERO-SETUP ENDPOINTS (ZERO technical credentials!)
  // =========================================================================

  app.get('/api/whatsapp/service-status', requireAuth, async (req: AuthedRequest, res: Response) => {
    const libraryId = req.query.libraryId;
    if (!isValidLibraryId(libraryId)) {
      res.status(400).json({ error: 'Valid libraryId is required.' });
      return;
    }
    const allowed = await verifyLibraryRole(req.authUser!, libraryId, false);
    if (!allowed) {
      res.status(403).json({ error: 'You do not have access to this library.' });
      return;
    }

    const eff = getEffectiveCentralCredential();
    const limitDoc = await fetchFirestoreDocAsCaller(
      'whatsapp_library_limits',
      libraryId,
      req.authUser!.idToken
    );
    const libraryEnabled = getBoolField(limitDoc, 'enabled') ?? true;
    const monthlyLimit = getNumberField(limitDoc, 'monthlyLimit') ?? 0; // 0 = unlimited
    const usedThisMonth = await countMonthlySentLogsForLibrary(libraryId, req.authUser!.idToken);

    const centralReady = eff.source !== 'none';
    const serviceAvailable = centralReady && libraryEnabled;

    res.json({
      serviceAvailable,
      centralConfigured: centralReady,
      libraryEnabled,
      statusLabel: !centralReady
        ? 'setup_pending'
        : !libraryEnabled
        ? 'paused_by_admin'
        : 'ready',
      monthlyLimit,
      usedThisMonth,
      remainingThisMonth: monthlyLimit > 0 ? Math.max(0, monthlyLimit - usedThisMonth) : null,
      checkedAt: new Date().toISOString(),
    });
  });

  // Centralized Send Route — strictly enforces Consent, Library Isolation, Limits & Retries
  app.post('/api/whatsapp/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    const {
      libraryId,
      studentId,
      to,
      countryCode,
      eventType,
      mode,
      templateName,
      languageCode,
      bodyParameters,
      messageText,
    } = req.body || {};

    if (!isValidLibraryId(libraryId)) {
      res.status(400).json({ success: false, error: 'Valid libraryId is required.' });
      return;
    }
    const allowed = await verifyLibraryRole(req.authUser!, libraryId, false);
    if (!allowed) {
      res.status(403).json({ success: false, error: 'You do not have permission to send messages for this library.' });
      return;
    }

    // 1. Verify Central API is configured by Super Admin (NEVER fake success!)
    const eff = getEffectiveCentralCredential();
    if (eff.source === 'none' || !eff.phoneNumberId || !eff.accessToken) {
      res.status(503).json({
        success: false,
        code: 'CENTRAL_API_NOT_CONFIGURED',
        error: 'WhatsApp service is currently unavailable. Platform setup is pending.',
      });
      return;
    }

    // 2. Verify Per-Library Admin Limit & Enablement
    const limitDoc = await fetchFirestoreDocAsCaller(
      'whatsapp_library_limits',
      libraryId,
      req.authUser!.idToken
    );
    const libAllowed = getBoolField(limitDoc, 'enabled') ?? true;
    if (!libAllowed) {
      res.status(403).json({
        success: false,
        code: 'LIBRARY_WHATSAPP_PAUSED',
        error: 'WhatsApp messaging is currently paused for your library.',
      });
      return;
    }
    const monthlyLimit = getNumberField(limitDoc, 'monthlyLimit') ?? 0;
    if (monthlyLimit > 0) {
      const used = await countMonthlySentLogsForLibrary(libraryId, req.authUser!.idToken);
      if (used >= monthlyLimit) {
        res.status(429).json({
          success: false,
          code: 'MONTHLY_LIMIT_REACHED',
          error: `Monthly WhatsApp message limit (${monthlyLimit}) reached for this library.`,
        });
        return;
      }
    }

    // 3. Enforce Registered Library Name & Student Consent Server-Side!
    const libDoc = await fetchFirestoreDocAsCaller('libraries', libraryId, req.authUser!.idToken);
    const registeredLibraryName = getStringField(libDoc, 'name') || 'Library';

    let finalToRaw = to;
    let finalCountryCode = countryCode || '+91';

    if (studentId) {
      if (!isValidDocId(studentId)) {
        res.status(400).json({ success: false, error: 'Invalid studentId.' });
        return;
      }
      const studentDoc = await fetchFirestoreDocAsCaller('rr_students', studentId, req.authUser!.idToken);
      if (!studentDoc) {
        res.status(404).json({ success: false, error: 'Student record not found.' });
        return;
      }
      const stuLibId = getStringField(studentDoc, 'libraryId');
      if (stuLibId !== libraryId) {
        res.status(403).json({ success: false, error: 'Student does not belong to this library.' });
        return;
      }
      const consentBool = getBoolField(studentDoc, 'whatsappConsent');
      const consentStatus = getStringField(studentDoc, 'whatsappConsentStatus');
      if (consentBool !== true || consentStatus === 'withdrawn') {
        res.status(403).json({
          success: false,
          code: 'CONSENT_REQUIRED',
          error: 'Skipped: student has not given active WhatsApp notification consent.',
        });
        return;
      }
      // Always reuse student profile mobile number when studentId is provided
      const savedMobile = getStringField(studentDoc, 'mobile');
      const savedCC = getStringField(studentDoc, 'countryCode') || '+91';
      if (savedMobile) {
        finalToRaw = savedMobile;
        finalCountryCode = savedCC;
      }
    } else {
      res.status(400).json({
        success: false,
        code: 'CONSENT_REQUIRED',
        error: 'A valid student profile with WhatsApp consent is required to send notifications.',
      });
      return;
    }

    const normalizedTo = normalizePhoneE164Digits(finalToRaw, finalCountryCode);
    if (!normalizedTo) {
      res.status(400).json({ success: false, error: 'Student mobile number is invalid.' });
      return;
    }

    // 4. Construct Official Meta WhatsApp Cloud API Payload
    const safeEvent = typeof eventType === 'string' ? eventType.slice(0, 60) : 'notification';
    let payload: Record<string, any>;

    if (mode === 'template' && typeof templateName === 'string' && templateName.trim()) {
      const safeLang =
        typeof languageCode === 'string' && /^[a-z]{2}(_[A-Z]{2})?$/.test(languageCode.trim())
          ? languageCode.trim()
          : 'en';
      const params = Array.isArray(bodyParameters)
        ? bodyParameters.slice(0, 10).map((p) => ({
            type: 'text',
            text: String(p ?? '').slice(0, 200),
          }))
        : [];
      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedTo,
        type: 'template',
        template: {
          name: templateName.trim(),
          language: { code: safeLang },
          ...(params.length > 0
            ? { components: [{ type: 'body', parameters: params }] }
            : {}),
        },
      };
    } else if (typeof messageText === 'string' && messageText.trim()) {
      const rawBody = messageText.trim();
      const bodyWithLibrary = rawBody.toLowerCase().includes(registeredLibraryName.toLowerCase())
        ? rawBody
        : `[${registeredLibraryName}] ${rawBody}`;
      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedTo,
        type: 'text',
        text: {
          preview_url: false,
          body: bodyWithLibrary.slice(0, 4096),
        },
      };
    } else {
      res.status(400).json({
        success: false,
        error: 'Provide an approved template or message text.',
      });
      return;
    }

    // 5. Send via Official Meta Graph API with retry backoff
    try {
      const msgUrl = `https://graph.facebook.com/${encodeURIComponent(
        eff.apiVersion
      )}/${encodeURIComponent(eff.phoneNumberId)}/messages`;

      const { resp, json, attempts } = await fetchMetaWithRetry(
        msgUrl,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${eff.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
        2
      );

      if (!resp.ok) {
        const metaErr = json?.error?.message || `Delivery service returned HTTP ${resp.status}.`;
        recordBackendError(libraryId, safeEvent, metaErr, resp.status);
        res.status(502).json({
          success: false,
          error: metaErr,
          retryCount: Math.max(0, attempts - 1),
        });
        return;
      }

      const metaMessageId = json?.messages?.[0]?.id || '';
      res.json({
        success: true,
        metaMessageId,
        deliveryStatus: 'sent',
        retryCount: Math.max(0, attempts - 1),
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to reach messaging delivery service.';
      recordBackendError(libraryId, safeEvent, msg);
      res.status(502).json({
        success: false,
        error: msg,
        retryCount: 2,
      });
    }
  });

  // Mount Vite middlewares in dev OR static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`LibraryPro server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LibraryPro server:', err);
  process.exit(1);
});

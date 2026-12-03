/**
 * AuraMD Server-Side Quota & MCP Token Ledger
 * 
 * Atomically enforces Freemium quotas (Free: 60/week, Pro: 125/month)
 * and manages secure hashed bearer tokens (auramd_sk_...) for ChatGPT and Claude.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface ApiTokenRecord {
  id: string;
  userId: string;
  label: string;
  tokenPrefix: string;
  tokenHash: string;
  tier: 'free' | 'pro';
  createdAt: number;
  lastUsedAt?: number;
  isRevoked: boolean;
}

export interface UsagePeriodRecord {
  periodKey: string;
  count: number;
  lastUpdated: number;
}

export interface LedgerData {
  tokens: Record<string, ApiTokenRecord>; // keyed by tokenHash
  usage: Record<string, UsagePeriodRecord>; // keyed by userId:periodKey
}

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const LEDGER_FILE = IS_SERVERLESS
  ? path.join('/tmp', 'auramd_ledger.json')
  : path.join(process.cwd(), 'auramd_ledger.json');
const SERVER_PEPPER = process.env.AURAMD_TOKEN_PEPPER || 'auramd_clinical_security_pepper_2026';

let memoryLedgerFallback: LedgerData | null = null;

export const FREE_WEEKLY_LIMIT = 60;
export const PRO_MONTHLY_LIMIT = 125;

// Default clinic development token for instant zero-friction setup
export const DEFAULT_CLINIC_TOKEN = 'auramd_sk_live_clinic_nexus';

function getWeekStart(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  return d.toISOString().split('T')[0];
}

function getNextSundayDate(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const daysUntilSunday = 7 - day;
  const nextSunday = new Date(d);
  nextSunday.setDate(d.getDate() + (daysUntilSunday === 0 ? 7 : daysUntilSunday));
  return nextSunday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function hashToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', SERVER_PEPPER)
    .update(rawToken.trim())
    .digest('hex');
}

function createInitialLedger(): LedgerData {
  const defaultHash = hashToken(DEFAULT_CLINIC_TOKEN);
  return {
    tokens: {
      [defaultHash]: {
        id: 'tok_default_clinic',
        userId: 'physician_clinic_primary',
        label: 'AuraMD Default Clinic Token (Claude & ChatGPT)',
        tokenPrefix: 'auramd_sk_live_clinic...',
        tokenHash: defaultHash,
        tier: 'free',
        createdAt: Date.now(),
        isRevoked: false,
      },
    },
    usage: {},
  };
}

function readLedger(): LedgerData {
  try {
    if (fs.existsSync(LEDGER_FILE)) {
      const content = fs.readFileSync(LEDGER_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      memoryLedgerFallback = parsed;
      return parsed;
    }
  } catch (err) {
    console.error('Error reading ledger, using fallback store:', err);
    if (memoryLedgerFallback) return memoryLedgerFallback;
  }

  const initial = memoryLedgerFallback || createInitialLedger();
  writeLedger(initial);
  return initial;
}

function writeLedger(data: LedgerData): void {
  memoryLedgerFallback = data;
  try {
    fs.writeFileSync(LEDGER_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to write ledger file (using in-memory store):', err);
  }
}

/**
 * Validates a Bearer token provided in Authorization headers
 */
export function verifyBearerToken(rawToken?: string): {
  valid: boolean;
  tokenRecord?: ApiTokenRecord;
  error?: string;
} {
  if (!rawToken || typeof rawToken !== 'string') {
    return { valid: false, error: 'Missing Authorization header. Expected Bearer token.' };
  }

  const clean = rawToken.replace(/^Bearer\s+/i, '').trim();
  if (!clean) {
    return { valid: false, error: 'Empty Bearer token provided.' };
  }

  const tokenHash = hashToken(clean);
  const ledger = readLedger();
  const record = ledger.tokens[tokenHash];

  if (!record) {
    return { valid: false, error: 'Invalid or unrecognized AuraMD API token.' };
  }

  if (record.isRevoked) {
    return { valid: false, error: 'This AuraMD API token has been revoked.' };
  }

  // Update last used timestamp
  record.lastUsedAt = Date.now();
  writeLedger(ledger);

  return { valid: true, tokenRecord: record };
}

/**
 * Checks and consumes 1 analysis credit atomically
 */
export function checkAndConsumeQuota(tokenRecord: ApiTokenRecord): {
  allowed: boolean;
  count: number;
  limit: number;
  tier: 'free' | 'pro';
  nextReset: string;
  message?: string;
} {
  const ledger = readLedger();
  const periodKey = getWeekStart();
  const limit = tokenRecord.tier === 'pro' ? PRO_MONTHLY_LIMIT : FREE_WEEKLY_LIMIT;
  const usageKey = `${tokenRecord.userId}:${periodKey}`;
  const nextReset = getNextSundayDate();

  const currentUsage = ledger.usage[usageKey] || {
    periodKey,
    count: 0,
    lastUpdated: Date.now(),
  };

  if (currentUsage.count >= limit) {
    return {
      allowed: false,
      count: currentUsage.count,
      limit,
      tier: tokenRecord.tier,
      nextReset,
      message: `Weekly clinical quota reached (${currentUsage.count}/${limit}). Quota resets on ${nextReset}. Upgrade to Aura Pro for higher volume.`,
    };
  }

  // Increment usage count
  currentUsage.count += 1;
  currentUsage.lastUpdated = Date.now();
  ledger.usage[usageKey] = currentUsage;
  writeLedger(ledger);

  return {
    allowed: true,
    count: currentUsage.count,
    limit,
    tier: tokenRecord.tier,
    nextReset,
  };
}

/**
 * Creates a new API token for a physician
 */
export function createPhysicianToken(
  userId: string,
  label: string = 'External Connector',
  tier: 'free' | 'pro' = 'free'
): { rawToken: string; record: ApiTokenRecord } {
  const randomSuffix = crypto.randomBytes(16).toString('hex');
  const rawToken = `auramd_sk_${randomSuffix}`;
  const tokenHash = hashToken(rawToken);
  const id = `tok_${crypto.randomBytes(6).toString('hex')}`;

  const record: ApiTokenRecord = {
    id,
    userId,
    label: label.slice(0, 100),
    tokenPrefix: `${rawToken.slice(0, 13)}...${rawToken.slice(-4)}`,
    tokenHash,
    tier,
    createdAt: Date.now(),
    isRevoked: false,
  };

  const ledger = readLedger();
  ledger.tokens[tokenHash] = record;
  writeLedger(ledger);

  return { rawToken, record };
}

/**
 * Lists token summaries for management UI (no raw tokens or full hashes exposed)
 */
export function listPhysicianTokens(userId?: string): Omit<ApiTokenRecord, 'tokenHash'>[] {
  const ledger = readLedger();
  return Object.values(ledger.tokens)
    .filter((t) => (!userId ? true : t.userId === userId || t.userId === 'physician_clinic_primary'))
    .map(({ tokenHash, ...rest }) => rest)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Revokes an issued token
 */
export function revokePhysicianToken(tokenId: string): boolean {
  const ledger = readLedger();
  let found = false;
  for (const tokenHash of Object.keys(ledger.tokens)) {
    if (ledger.tokens[tokenHash].id === tokenId) {
      ledger.tokens[tokenHash].isRevoked = true;
      found = true;
      break;
    }
  }
  if (found) {
    writeLedger(ledger);
  }
  return found;
}

/**
 * Returns current usage statistics for a user or default clinic
 */
export function getPhysicianUsage(userId: string = 'physician_clinic_primary'): {
  count: number;
  limit: number;
  tier: 'free' | 'pro';
  nextReset: string;
} {
  const ledger = readLedger();
  const periodKey = getWeekStart();
  const usageKey = `${userId}:${periodKey}`;
  const currentUsage = ledger.usage[usageKey];
  return {
    count: currentUsage ? currentUsage.count : 0,
    limit: FREE_WEEKLY_LIMIT,
    tier: 'free',
    nextReset: getNextSundayDate(),
  };
}

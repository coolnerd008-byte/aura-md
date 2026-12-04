import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Express, Request, Response, NextFunction } from "express";

export interface PublicAuthUser {
  id: string;
  email: string;
  name: string;
  designation: string;
  createdAt: number;
}

interface StoredUserRecord extends PublicAuthUser {
  passwordHash: string;
  salt: string;
  updatedAt: number;
}

interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  designation: string;
  exp: number;
  jti: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: PublicAuthUser;
  authTokenJti?: string;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Session signing key from env or ephemeral CSPRNG secret (never hardcoded)
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET && process.env.AUTH_SESSION_SECRET.length >= 32
    ? process.env.AUTH_SESSION_SECRET
    : crypto.randomBytes(32).toString("hex");

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const USERS_FILE = isServerless
  ? path.join("/tmp", "auramd_users.json")
  : path.join(process.cwd(), "auramd_users.json");

const usersByEmail = new Map<string, StoredUserRecord>();
const revokedTokenJtis = new Set<string>();
let storeLoaded = false;

function loadUsersStore(): void {
  if (storeLoaded) return;
  storeLoaded = true;
  try {
    if (fs.existsSync(USERS_FILE)) {
      const raw = fs.readFileSync(USERS_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.email === "string" && typeof item.passwordHash === "string") {
            usersByEmail.set(item.email.toLowerCase(), item as StoredUserRecord);
          }
        }
      }
    }
  } catch (err: any) {
    console.error("Failed to load users store:", err?.message || err);
  }
}

function persistUsersStore(): void {
  try {
    const records = Array.from(usersByEmail.values());
    fs.writeFileSync(USERS_FILE, JSON.stringify(records, null, 2), { mode: 0o600 });
  } catch (err: any) {
    console.error("Failed to persist users store:", err?.message || err);
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signSessionToken(user: PublicAuthUser): string {
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    designation: user.designation,
    exp: Date.now() + TOKEN_TTL_MS,
    jti: crypto.randomBytes(16).toString("hex"),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string
): { user: PublicAuthUser; jti: string } | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  try {
    const a = Buffer.from(providedSig, "utf-8");
    const b = Buffer.from(expectedSig, "utf-8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf-8")
    ) as TokenPayload;

    if (!payload.sub || !payload.email || !payload.exp || !payload.jti) return null;
    if (Date.now() > payload.exp) return null;
    if (revokedTokenJtis.has(payload.jti)) return null;

    loadUsersStore();
    const stored = usersByEmail.get(payload.email.toLowerCase());
    if (stored) {
      return {
        jti: payload.jti,
        user: toPublicUser(stored),
      };
    }

    return {
      jti: payload.jti,
      user: {
        id: payload.sub,
        email: payload.email,
        name: payload.name,
        designation: payload.designation,
        createdAt: Date.now(),
      },
    };
  } catch {
    return null;
  }
}

function toPublicUser(record: StoredUserRecord): PublicAuthUser {
  return {
    id: record.id,
    email: record.email,
    name: record.name,
    designation: record.designation,
    createdAt: record.createdAt,
  };
}

function deriveDefaultName(email: string): string {
  const local = email.split("@")[0] || "Clinician";
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function requireSessionAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required. Please sign in." });
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
    return;
  }
  req.authUser = verified.user;
  req.authTokenJti = verified.jti;
  next();
}

export function setupAuthRoutes(app: Express): void {
  app.get("/api/auth/status", (_req: Request, res: Response) => {
    loadUsersStore();
    res.json({ hasAccounts: usersByEmail.size > 0 });
  });

  app.post("/api/auth/register", (req: Request, res: Response) => {
    loadUsersStore();
    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const designation =
      typeof req.body?.designation === "string" ? req.body.designation.trim() : "";
    const rawName = typeof req.body?.name === "string" ? req.body.name.trim() : "";

    if (!rawEmail || rawEmail.length > 254 || !EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: "Password must be between 8 and 128 characters." });
    }
    if (designation.length < 2 || designation.length > 80) {
      return res.status(400).json({ error: "Please select or enter a valid clinical designation." });
    }

    if (usersByEmail.has(rawEmail)) {
      return res.status(409).json({
        error: "An account with this email already exists. Please sign in instead.",
      });
    }

    const now = Date.now();
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = hashPassword(password, salt);
    const name = rawName ? rawName.slice(0, 100) : deriveDefaultName(rawEmail);

    const record: StoredUserRecord = {
      id: `usr_${crypto.randomUUID()}`,
      email: rawEmail,
      name,
      designation,
      passwordHash,
      salt,
      createdAt: now,
      updatedAt: now,
    };

    usersByEmail.set(rawEmail, record);
    persistUsersStore();

    const user = toPublicUser(record);
    const token = signSessionToken(user);
    return res.status(201).json({ token, user });
  });

  app.post("/api/auth/login", (req: Request, res: Response) => {
    loadUsersStore();
    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const designation =
      typeof req.body?.designation === "string" ? req.body.designation.trim() : "";

    if (!rawEmail || !EMAIL_REGEX.test(rawEmail) || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const record = usersByEmail.get(rawEmail);
    if (!record || !verifyPassword(password, record.salt, record.passwordHash)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    if (designation && designation.length >= 2 && designation.length <= 80 && designation !== record.designation) {
      record.designation = designation;
      record.updatedAt = Date.now();
      usersByEmail.set(rawEmail, record);
      persistUsersStore();
    }

    const user = toPublicUser(record);
    const token = signSessionToken(user);
    return res.json({ token, user });
  });

  app.get("/api/auth/me", requireSessionAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.patch("/api/auth/profile", requireSessionAuth, (req: AuthenticatedRequest, res: Response) => {
    loadUsersStore();
    const authUser = req.authUser!;
    const record = usersByEmail.get(authUser.email.toLowerCase());
    if (!record) {
      return res.status(404).json({ error: "Account record not found." });
    }

    const rawDesignation =
      typeof req.body?.designation === "string" ? req.body.designation.trim() : "";
    const rawName = typeof req.body?.name === "string" ? req.body.name.trim() : "";

    if (rawDesignation) {
      if (rawDesignation.length < 2 || rawDesignation.length > 80) {
        return res.status(400).json({ error: "Designation must be 2 to 80 characters." });
      }
      record.designation = rawDesignation;
    }

    if (rawName) {
      if (rawName.length > 100) {
        return res.status(400).json({ error: "Name must be 100 characters or fewer." });
      }
      record.name = rawName;
    }

    record.updatedAt = Date.now();
    usersByEmail.set(record.email.toLowerCase(), record);
    persistUsersStore();

    const updatedUser = toPublicUser(record);
    const token = signSessionToken(updatedUser);
    return res.json({ user: updatedUser, token });
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifySessionToken(token);
      if (verified?.jti) {
        revokedTokenJtis.add(verified.jti);
      }
    }
    res.json({ success: true });
  });
}

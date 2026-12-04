export interface AuthUser {
  id: string;
  email: string;
  name: string;
  designation: string;
  createdAt: number;
}

export const CLINICAL_DESIGNATIONS = [
  "Attending Physician",
  "Consultant Specialist",
  "Resident / Fellow",
  "Emergency Physician",
  "Intensivist (ICU)",
  "General Practitioner",
  "Nurse Practitioner / PA",
  "Clinical Pharmacist",
  "Medical Student",
  "Clinical Researcher",
] as const;

// Session Bearer token is held strictly in JS memory (never localStorage/sessionStorage)
let inMemorySessionToken: string | null = null;

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export function setSessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function getAuthHeaders(): Record<string, string> {
  if (!inMemorySessionToken) return {};
  return { Authorization: `Bearer ${inMemorySessionToken}` };
}

export async function fetchAuthStatus(): Promise<{ hasAccounts: boolean }> {
  const res = await fetch("/api/auth/status");
  if (!res.ok) return { hasAccounts: true };
  return res.json();
}

export async function registerAccount(params: {
  email: string;
  password: string;
  designation: string;
  name?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Registration failed.");
  }
  setSessionToken(data.token);
  return data;
}

export async function loginAccount(params: {
  email: string;
  password: string;
  designation?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Sign in failed.");
  }
  setSessionToken(data.token);
  return data;
}

export async function updateAccountProfile(params: {
  name?: string;
  designation?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch("/api/auth/profile", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Failed to update profile.");
  }
  if (data.token) {
    setSessionToken(data.token);
  }
  return data;
}

export async function logoutAccount(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
    });
  } catch {
    // Clear local session regardless of network errors
  } finally {
    setSessionToken(null);
  }
}

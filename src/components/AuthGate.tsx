import React, { useEffect, useState } from "react";
import { AlertCircle, Eye, EyeOff, HeartPulse, Loader2, Lock, Mail, Stethoscope, User } from "lucide-react";
import {
  AuthUser,
  CLINICAL_DESIGNATIONS,
  fetchAuthStatus,
  loginAccount,
  registerAccount,
} from "../services/authService";

interface AuthGateProps {
  onAuthenticated: (user: AuthUser, token: string) => void;
}

const CUSTOM_OPTION = "__custom__";
const KEEP_EXISTING_OPTION = "__keep__";

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [hasAccounts, setHasAccounts] = useState<boolean | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedDesignation, setSelectedDesignation] = useState<string>(CLINICAL_DESIGNATIONS[0]);
  const [customDesignation, setCustomDesignation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((status) => {
        if (!active) return;
        setHasAccounts(status.hasAccounts);
        if (!status.hasAccounts) {
          setMode("register");
          setSelectedDesignation(CLINICAL_DESIGNATIONS[0]);
        } else {
          setMode("signin");
          setSelectedDesignation(KEEP_EXISTING_OPTION);
        }
      })
      .catch(() => {
        if (active) setHasAccounts(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleModeSwitch = (nextMode: "signin" | "register") => {
    setMode(nextMode);
    setError(null);
    if (nextMode === "register" && selectedDesignation === KEEP_EXISTING_OPTION) {
      setSelectedDesignation(CLINICAL_DESIGNATIONS[0]);
    }
    if (nextMode === "signin" && hasAccounts && selectedDesignation === CLINICAL_DESIGNATIONS[0]) {
      setSelectedDesignation(KEEP_EXISTING_OPTION);
    }
  };

  const resolveDesignation = (): string | undefined => {
    if (selectedDesignation === KEEP_EXISTING_OPTION) {
      return undefined;
    }
    if (selectedDesignation === CUSTOM_OPTION) {
      return customDesignation.trim();
    }
    return selectedDesignation;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your clinical email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    const designation = resolveDesignation();
    if (mode === "register" && (!designation || designation.length < 2)) {
      setError("Please select or enter your clinical designation.");
      return;
    }
    if (selectedDesignation === CUSTOM_OPTION && (!designation || designation.length < 2)) {
      setError("Please specify your clinical designation.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result =
        mode === "register"
          ? await registerAccount({
              email: trimmedEmail,
              password,
              designation: designation!,
              name: fullName.trim() || undefined,
            })
          : await loginAccount({
              email: trimmedEmail,
              password,
              designation,
            });
      onAuthenticated(result.user, result.token);
    } catch (err: any) {
      setError(err?.message || "Authentication failed. Please check your credentials.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#121417] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-[#1e2226] border border-[#2c3137] rounded-2xl overflow-hidden shadow-2xl">
        {/* Left Clinical Identity Panel */}
        <div className="lg:col-span-5 bg-[#16191d] border-b lg:border-b-0 lg:border-r border-[#2c3137] p-8 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center shrink-0">
                <HeartPulse className="w-6 h-6 text-[#00e5ff]" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">
                  <span className="text-[#00e5ff]">Aura</span>
                  <span className="text-[#00d28a]">MD</span>
                </h1>
                <p className="text-xs text-[#a1aab5]">Ambient Clinical Intelligence</p>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight text-white">
                Clinician Workspace Access
              </h2>
              <p className="text-sm text-[#a1aab5] leading-relaxed">
                Sign in with your clinician email, password, and role designation to access patient
                encounters, structured management protocols, and clinical reasoning tools.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-6 border-t border-[#2c3137] text-xs text-[#a1aab5]">
            <p className="font-medium text-white">Session & Privacy Safeguards</p>
            <p>Passwords are salted and hashed on the server before verification.</p>
            <p>Patient charts and privacy keys stay encrypted within your workspace session.</p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          <div className="flex items-center gap-1 p-1 bg-[#121417] border border-[#2c3137] rounded-xl mb-6">
            <button
              type="button"
              onClick={() => handleModeSwitch("signin")}
              className={`flex-1 py-2 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === "signin"
                  ? "bg-[#1e2226] text-white border border-[#2c3137]"
                  : "text-[#a1aab5] hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch("register")}
              className={`flex-1 py-2 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === "register"
                  ? "bg-[#1e2226] text-white border border-[#2c3137]"
                  : "text-[#a1aab5] hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>

          {hasAccounts === false && mode === "register" && (
            <div className="mb-5 px-4 py-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-xs text-cyan-200">
              No clinician accounts exist on this workspace yet. Create your first account below to
              begin.
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-[#a1aab5]"
                >
                  Full Name <span className="text-[#6b7280] font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#a1aab5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Sarah Ahmed"
                    autoComplete="name"
                    className="w-full bg-[#121417] border border-[#2c3137] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#4b5563] focus:outline-none focus:border-[#00e5ff]"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[#a1aab5]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#a1aab5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="clinician@hospital.org"
                  autoComplete="email"
                  className="w-full bg-[#121417] border border-[#2c3137] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#4b5563] focus:outline-none focus:border-[#00e5ff]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-[#a1aab5]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#a1aab5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={mode === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Minimum 8 characters" : "Enter your password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  className="w-full bg-[#121417] border border-[#2c3137] rounded-xl py-2.5 pl-10 pr-11 text-sm text-white placeholder-[#4b5563] focus:outline-none focus:border-[#00e5ff]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#a1aab5] hover:text-white p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-designation"
                className="block text-xs font-semibold text-[#a1aab5]"
              >
                Designation
              </label>
              <div className="relative">
                <Stethoscope className="w-4 h-4 text-[#a1aab5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="auth-designation"
                  value={selectedDesignation}
                  onChange={(e) => setSelectedDesignation(e.target.value)}
                  className="w-full bg-[#121417] border border-[#2c3137] rounded-xl py-2.5 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#00e5ff] appearance-none"
                >
                  {mode === "signin" && (
                    <option value={KEEP_EXISTING_OPTION}>Use Saved Account Designation</option>
                  )}
                  {CLINICAL_DESIGNATIONS.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                  <option value={CUSTOM_OPTION}>Other (Specify Designation)</option>
                </select>
              </div>

              {selectedDesignation === CUSTOM_OPTION && (
                <input
                  type="text"
                  value={customDesignation}
                  onChange={(e) => setCustomDesignation(e.target.value)}
                  placeholder="Enter your clinical title or specialty"
                  maxLength={80}
                  className="mt-2 w-full bg-[#121417] border border-[#2c3137] rounded-xl py-2.5 px-4 text-sm text-white placeholder-[#4b5563] focus:outline-none focus:border-[#00e5ff]"
                />
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-2.5 px-5 rounded-xl bg-[#00e5ff] hover:bg-[#22d3ee] disabled:opacity-60 text-[#0b0e11] font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === "register" ? "Create Account & Enter Workspace" : "Sign In"}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

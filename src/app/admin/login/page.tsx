"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import AdminDesktopShell from "@/components/AdminDesktopShell";
import { validateAdminPasswordFormat } from "@/lib/admin-auth";

export default function AdminLoginPage() {
  const router = useRouter();
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (lockoutUntil > Date.now()) {
      const mins = Math.max(1, Math.ceil((lockoutUntil - Date.now()) / 60_000));
      setAuthError(`Terlalu banyak percobaan login gagal. Coba lagi dalam ${mins} menit.`);
      return;
    }

    const secret = passwordInput.trim();
    if (!secret) {
      setAuthError("Kata sandi admin wajib diisi.");
      return;
    }

    const formatCheck = validateAdminPasswordFormat(secret);
    if (!formatCheck.valid) {
      setAuthError(
        formatCheck.error ??
          "Format kata sandi tidak valid. Gunakan 6–128 karakter tanpa spasi."
      );
      return;
    }

    setAuthBusy(true);
    setAuthError("");
    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: secret }),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        retryAfterSeconds?: number;
      };
      if (!res.ok) {
        if (res.status === 429 && typeof data.retryAfterSeconds === "number") {
          setLockoutUntil(Date.now() + data.retryAfterSeconds * 1000);
        }
        setAuthError(
          data.error || "Kata sandi admin salah. Periksa kembali kredensial Anda."
        );
        return;
      }

      setLockoutUntil(0);
      router.replace("/admin");
      router.refresh();
    } catch {
      setAuthError("Gagal menghubungi server.");
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <AdminDesktopShell
      title="Portal Admin · Siaga P2C"
      subtitle="Input manual laporan KP2C, moderasi laporan warga, dan manajemen posko"
    >
      <div className="max-w-md mx-auto mt-4 lg:mt-10 rounded-[28px] glass-card p-6 lg:p-7 space-y-5">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#465166]">
            Portal Pengelola
          </span>
          <h2 className="text-[20px] font-extrabold tracking-tight text-[#171A21] leading-snug pt-1">
            Login Admin Siaga P2C
          </h2>
          <p className="text-[12.5px] text-[#636E82] leading-relaxed">
            Masuk untuk input laporan KP2C, moderasi laporan banjir warga, dan manajemen posko.
          </p>
        </div>

        <form onSubmit={handleLogin} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="admin-pw-input"
              className="block text-[12.5px] font-bold text-[#171A21] mb-1.5"
            >
              Kata Sandi Admin
            </label>
            <div className="relative">
              <input
                id="admin-pw-input"
                type={showPassword ? "text" : "password"}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (authError) setAuthError("");
                }}
                placeholder="Masukkan password admin"
                autoComplete="current-password"
                className={`w-full min-h-[46px] rounded-2xl border bg-white/80 pl-4 pr-11 py-2.5 text-[13.5px] text-[#171A21] focus:outline-none focus:bg-white transition-colors ${
                  authError
                    ? "border-[#E11D48] focus:border-[#E11D48]"
                    : "border-white/90 focus:border-brand-primary/40 shadow-sm"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-[#636E82] hover:bg-white/80 hover:text-[#171A21] transition-colors"
              >
                {showPassword ? (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                    <line x1="2" x2="22" y1="2" y2="22" />
                  </svg>
                ) : (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {authError && (
            <p
              role="alert"
              className="text-xs font-semibold text-[#BE123C] bg-[#FDE2E4]/90 border border-white/90 rounded-2xl p-3"
            >
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-[46px] rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] text-white text-[13.5px] font-bold py-3 shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] transition-all disabled:opacity-50 cursor-pointer"
          >
            {authBusy ? "Memverifikasi..." : "Masuk"}
          </button>
        </form>
      </div>
    </AdminDesktopShell>
  );
}

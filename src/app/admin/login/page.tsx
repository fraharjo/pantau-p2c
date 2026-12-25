"use client";

import Link from "next/link";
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
      <div className="max-w-md mx-auto mt-4 lg:mt-10 rounded-2xl bg-white border border-[#E5E7EB] p-6 lg:p-7 shadow-sm space-y-5">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1F655E]">
            Portal Pengelola
          </span>
          <h2 className="text-[20px] font-extrabold text-[#181D1B] leading-snug">
            Login Admin Siaga P2C
          </h2>
          <p className="text-[12.5px] text-[#5F6B66] leading-relaxed">
            Masuk untuk input laporan KP2C, moderasi laporan banjir warga, dan manajemen posko.
          </p>
        </div>

        <form onSubmit={handleLogin} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="admin-pw-input"
              className="block text-[12.5px] font-bold text-[#181D1B] mb-1.5"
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
                className={`w-full min-h-[44px] rounded-xl border bg-[#FAFAFA] pl-3.5 pr-11 py-2.5 text-[13.5px] text-[#181D1B] focus:outline-none focus:bg-white transition-colors ${
                  authError
                    ? "border-[#C81E1E] focus:border-[#C81E1E]"
                    : "border-gray-300 focus:border-[#1F655E]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-[#181D1B] transition-colors"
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
              className="text-xs font-semibold text-[#C81E1E] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3"
            >
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-[44px] rounded-xl bg-[#1F655E] hover:bg-[#174E48] active:scale-[0.99] text-white text-[13.5px] font-bold py-3 shadow-sm transition-all disabled:opacity-50"
          >
            {authBusy ? "Memverifikasi..." : "Masuk"}
          </button>
        </form>

        <div className="pt-2 text-center border-t border-gray-100">
          <Link
            href="/?tab=kp2c"
            className="inline-flex items-center justify-center min-h-[38px] text-xs font-bold text-[#1F655E] hover:underline"
          >
            ← Kembali ke Dashboard
          </Link>
        </div>
      </div>
    </AdminDesktopShell>
  );
}

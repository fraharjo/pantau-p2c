"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
    <div className="max-w-md mx-auto min-h-screen bg-[#F4F6F5] shadow-sm flex flex-col justify-center px-4 py-8">
      <div className="bg-white rounded-3xl border border-[#E5EAE8] p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#1F655E] flex items-center justify-center text-white shrink-0">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <div>
            <h1 className="text-base font-bold text-[#181D1B]">Portal Admin · Siaga P2C</h1>
            <p className="text-xs text-[#6B7772]">
              Masuk untuk input laporan KP2C &amp; kelola laporan warga.
            </p>
          </div>
        </div>

        <form onSubmit={handleLogin} noValidate className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#181D1B] mb-1.5">
              Kata Sandi Admin
            </label>
            <div className="relative flex items-center">
              <input
                type={showPassword ? "text" : "password"}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (authError) setAuthError("");
                }}
                placeholder="Masukkan password admin..."
                className={`w-full min-h-[44px] rounded-xl border bg-[#F4F6F5] pl-3 pr-16 text-xs text-[#181D1B] ${
                  authError ? "border-[#B91C1C]" : "border-[#E5EAE8]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 px-2 py-1 text-[11px] font-bold text-[#1F655E]"
              >
                {showPassword ? "Sembunyi" : "Lihat"}
              </button>
            </div>
          </div>

          {authError && (
            <p className="text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-2.5">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-[44px] rounded-xl bg-[#1F655E] hover:bg-[#18524C] text-white text-xs font-bold transition-colors disabled:opacity-50"
          >
            {authBusy ? "Memverifikasi..." : "Masuk ke Portal Admin"}
          </button>
        </form>

        <div className="pt-1 text-center">
          <Link
            href="/?tab=kp2c"
            className="inline-flex items-center justify-center min-h-[44px] text-xs font-semibold text-[#1F655E] hover:underline"
          >
            ← Kembali ke Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

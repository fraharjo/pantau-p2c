"use client";

interface EmergencySheetProps {
  open: boolean;
  onClose: () => void;
  onGoToShelters: () => void;
}

export default function EmergencySheet({
  open,
  onClose,
  onGoToShelters,
}: EmergencySheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end lg:items-center justify-center bg-[#15171C]/35 backdrop-blur-sm lg:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md lg:max-w-lg max-h-[92dvh] lg:max-h-[88vh] flex flex-col rounded-t-[32px] lg:rounded-[28px] glass-sheet overflow-hidden pb-safe-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 lg:pt-4 pb-3.5 border-b border-white/80 shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#CBD5E1] mx-auto mb-3 lg:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[#FDE2E4] border border-white/90 text-[#BE123C] flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
              </div>
              <div className="min-w-0">
                <h2 className="text-[17px] font-extrabold tracking-tight text-[#171A21] leading-tight">
                  Nomor Darurat Banjir
                </h2>
                <p className="text-[12px] font-medium text-[#636E82] mt-0.5">
                  Ketuk nomor untuk langsung menelepon bantuan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="w-9 h-9 rounded-full glass-pill hover:bg-white flex items-center justify-center text-[#636E82] shrink-0 active:scale-95 transition"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-transparent">
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href="tel:112"
              className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 flex flex-col justify-between gap-2 active:scale-[0.98] transition"
            >
              <span className="text-[11px] font-extrabold text-[#C81E1E]">Call Center</span>
              <div>
                <p className="text-[28px] font-extrabold font-mono text-[#991B1B] leading-none">
                  112
                </p>
                <p className="text-[10.5px] font-medium text-[#7F1D1D] mt-1">
                  Darurat Umum · Gratis
                </p>
              </div>
            </a>
            <a
              href="tel:115"
              className="rounded-2xl bg-[#FFF7ED] border border-[#FDBA74] p-3.5 flex flex-col justify-between gap-2 active:scale-[0.98] transition"
            >
              <span className="text-[11px] font-extrabold text-[#C2410C]">Basarnas</span>
              <div>
                <p className="text-[28px] font-extrabold font-mono text-[#9A3412] leading-none">
                  115
                </p>
                <p className="text-[10.5px] font-medium text-[#7C2D12] mt-1">
                  Evakuasi &amp; Tim SAR
                </p>
              </div>
            </a>
          </div>

          <div className="space-y-2">
            <div className="rounded-2xl bg-white border border-gray-200 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-[#181D1B]">BPBD Kota Bekasi</p>
                <p className="text-[11.5px] text-[#5F6B66]">
                  Evakuasi Perahu Karet &amp; Logistik
                </p>
              </div>
              <a
                href="tel:02188967543"
                className="shrink-0 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-[11.5px] font-bold text-[#C81E1E]"
              >
                Telepon
              </a>
            </div>
            <div className="rounded-2xl bg-white border border-gray-200 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-[#181D1B]">BPBD Kab. Bekasi</p>
                <p className="text-[11.5px] text-[#5F6B66]">
                  Penanganan Banjir Wilayah Kab.
                </p>
              </div>
              <a
                href="tel:02189970506"
                className="shrink-0 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-[11.5px] font-bold text-[#C81E1E]"
              >
                Telepon
              </a>
            </div>
            <div className="rounded-2xl bg-white border border-gray-200 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-[#181D1B]">Damkar Kota Bekasi</p>
                <p className="text-[11.5px] text-[#5F6B66]">Penyelamatan &amp; Pompa Air</p>
              </div>
              <a
                href="tel:02188957805"
                className="shrink-0 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-[11.5px] font-bold text-[#C81E1E]"
              >
                Telepon
              </a>
            </div>
            <div className="rounded-2xl bg-white border border-gray-200 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-[#181D1B]">PLN 123</p>
                <p className="text-[11.5px] text-[#5F6B66]">
                  Lapor Gardu Terendam / Listrik
                </p>
              </div>
              <a
                href="tel:123"
                className="shrink-0 rounded-xl bg-[#FEF9E7] border border-[#FDE68A] px-3 py-2 text-[11.5px] font-bold text-[#92400E]"
              >
                Hubungi 123
              </a>
            </div>
          </div>
        </div>

        <div className="px-4 pt-3 pb-6 bg-white border-t border-gray-200 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToShelters();
            }}
            className="w-full min-h-[46px] rounded-full bg-brand-primary hover:bg-brand-dark active:scale-[0.98] transition py-3 px-4 text-[13.5px] font-bold text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.38)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>Lihat Posko Evakuasi di Peta</span>
          </button>
        </div>
      </div>
    </div>
  );
}

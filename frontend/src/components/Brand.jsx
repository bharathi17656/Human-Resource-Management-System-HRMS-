import React from 'react';

// The Aixobee bee on a white tile, followed by the name. `dark` is for navy backgrounds.
export default function Brand({ dark = false }) {
  return (
    <span className={`flex items-center gap-2 font-extrabold tracking-tight text-xl ${dark ? 'text-white' : 'text-slate-900'}`}>
      <img src="/logo.png" alt="Aixobee logo" className="w-9 h-9 rounded-xl border border-slate-200 bg-white" />
      <span>
        Aixo<span className="text-[#E5B500]">bee</span>
      </span>
    </span>
  );
}

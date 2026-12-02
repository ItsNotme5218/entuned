import React from 'react';

interface EntunedLogoProps {
  compact?: boolean;
}

export const EntunedLogo: React.FC<EntunedLogoProps> = ({ compact = false }) => {
  return (
    <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="8"
          fill="#111B33"
          stroke="rgba(34, 211, 238, 0.35)"
          strokeWidth="1.5"
        />
        {/* Tuning fork / harmonic wave motif */}
        <path
          d="M11 8V16.5C11 19.2614 13.2386 21.5 16 21.5C18.7614 21.5 21 19.2614 21 16.5V8"
          stroke="#22D3EE"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M16 21.5V25.5"
          stroke="#22D3EE"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="16" cy="11.5" r="2" fill="#A78BFA" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-[#FAF6EE]">
          Entuned
        </span>
      )}
    </div>
  );
};

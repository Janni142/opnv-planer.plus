interface Props {
  size?: number;
  className?: string;
}

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

export const IconRoute = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <circle cx="6" cy="19" r="2.5" />
    <circle cx="18" cy="5" r="2.5" />
    <path d="M8.5 19h5a4 4 0 0 0 4-4v-1a4 4 0 0 1 4-4M6 16.5V9a4 4 0 0 1 4-4h5.5" />
  </svg>
);

export const IconClock = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.2 2" />
  </svg>
);

export const IconLink = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M9.5 14.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14.5 9.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
);

export const IconFeed = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M7 9h6M7 13h10M7 17h7" />
  </svg>
);

export const IconAlert = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M12 4.5 2.8 20h18.4L12 4.5Z" />
    <path d="M12 10v4M12 17.2v.1" />
  </svg>
);

export const IconUser = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <circle cx="12" cy="8.5" r="3.7" />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
  </svg>
);

export const IconBell = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M18 15V10a6 6 0 1 0-12 0v5l-1.6 2.4h15.2L18 15Z" />
    <path d="M10 20a2 2 0 0 0 4 0" />
  </svg>
);

export const IconMap = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="m9 5-6 2.5v12L9 17l6 2.5 6-2.5V5l-6 2.5L9 5Z" />
    <path d="M9 5v12M15 7.5v12" />
  </svg>
);

export const IconSearch = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </svg>
);

export const IconSwap = ({ size = 20, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M7 4v16m0 0-3.2-3.4M7 20l3.2-3.4" />
    <path d="M17 20V4m0 0-3.2 3.4M17 4l3.2 3.4" />
  </svg>
);

export const IconStar = ({ size = 20, className, filled }: Props & { filled?: boolean }) => (
  <svg {...base(size)} className={className} fill={filled ? 'currentColor' : 'none'} aria-hidden="true">
    <path d="m12 4 2.4 5 5.6.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.8L12 4Z" />
  </svg>
);

export const IconHeart = ({ size = 18, className, filled }: Props & { filled?: boolean }) => (
  <svg {...base(size)} className={className} fill={filled ? 'currentColor' : 'none'} aria-hidden="true">
    <path d="M12 20s-7-4.4-7-9.2A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.8C19 15.6 12 20 12 20Z" />
  </svg>
);

export const IconComment = ({ size = 18, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M20 12a7.5 7.5 0 0 1-11 6.6L4.5 20l1.4-4A7.5 7.5 0 1 1 20 12Z" />
  </svg>
);

export const IconPlus = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconCheck = ({ size = 18, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="m4.5 12.5 5 5 10-11" />
  </svg>
);

export const IconX = ({ size = 20, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const IconChevron = ({ size = 18, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="m9 5 7 7-7 7" />
  </svg>
);

export const IconLocation = ({ size = 20, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    <circle cx="12" cy="12" r="7.5" />
  </svg>
);

export const IconSun = ({ size = 20, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const IconMoon = ({ size = 20, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
  </svg>
);

export const IconDownload = ({ size = 20, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M12 4v10m0 0-4-4m4 4 4-4" />
    <path d="M4.5 17v2a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2" />
  </svg>
);

export const IconSeat = ({ size = 20, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M7 4v8a3 3 0 0 0 3 3h5" />
    <path d="M17 11v9M7 20v-3" />
    <path d="M5 17h11" />
  </svg>
);

export const IconTools = ({ size = 22, className }: Props) => (
  <svg {...base(size)} className={className} aria-hidden="true">
    <path d="M14.5 6.5a3.5 3.5 0 0 0 4.6 4.6L21 13l-8 8-2-2 1.9-1.9a3.5 3.5 0 0 0-4.6-4.6L6.4 14 4 11.6l8-8 2.5 2.9Z" />
  </svg>
);

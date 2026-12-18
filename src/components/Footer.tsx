import { Instagram, Linkedin } from "lucide-react";

function TikTokIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
    </svg>
  );
}

const SOCIAL_LINKS = [
  {
    href: "https://www.instagram.com/cyberpenguin777/",
    label: "Instagram de CyberPenguin",
    icon: Instagram,
  },
  {
    href: "https://www.tiktok.com/@cyber_penguin777",
    label: "TikTok de CyberPenguin",
    icon: TikTokIcon,
  },
  {
    href: "https://www.linkedin.com/in/pedro-antonio-cauich-pat/",
    label: "LinkedIn de Pedro Cauich",
    icon: Linkedin,
  },
];

interface FooterProps {
  copyright: string;
  socialAria: string;
  socialTitle?: string;
  embedded?: boolean;
  className?: string;
}

export function Footer({
  copyright,
  socialAria,
  socialTitle,
  embedded = false,
  className = "",
}: FooterProps) {
  if (embedded) {
    return (
      <div className={`relative z-20 ${className}`}>
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-center gap-6 pt-4 pb-2 text-center">
          <div className="flex flex-col items-center gap-3">
            {socialTitle && (
              <h3 className="text-center text-lg font-bold text-[#fff4d2]">{socialTitle}</h3>
            )}
            <nav aria-label={socialAria} className="flex items-center justify-center gap-3">
              {SOCIAL_LINKS.map(({ href, label, icon: Icon }) => (
                <a
                  key={href}
                  href={href}
                  aria-label={label}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[#9c4f1e]/35 text-[#e6d5c3] transition hover:border-[#ffb84d]/60 hover:text-[#fff4d2]"
                >
                  <Icon className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
                </a>
              ))}
            </nav>
          </div>

          <div className="flex flex-col items-center gap-2.5 pt-2">
            <img
              src="/assets/brand/cyberpenguin-white.svg"
              alt="Logo de CyberPenguin"
              width={40}
              height={44}
              className="h-11 w-auto"
            />
            <p className="text-xs text-[#e6d5c3]">{`\u00A9 2026 ${copyright}`}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <footer
      style={{ scrollSnapAlign: "end" }}
      className={`relative z-20 border-t border-[#9c4f1e]/30 bg-[#1a0c12]/90 ${className}`}
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-4 sm:flex-row">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/brand/cyberpenguin-white.svg"
            alt="Logo de CyberPenguin"
            width={40}
            height={44}
            className="h-11 w-auto"
          />
          <p className="text-xs text-[#e6d5c3]">&copy; 2026 {copyright}</p>
        </div>

        <nav aria-label={socialAria} className="flex items-center gap-2">
          {SOCIAL_LINKS.map(({ href, label, icon: Icon }) => (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-[#9c4f1e]/35 text-[#e6d5c3] transition hover:border-[#ffb84d]/60 hover:text-[#fff4d2]"
            >
              <Icon className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}

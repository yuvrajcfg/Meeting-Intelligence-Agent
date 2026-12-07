export function AiAgentBackdrop() {
  return (
    <div className="ai-agent-backdrop" aria-hidden="true">
      <svg
        className="ai-agent-svg"
        viewBox="0 0 1200 760"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMaxYMid slice"
      >
        <defs>
          <radialGradient id="agentBlueAura" cx="50%" cy="46%" r="50%">
            <stop offset="0%" stopColor="#2F6BFF" stopOpacity="0.42" />
            <stop offset="45%" stopColor="#2F6BFF" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#2F6BFF" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="agentSandAura" cx="50%" cy="40%" r="52%">
            <stop offset="0%" stopColor="#D8CBB3" stopOpacity="0.24" />
            <stop offset="55%" stopColor="#D8CBB3" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#D8CBB3" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="agentShellFill" x1="820" y1="120" x2="820" y2="660" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D8CBB3" stopOpacity="0.18" />
            <stop offset="38%" stopColor="#2B2A26" stopOpacity="0.46" />
            <stop offset="100%" stopColor="#161614" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="agentSandStroke" x1="640" y1="120" x2="1000" y2="620" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EFE7D8" stopOpacity="0.7" />
            <stop offset="50%" stopColor="#D8CBB3" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#2F6BFF" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id="agentVisorGlow" x1="742" y1="296" x2="898" y2="296" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2F6BFF" stopOpacity="0.1" />
            <stop offset="28%" stopColor="#699BFF" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#E6F0FF" stopOpacity="1" />
            <stop offset="72%" stopColor="#699BFF" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#2F6BFF" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="agentThread" x1="420" y1="280" x2="820" y2="300" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2F6BFF" stopOpacity="0" />
            <stop offset="55%" stopColor="#2F6BFF" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#D8CBB3" stopOpacity="0.55" />
          </linearGradient>
          <filter id="agentSoftBlur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="24" />
          </filter>
          <filter id="visorBloom" x="-40%" y="-80%" width="180%" height="260%">
            <feGaussianBlur stdDeviation="7" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Ambient luminous depth behind glass */}
        <circle cx="820" cy="310" r="320" fill="url(#agentBlueAura)" filter="url(#agentSoftBlur)" />
        <circle cx="760" cy="210" r="240" fill="url(#agentSandAura)" filter="url(#agentSoftBlur)" />
        <circle cx="340" cy="480" r="230" fill="url(#agentSandAura)" opacity="0.55" filter="url(#agentSoftBlur)" />

        {/* Rotating precision halo & orbital rings */}
        <g className="agent-halo-outer">
          <circle
            cx="820"
            cy="312"
            r="268"
            stroke="#D8CBB3"
            strokeOpacity="0.14"
            strokeWidth="1"
            strokeDasharray="6 10"
          />
          <circle cx="820" cy="44" r="3.5" fill="#2F6BFF" fillOpacity="0.85" />
          <circle cx="1088" cy="312" r="2.5" fill="#D8CBB3" fillOpacity="0.7" />
        </g>

        <g className="agent-halo-inner">
          <circle
            cx="820"
            cy="312"
            r="204"
            stroke="url(#agentSandStroke)"
            strokeOpacity="0.28"
            strokeWidth="1"
            strokeDasharray="90 36 18 28"
          />
          <circle cx="616" cy="312" r="3" fill="#2F6BFF" fillOpacity="0.75" />
        </g>

        {/* Fine neural pathways extending across canvas */}
        <g opacity="0.58">
          <path d="M240 240 C 420 240, 520 278, 692 290" stroke="url(#agentThread)" strokeWidth="1" />
          <path d="M310 385 C 470 370, 560 330, 696 318" stroke="url(#agentThread)" strokeWidth="1" />
          <path d="M460 155 C 580 170, 650 218, 725 242" stroke="#D8CBB3" strokeOpacity="0.22" strokeWidth="1" />
          <path d="M948 282 C 1030 272, 1090 236, 1170 212" stroke="#2F6BFF" strokeOpacity="0.28" strokeWidth="1" />
          <path d="M944 334 C 1025 352, 1085 390, 1165 426" stroke="#D8CBB3" strokeOpacity="0.2" strokeWidth="1" />
          <circle cx="460" cy="155" r="2.5" fill="#D8CBB3" fillOpacity="0.5" />
          <circle cx="310" cy="385" r="3" fill="#2F6BFF" fillOpacity="0.65" />
          <circle cx="240" cy="240" r="2.5" fill="#D8CBB3" fillOpacity="0.4" />
          <circle cx="545" cy="272" r="2.5" fill="#2F6BFF" fillOpacity="0.6" />
          <circle cx="1058" cy="252" r="2.5" fill="#2F6BFF" fillOpacity="0.55" />
        </g>

        {/* Sculptural AI Agent Silhouette (Head, Neck, Shoulders) */}
        <g className="agent-figure">
          {/* Shoulders & Bust */}
          <path
            d="M558 675 C 584 562, 646 502, 742 476 L 766 446 C 782 460, 858 460, 874 446 L 898 476 C 994 502, 1056 562, 1082 675 Z"
            fill="url(#agentShellFill)"
            stroke="url(#agentSandStroke)"
            strokeWidth="1.25"
          />

          {/* Collarbone & architectural chest seam lines */}
          <path
            d="M668 538 C 722 512, 774 522, 820 546 C 866 522, 918 512, 972 538"
            stroke="#D8CBB3"
            strokeOpacity="0.28"
            strokeWidth="1"
          />
          <path
            d="M744 478 L 820 546 L 896 478"
            stroke="#2F6BFF"
            strokeOpacity="0.34"
            strokeWidth="1"
          />
          <circle cx="820" cy="546" r="4" fill="#2F6BFF" fillOpacity="0.72" filter="url(#visorBloom)" />

          {/* Neck structure */}
          <path
            d="M768 416 L 764 458 C 788 476, 852 476, 876 458 L 872 416"
            fill="#1D1D1A"
            fillOpacity="0.55"
            stroke="#D8CBB3"
            strokeOpacity="0.26"
            strokeWidth="1.1"
          />

          {/* Cranium / Head Contour */}
          <path
            d="M820 156 C 742 156, 704 214, 706 292 C 708 358, 746 426, 820 434 C 894 426, 932 358, 934 292 C 936 214, 898 156, 820 156 Z"
            fill="url(#agentShellFill)"
            stroke="url(#agentSandStroke)"
            strokeWidth="1.4"
          />

          {/* Subtle meridian wireframe contours on cranium */}
          <path
            d="M820 158 C 774 176, 754 230, 756 296 C 758 354, 782 412, 820 432"
            stroke="#D8CBB3"
            strokeOpacity="0.16"
            strokeWidth="1"
          />
          <path
            d="M820 158 C 866 176, 886 230, 884 296 C 882 354, 858 412, 820 432"
            stroke="#D8CBB3"
            strokeOpacity="0.16"
            strokeWidth="1"
          />
          <line x1="820" y1="158" x2="820" y2="262" stroke="#D8CBB3" strokeOpacity="0.16" strokeWidth="1" />
          <path
            d="M712 246 C 756 226, 884 226, 928 246"
            stroke="#D8CBB3"
            strokeOpacity="0.18"
            strokeWidth="1"
          />

          {/* Side acoustic / neural pods */}
          <rect
            x="694"
            y="272"
            width="12"
            height="52"
            rx="6"
            fill="#242320"
            fillOpacity="0.7"
            stroke="#D8CBB3"
            strokeOpacity="0.34"
            strokeWidth="1"
          />
          <rect
            x="934"
            y="272"
            width="12"
            height="52"
            rx="6"
            fill="#242320"
            fillOpacity="0.7"
            stroke="#D8CBB3"
            strokeOpacity="0.34"
            strokeWidth="1"
          />

          {/* Luminous Electric Blue Optical Visor */}
          <g className="agent-visor" filter="url(#visorBloom)">
            <path
              d="M738 294 C 768 282, 872 282, 902 294 C 876 308, 764 308, 738 294 Z"
              fill="#2F6BFF"
              fillOpacity="0.22"
              stroke="url(#agentVisorGlow)"
              strokeWidth="1.6"
            />
            <path
              d="M758 294 C 786 289, 854 289, 882 294"
              stroke="url(#agentVisorGlow)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="820" cy="294" r="3.5" fill="#EBF3FF" />
          </g>

          {/* Subtle chin / voice resonance wave */}
          <path
            d="M792 374 C 806 380, 834 380, 848 374"
            stroke="#D8CBB3"
            strokeOpacity="0.32"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  )
}

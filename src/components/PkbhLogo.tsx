import React, { useId } from 'react';

interface PkbhLogoProps {
  className?: string;
}

export function PkbhLogo({ className = 'h-9 w-auto' }: PkbhLogoProps) {
  const uid = useId().replace(/:/g, '');
  const outerArcId = `pkbh-outer-arc-${uid}`;
  const innerArcId = `pkbh-inner-arc-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 320 220"
      className={className}
      role="img"
      aria-label="Logo PKBH FH UNSIKA"
    >
      <defs>
        <path id={outerArcId} d="M 34 103 Q 160 -16 286 103" />
        <path id={innerArcId} d="M 52 119 Q 160 -2 268 119" />
      </defs>

      <path
        d="M 160 6 Q 85 32 10 76 C 11 102 15 124 23 144 C 46 184 114 202 160 214 C 206 202 274 184 297 144 C 305 124 309 102 310 76 Q 235 32 160 6 Z"
        fill="#001246"
      />
      <path
        d="M 160 13 Q 88 38 17 80 C 18 103 22 123 29 141 C 51 178 117 195 160 206 C 203 195 269 178 291 141 C 298 123 302 103 303 80 Q 232 38 160 13 Z"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />

      <text
        fill="#FFFFFF"
        fontFamily="'Plus Jakarta Sans', Arial, sans-serif"
        fontWeight="800"
        fontSize="13.2"
        letterSpacing="0.9"
      >
        <textPath href={`#${outerArcId}`} startOffset="50%" textAnchor="middle">
          PUSAT KAJIAN BANTUAN HUKUM
        </textPath>
      </text>
      <text
        fill="#FFFFFF"
        fontFamily="'Plus Jakarta Sans', Arial, sans-serif"
        fontWeight="700"
        fontSize="10.4"
        letterSpacing="0.6"
      >
        <textPath href={`#${innerArcId}`} startOffset="50%" textAnchor="middle">
          UNIVERSITAS SINGAPERBANGSA KARAWANG
        </textPath>
      </text>

      {/* Left Golden Wing / Hand */}
      <path
        d="M 154 156 C 122 163 87 151 77 124 C 73 113 70 100 72 89 C 78 96 81 106 84 114 C 82 97 85 80 95 70 C 99 81 98 95 97 107 C 102 91 112 72 127 67 C 134 78 126 95 123 112 C 129 109 139 108 145 117 C 151 126 146 138 139 143 C 145 147 150 151 154 156 Z"
        fill="#F4C300"
        stroke="#001246"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="137" cy="123" r="2.2" fill="#001246" />

      {/* Right Golden Wing / Hand */}
      <path
        d="M 166 156 C 198 163 233 151 243 124 C 247 113 250 100 248 89 C 242 96 239 106 236 114 C 238 97 235 80 225 70 C 221 81 222 95 223 107 C 218 91 208 72 193 67 C 186 78 194 95 197 112 C 191 109 181 108 175 117 C 169 126 174 138 181 143 C 175 147 170 151 166 156 Z"
        fill="#F4C300"
        stroke="#001246"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="183" cy="123" r="2.2" fill="#001246" />

      {/* Central Torch */}
      <path d="M 152 97 L 168 93 L 165 146 L 155 146 Z" fill="#FFFFFF" />
      <path
        d="M 160 58 C 175 69 179 86 171 97 C 166 102 154 102 149 97 C 141 86 145 69 160 58 Z"
        fill="#FFFFFF"
      />
      <path
        d="M 160 63 C 165 71 166 76 164 80 C 168 75 172 77 171 84 C 171 91 166 95 160 95 C 154 95 149 91 149 84 C 149 77 152 75 156 80 C 154 76 155 71 160 63 Z"
        fill="#C8191C"
      />
      <path d="M 160 85 C 162 88 162 92 160 94 C 158 92 158 88 160 85 Z" fill="#FFFFFF" />

      {/* Blue Base */}
      <path
        d="M 159 141 C 165 141 169 146 169 152 C 169 160 163 166 157 166 C 151 166 147 161 148 154 C 149 148 153 141 159 141 Z"
        fill="#1D5CB5"
        stroke="#FFFFFF"
        strokeWidth="1.3"
      />
      <path
        d="M 154 152 C 156 148 163 148 164 153 C 165 158 160 161 156 160 C 153 159 153 155 157 154"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* Side Dots */}
      <circle cx="62" cy="147" r="5.5" fill="#FFFFFF" />
      <circle cx="258" cy="147" r="5.5" fill="#FFFFFF" />

      {/* Bottom PKBH Text */}
      <text
        x="160"
        y="189"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="'Plus Jakarta Sans', 'Arial Black', sans-serif"
        fontWeight="800"
        fontSize="22"
        letterSpacing="1.6"
      >
        PKBH
      </text>
    </svg>
  );
}

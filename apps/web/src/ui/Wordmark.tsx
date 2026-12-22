import { SUIT_PATHS } from '../scene/suits.ts';

/** Lettered on a bowed baseline, like a painted sign over a saloon door. */
export function Wordmark() {
  return (
    <h1 className="wordmark">
      <span className="sr-only">Texas Hold’em Poker</span>
      <svg viewBox="0 0 626 328" aria-hidden>
        <defs>
          <linearGradient id="ivory" x2="0" y2="1">
            <stop stopColor="#fffefa" />
            <stop offset=".49" stopColor="#fff0cb" />
            <stop offset="1" stopColor="#ebc18a" />
          </linearGradient>
          <linearGradient id="gold" x2="0" y2="1">
            <stop stopColor="#fff3b4" />
            <stop offset=".45" stopColor="#ffc665" />
            <stop offset="1" stopColor="#c67228" />
          </linearGradient>
          <g id="side-scroll" fill="url(#gold)">
            <path d="M33 110Q90 78 174 84Q96 88 33 110ZM78 104L170 92 155 99Z" />
            <path d="M110 91q30-7 29-23c0-14-22-13-21-1q1 10 10 5-4 7-11 1c-10-17 20-25 24-9q4 16-16 23 16-3 22-15t20-7q-9-1-16 10t-41 16Z" />
            <path d="M26 101l9 6-7 10-10-6zM65 91l9-3-1-6-6 3z" />
          </g>
          <g id="holdem" fillRule="evenodd">
            {/* H */}
            <path d="M11 129L60 124V143L51 147V181L78 179V144L69 142V123L117 119V137L108 142V173L115 182L108 192V236L117 238V257L69 264V245L78 240V201L51 203V245L60 247V266L11 274V253L21 248V204L14 196L21 185V151L11 149Z" />
            {/* O */}
            <path d="M125 135L142 117L196 114L212 130V235L196 249L142 254L125 239V197L119 184L125 173ZM155 145V226L161 231L176 230L182 224V141L177 136L160 137Z" />
            {/* L */}
            <path d="M221 113L273 112V130L262 134V224L281 223L285 199H305V244L221 248V229L231 225V190L224 181L231 172V135L221 132Z" />
            {/* D */}
            <path d="M314 112L387 114L405 131V230L387 247L314 244V226L324 223V190L317 181L324 172V134L314 130ZM355 134V223L370 224L375 219V140L370 135Z" />
            <path d="M414 115L442 117V141L423 163L411 156L424 141H414Z" />
            {/* E */}
            <path d="M450 117L528 122V165L510 164L506 142L482 140V174L494 175L498 166L506 167V207L498 206L494 196L482 195V232L506 235L510 212L528 214V260L441 251V232L452 230V194L445 184L452 175V146L450 144Z" />
            {/* M */}
            <path d="M536 123L563 126L577 180L591 128L617 131V150L611 153V193L618 203L611 212V251L617 255V275L581 269V250L587 248V202L577 237L573 236L564 202V244L567 248V267L535 262V243L541 241V202L534 191L541 182V145L536 142Z" transform="translate(1 0)" />
          </g>
        </defs>
        <g fill="url(#gold)">
          <path d={SUIT_PATHS.spades} transform="translate(282 -5) scale(.62)" />
          <path d="M313 13l4.4 10 11 1-8 7.2 2.2 11-9.6-5.7-9.5 5.7 2-11-8-7.2 11-1Z" fill="#29170e" />
          <path d="M182 54L269 44L283 48L269 51ZM444 54L357 44L343 48L357 51Z" />
          <path d="M258 36l14-5 5 5-5 5ZM368 36l-14-5-5 5 5 5Z" />
        </g>
        <use href="#side-scroll" />
        <use href="#side-scroll" transform="translate(626 0) scale(-1 1)" />
        <g fontFamily="var(--display)" fontWeight="850" textAnchor="middle" fill="url(#gold)">
          <text x="319" y="99" letterSpacing="11" fontSize="60" textLength="247" lengthAdjust="spacingAndGlyphs">TEXAS</text>
          <text x="321" y="308" letterSpacing="16" fontSize="54" textLength="257" lengthAdjust="spacingAndGlyphs">POKER</text>
        </g>
        <g strokeLinejoin="round">
          <use href="#holdem" transform="translate(0 7)" fill="#893118" stroke="#4c170e" strokeWidth="6" />
          <use href="#holdem" transform="translate(0 4)" fill="#8a3e20" stroke="#df8a3a" strokeWidth="3" />
          <use href="#holdem" fill="url(#ivory)" stroke="#291208" strokeWidth="2.3" />
          <use href="#holdem" fill="none" stroke="#fff9e5" strokeWidth="1.3" transform="translate(0 -1)" />
        </g>
        <path fill="url(#gold)" d="M28 299L156 287L167 291L156 295ZM598 299L470 287L459 291L470 295ZM175 284l6 7-6 7-6-7zM451 284l6 7-6 7-6-7z" />
      </svg>
    </h1>
  );
}

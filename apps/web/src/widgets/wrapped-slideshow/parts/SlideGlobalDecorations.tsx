export function GrowthDecoration() {
    return (
        <div className="story-growth-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 220 200"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M20 20V177H204" strokeWidth="4" />
                <path
                    d="M48 151V130M85 151V107M122 151V84M159 151V61"
                    strokeWidth="15"
                    opacity=".5"
                />
                <path d="M39 111L82 81L114 93L190 24M151 24H190V63" strokeWidth="8" />
            </svg>
        </div>
    );
}

export function SubmissionsDecoration() {
    return (
        <div className="story-submissions-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 220 220"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M38 56V187Q38 197 48 197H157M61 32H148L180 64V172Q180 181 171 181H70Q61 181 61 172Z" />
                <path d="M147 33V65H179M84 88H151M84 111H129M91 144L109 160L151 125" />
            </svg>
        </div>
    );
}

export function ExclamationDecoration() {
    return (
        <div className="story-exclamation-decoration" aria-hidden="true">
            <svg viewBox="0 0 160 220" fill="currentColor">
                <path d="M57 22Q57 12 67 12H93Q103 12 103 22L96 142Q95 151 87 151H73Q65 151 64 142Z" />
                <circle cx="80" cy="187" r="20" />
            </svg>
        </div>
    );
}

export function PodiumDecoration() {
    return (
        <div className="story-podium-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 240 200"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinejoin="round"
            >
                <path d="M18 174V101H86V174M86 174V57H154V174M154 174V123H222V174M12 180H228" />
                <path
                    d="M115 86L123 80V110M114 110H132M43 124Q43 113 54 113Q65 113 65 124Q65 130 44 146H67M179 143Q181 135 190 135Q201 135 201 144Q201 151 191 151Q202 151 202 160Q202 169 190 169Q180 169 178 161"
                    strokeWidth="4"
                    strokeLinecap="round"
                />
                <path
                    d="M120 12L125 24L139 25L128 34L132 48L120 40L108 48L112 34L101 25L115 24Z"
                    strokeWidth="3"
                />
            </svg>
        </div>
    );
}

export function MusicNoteDecoration() {
    return (
        <div className="story-music-note-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 220 240"
                fill="none"
                stroke="currentColor"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M73 185V57L179 30V159M73 89L179 62" />
                <ellipse
                    cx="49"
                    cy="188"
                    rx="25"
                    ry="18"
                    transform="rotate(-20 49 188)"
                    fill="currentColor"
                    stroke="none"
                />
                <ellipse
                    cx="155"
                    cy="162"
                    rx="25"
                    ry="18"
                    transform="rotate(-20 155 162)"
                    fill="currentColor"
                    stroke="none"
                />
            </svg>
        </div>
    );
}

export function HeartDecoration() {
    return (
        <div className="story-heart-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 220 200"
                fill="none"
                stroke="currentColor"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M110 177L35 105C-12 58 50-5 94 37L110 53L126 37C170-5 232 58 185 105Z" />
            </svg>
        </div>
    );
}

export function GlobalGlobeDecoration() {
    return (
        <div className="global-globe" aria-hidden="true">
            <i />
            <i />
            <i />
            <svg className="global-network" viewBox="0 0 300 300" fill="none">
                <path
                    className="global-network-link"
                    d="M77 85Q88.5 86.53621863154517 100 94M100 94Q94 109.8277019097269 88 119M100 94Q131.5 87.9314334250137 163 97M88 119Q104 144.55375916270214 120 158M120 158Q122.5 168.96865464730507 125 187M125 187Q120 196.6633307652784 115 202M120 158Q145 145.82961913655242 170 146M125 187Q151 191.25843430899454 177 183M163 97Q177.5 88.85626565183465 192 88M192 88Q202.5 98.59683709613535 213 103M213 103Q196.5 106.15010344950595 180 118M180 118Q175 135.56785649935645 170 146M170 146Q176 152.8033353934907 182 165M182 165Q179.5 176.24178500307232 177 183M170 146Q166.5 115.560303038033 163 97M180 118Q181 147.14510407344275 182 165M182 165Q204 181.59729160350707 226 214M177 183Q201.5 205.45793072687562 226 214M226 214Q234 214.02090929970353 242 218M213 103Q227.5 172.5 242 218"
                    stroke="currentColor"
                    strokeWidth="1.1"
                />
                <g fill="currentColor">
                    <circle className="global-network-node" cx="77" cy="85" r="3.2" />
                    <circle className="global-network-node" cx="100" cy="94" r="2.5" />
                    <circle className="global-network-node" cx="88" cy="119" r="2.5" />
                    <circle className="global-network-node" cx="120" cy="158" r="3.2" />
                    <circle className="global-network-node" cx="125" cy="187" r="2.5" />
                    <circle className="global-network-node" cx="115" cy="202" r="2.5" />
                    <circle className="global-network-node" cx="163" cy="97" r="3.2" />
                    <circle className="global-network-node" cx="192" cy="88" r="2.5" />
                    <circle className="global-network-node" cx="213" cy="103" r="2.5" />
                    <circle className="global-network-node" cx="180" cy="118" r="3.2" />
                    <circle className="global-network-node" cx="170" cy="146" r="2.5" />
                    <circle className="global-network-node" cx="182" cy="165" r="2.5" />
                    <circle className="global-network-node" cx="177" cy="183" r="3.2" />
                    <circle className="global-network-node" cx="226" cy="214" r="2.5" />
                    <circle className="global-network-node" cx="242" cy="218" r="2.5" />
                </g>
                <path
                    d="M62 91L83 68L116 66L125 84L105 104L109 128L92 145L73 126ZM112 143L137 151L146 179L132 208L117 215L107 183ZM159 85L184 67L213 77L230 97L218 117L190 114L180 135L157 124L147 102ZM163 139L188 139L201 160L187 195L170 189L156 164ZM217 207L239 202L252 218L235 230L215 223Z"
                    fill="currentColor"
                    opacity=".12"
                />
            </svg>
            <span className="global-signal-ring" />
            <span className="global-signal-ring global-signal-ring-two" />
            <span className="global-orbit-track">
                <b />
            </span>
            <span className="global-orbit-track global-orbit-track-two">
                <b />
            </span>
        </div>
    );
}

export function PlayDecoration() {
    return (
        <div className="story-play-decoration" aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="none">
                <circle cx="100" cy="100" r="91" stroke="currentColor" strokeWidth="2" />
                <circle cx="100" cy="100" r="72" stroke="currentColor" strokeWidth="10" />
                <path d="M83 65L137 100L83 135Z" fill="currentColor" />
            </svg>
        </div>
    );
}

export function CrosshairDecoration() {
    return (
        <div className="story-crosshair-decoration" aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="none" stroke="currentColor">
                <circle cx="100" cy="100" r="70" strokeWidth="3" />
                <circle cx="100" cy="100" r="44" strokeWidth="8" />
                <path d="M100 8V64M100 136V192M8 100H64M136 100H192" strokeWidth="5" />
                <circle cx="100" cy="100" r="7" fill="currentColor" stroke="none" />
            </svg>
        </div>
    );
}

export function BookDecoration() {
    return (
        <div className="story-book-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 240 190"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M120 48Q79 18 24 34V150Q77 133 120 163Q163 133 216 150V34Q161 18 120 48V163" />
                <path
                    d="M14 48V164Q74 147 120 176Q166 147 226 164V48M43 62Q75 56 99 71M43 86Q75 80 99 95M43 110Q75 104 99 119M141 71Q165 56 197 62M141 95Q165 80 197 86M141 119Q165 104 197 110"
                    strokeWidth="3"
                />
            </svg>
        </div>
    );
}

export function DetectiveDecoration() {
    return (
        <div className="story-detective-decoration" aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeLinecap="round">
                <circle cx="81" cy="80" r="55" strokeWidth="10" />
                <circle cx="81" cy="80" r="40" strokeWidth="2" />
                <path d="M121 121L176 176" strokeWidth="22" />
                <path d="M53 72A30 30 0 0 1 75 51" strokeWidth="5" />
            </svg>
        </div>
    );
}

export function CrownDecoration() {
    return (
        <div className="story-crown-decoration" aria-hidden="true">
            <svg viewBox="0 0 200 160" fill="none" stroke="currentColor" strokeLinejoin="round">
                <path d="M29 111L17 39L65 72L100 18L135 72L183 39L171 111Z" strokeWidth="7" />
                <path d="M33 132H167" strokeWidth="9" strokeLinecap="round" />
                <circle cx="17" cy="30" r="8" fill="currentColor" stroke="none" />
                <circle cx="100" cy="12" r="8" fill="currentColor" stroke="none" />
                <circle cx="183" cy="30" r="8" fill="currentColor" stroke="none" />
            </svg>
        </div>
    );
}

export function PersonDecoration() {
    return (
        <div className="story-person-decoration" aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="currentColor">
                <circle cx="100" cy="59" r="37" />
                <path d="M25 181V166C25 130 56 110 100 110S175 130 175 166V181Z" />
            </svg>
        </div>
    );
}

export function BlueprintDecoration() {
    return (
        <div className="story-blueprint-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 240 200"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M29 22H211V169H29Z" strokeWidth="4" />
                <path
                    d="M59 23V168M89 23V168M119 23V168M149 23V168M179 23V168M30 51H210M30 81H210M30 111H210M30 141H210"
                    strokeWidth="1"
                />
                <path d="M60 137V59H116V105H180V137Z" strokeWidth="5" />
                <path
                    d="M60 174V187M180 174V187M61 181H179M15 59H24M15 137H24M19 60V136"
                    strokeWidth="2"
                />
                <circle cx="116" cy="59" r="6" fill="currentColor" stroke="none" />
                <circle cx="180" cy="105" r="6" fill="currentColor" stroke="none" />
            </svg>
        </div>
    );
}

export function MicrophoneDecoration() {
    return (
        <div className="story-microphone-decoration" aria-hidden="true">
            <svg viewBox="0 0 200 220" fill="none" stroke="currentColor" strokeLinecap="round">
                <rect x="66" y="16" width="68" height="119" rx="34" strokeWidth="8" />
                <path
                    d="M46 103V110C46 145 69 163 100 163S154 145 154 110V103M100 164V198M70 202H130"
                    strokeWidth="8"
                />
                <path
                    d="M68 62H89M111 62H132M68 82H89M111 82H132M68 102H89M111 102H132"
                    strokeWidth="4"
                />
            </svg>
        </div>
    );
}

export function ChartDecoration() {
    return (
        <div className="story-chart-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 220 200"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M24 22V176H202" strokeWidth="4" />
                <path d="M54 150V116M96 150V87M138 150V105M180 150V57" strokeWidth="16" />
                <path d="M45 87L88 55L130 70L185 24" strokeWidth="5" />
                <circle cx="45" cy="87" r="5" fill="currentColor" />
                <circle cx="88" cy="55" r="5" fill="currentColor" />
                <circle cx="130" cy="70" r="5" fill="currentColor" />
                <circle cx="185" cy="24" r="5" fill="currentColor" />
            </svg>
        </div>
    );
}

export function PieDecoration() {
    return (
        <div className="story-pie-decoration" aria-hidden="true">
            <svg
                viewBox="0 0 200 200"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M90 100V28A72 72 0 1 0 162 100Z" />
                <path d="M108 82V10A72 72 0 0 1 180 82Z" fill="currentColor" fillOpacity=".18" />
            </svg>
        </div>
    );
}

export function ThoughtDecoration() {
    return (
        <div className="story-thought-decoration" aria-hidden="true">
            <svg viewBox="0 0 220 200" fill="none" stroke="currentColor" strokeWidth="5">
                <path d="M52 126C22 126 10 97 25 76C15 48 40 24 65 29C80 7 111 9 128 25C157 10 186 29 185 52C215 61 215 99 192 110C187 138 154 147 133 132C108 151 75 145 65 128Z" />
                <circle cx="61" cy="163" r="13" />
                <circle cx="34" cy="188" r="7" />
                <circle cx="77" cy="80" r="5" fill="currentColor" stroke="none" />
                <circle cx="112" cy="80" r="5" fill="currentColor" stroke="none" />
                <circle cx="147" cy="80" r="5" fill="currentColor" stroke="none" />
            </svg>
        </div>
    );
}

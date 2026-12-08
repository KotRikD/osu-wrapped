import { ExternalArrowIcon } from '@/shared/ui';

const SPONSOR_URL = 'https://lazer.play-osu.pro';
const SPONSOR_LOGO_URL = 'https://lazer.play-osu.pro/playosu-pro-logo.svg';

/** Top sponsorship bar attributing play-osu.pro with logo and outbound link. */
export function SponsorBanner() {
    return (
        <aside className="sponsor-banner" aria-label="Sponsor">
            <a
                className="sponsor-banner-link"
                href={SPONSOR_URL}
                target="_blank"
                rel="noopener noreferrer"
            >
                <span className="sponsor-banner-label">Sponsored by</span>
                <img
                    className="sponsor-banner-logo"
                    src={SPONSOR_LOGO_URL}
                    alt="play-osu.pro"
                    width={107}
                    height={20}
                    decoding="async"
                />
                <span className="sponsor-banner-domain">
                    <span>lazer.play-osu.pro</span>
                    <ExternalArrowIcon size={12} />
                </span>
            </a>
        </aside>
    );
}

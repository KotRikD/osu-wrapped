import { modIconUrl } from '@/shared/config';

export interface ModIconsProps {
    mods: ReadonlyArray<string>;
}

/** Render official osu! mod SVG badges for a list of mod acronyms. */
export function ModIcons({ mods }: ModIconsProps) {
    const resolved = mods
        .map((mod) => ({ mod, src: modIconUrl(mod) }))
        .filter((entry): entry is { mod: string; src: string } => entry.src !== null);

    if (resolved.length === 0) {
        return null;
    }

    return (
        <>
            {resolved.map(({ mod, src }) => (
                <img
                    key={mod}
                    className="favorite-mod-icon"
                    src={src}
                    alt=""
                    width={60}
                    height={42}
                />
            ))}
        </>
    );
}

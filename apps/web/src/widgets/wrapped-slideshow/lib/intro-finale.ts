export type AnimationPush = (
    el: Element | null,
    frames: Keyframe[],
    dur?: number,
    easing?: string
) => void;

function makeFinaleShards(finale: HTMLDivElement, mobile: boolean, push: AnimationPush) {
    for (let n = 0; n < (mobile ? 3 : 6); n++) {
        const ring = document.createElement('div');
        ring.className = 'story-finale-ring';
        finale.prepend(ring);
        const start = n * 0.1;
        push(ring, [
            { opacity: 0, transform: 'scale(.2)' },
            { opacity: 0, offset: start },
            { opacity: 0.6, transform: 'scale(.5)', offset: start + 0.12 },
            { opacity: 0, transform: 'scale(3.8)', offset: Math.min(0.99, start + 0.48) },
            { opacity: 0 }
        ]);
    }

    const glass = document.createElement('div');
    glass.className = 'story-finale-glass';
    glass.setAttribute('aria-hidden', 'true');
    finale.append(glass);

    const shardCount = mobile ? 8 : 18;
    for (let shard = 0; shard < shardCount; shard++) {
        const angle = (shard * Math.PI * 2) / shardCount;
        const nextAngle = ((shard + 1) * Math.PI * 2) / shardCount;
        const pts = [
            [50, 50],
            [50 + Math.cos(angle) * 90, 50 + Math.sin(angle) * 90],
            [50 + Math.cos(nextAngle) * 90, 50 + Math.sin(nextAngle) * 90]
        ];
        const poly = pts.map(([x, y]) => `${x}% ${y}%`).join(',');
        const el = document.createElement('div');
        el.className = 'story-glass-shard';
        el.style.clipPath = `polygon(${poly})`;
        glass.append(el);

        const dir = angle + Math.PI / shardCount;
        const dist = (mobile ? 100 : 180) + (shard % 4) * 65;
        const sign = shard % 2 ? 1 : -1;
        const midX = Math.cos(dir) * dist * 0.35;
        const midY = Math.sin(dir) * dist * 0.35;
        const endX = Math.cos(dir) * dist;
        const endY = Math.sin(dir) * dist;
        push(el, [
            { opacity: 0, transform: 'translate(0,0) rotate(0deg)' },
            { opacity: 0, offset: 11.72 / 13 },
            { opacity: 0.85, transform: 'translate(0,0) rotate(0deg)', offset: 11.76 / 13 },
            {
                opacity: 0.6,
                transform: `translate(${midX}px,${midY}px) rotate(${sign * 7}deg)`,
                offset: 11.96 / 13
            },
            {
                opacity: 0,
                transform: `translate(${endX}px,${endY}px) rotate(${sign * 36}deg)`
            }
        ]);
    }
}

export function appendFinaleElements(
    shell: HTMLElement,
    mobile: boolean,
    makePusher: (animations: Animation[], dur: number) => AnimationPush
): { intro: HTMLDivElement; animations: Animation[] } {
    const finale = document.createElement('div');
    finale.className = 'story-intro story-finale';
    const aura = document.createElement('div');
    aura.className = 'story-finale-aura';
    const copy = document.createElement('div');
    copy.className = 'story-finale-copy';
    const line1 = document.createElement('span');
    line1.textContent = 'ONE MORE TRY.';
    const line2 = document.createElement('strong');
    line2.textContent = 'ONE UNFORGETTABLE YEAR.';
    const line3 = document.createElement('b');
    line3.textContent = '2026';
    copy.append(line1, line2, line3);
    const curtain = document.createElement('div');
    curtain.className = 'story-finale-curtain';
    finale.append(aura, copy, curtain);

    const animations: Animation[] = [];
    const push = makePusher(animations, 13000);
    push(finale, [{ opacity: 1 }, { opacity: 1, offset: 0.975 }, { opacity: 0 }]);
    push(aura, [
        { opacity: 0.1, transform: 'scale(.4)' },
        { opacity: 0.5, transform: 'scale(1)', offset: 0.5 },
        { opacity: 1, transform: 'scale(1.6)', offset: 0.92 },
        { opacity: 0, transform: 'scale(3)' }
    ]);
    push(line1, [
        { opacity: 0, transform: 'translate3d(0,25px,0)' },
        { opacity: 1, transform: 'translate3d(0,0,0)', offset: 0.12 },
        { opacity: 1, transform: 'translate3d(0,0,0)', offset: 0.28 },
        { opacity: 0, transform: 'translate3d(0,0,0)', offset: 0.37 },
        { opacity: 0, transform: 'translate3d(0,0,0)' }
    ]);
    push(line2, [
        { opacity: 0 },
        { opacity: 0, offset: 0.3 },
        { opacity: 1, transform: 'scale(.95)', offset: 0.43 },
        { opacity: 1, transform: 'scale(1)', offset: 0.65 },
        { opacity: 0, transform: 'scale(1.15)', offset: 0.75 },
        { opacity: 0 }
    ]);
    push(line3, [
        { opacity: 0 },
        { opacity: 0, offset: 0.68 },
        { opacity: 1, transform: 'scale(.7)', offset: 0.77 },
        { opacity: 1, transform: 'scale(1)', offset: 0.92 },
        { opacity: 0, transform: 'scale(3)' }
    ]);

    makeFinaleShards(finale, mobile, push);
    push(curtain, [
        { opacity: 0 },
        { opacity: 0, offset: 0.96 },
        { opacity: 1, offset: 0.98 },
        { opacity: 0 }
    ]);
    const ink = getComputedStyle(shell).getPropertyValue('--story-ink').trim();
    for (const control of shell.querySelectorAll(
        '.story-top,.story-bottom,.story-progress button'
    )) {
        push(control, [{ color: '#fff' }, { color: '#fff', offset: 0.96 }, { color: ink }]);
    }
    shell.append(finale);
    return { intro: finale, animations };
}

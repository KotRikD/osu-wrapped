import { type AnimationPush, appendFinaleElements } from './intro-finale';

export interface IntroSequenceHandle {
    setTime(ms: number): void;
    pause(): void;
    remove(): void;
}

function makeAnimationPusher(animations: Animation[], defaultDuration: number): AnimationPush {
    return (el, frames, dur = defaultDuration, easing) => {
        if (!el || typeof el.animate !== 'function') return;
        const anim = el.animate(frames, { duration: dur, fill: 'both', easing });
        anim.pause();
        animations.push(anim);
    };
}

function appendOpeningRingsAndSparks(intro: HTMLDivElement, mobile: boolean, push: AnimationPush) {
    for (let ring = 0; ring < (mobile ? 2 : 3); ring++) {
        const el = document.createElement('div');
        el.className = 'story-intro-ring';
        intro.prepend(el);
        const start = 0.06 + ring * 0.13;
        push(el, [
            { opacity: 0, transform: 'scale(.35)' },
            { opacity: 0, transform: 'scale(.35)', offset: start },
            { opacity: 0.65, transform: 'scale(.65)', offset: start + 0.08 },
            { opacity: 0, transform: 'scale(2.7)', offset: 0.72 + ring * 0.025 },
            { opacity: 0, transform: 'scale(3)' }
        ]);
    }

    const orbitCount = mobile ? 4 : 8;
    for (let dot = 0; dot < orbitCount; dot++) {
        const orbit = document.createElement('div');
        orbit.className = 'story-intro-orbit';
        orbit.append(document.createElement('i'));
        intro.prepend(orbit);
        const angle = dot * (mobile ? 90 : 45);
        push(orbit, [
            { opacity: 0, transform: `rotate(${angle}deg) scale(1.6)` },
            { opacity: 0.75, transform: `rotate(${angle + 60}deg) scale(1)`, offset: 0.3 },
            { opacity: 0.8, transform: `rotate(${angle + 140}deg) scale(.8)`, offset: 0.63 },
            { opacity: 0, transform: `rotate(${angle + 170}deg) scale(2.7)`, offset: 0.76 },
            { opacity: 0 }
        ]);
    }

    const sparkCount = mobile ? 6 : 16;
    for (let spark = 0; spark < sparkCount; spark++) {
        const el = document.createElement('div');
        el.className = 'story-intro-spark';
        intro.prepend(el);
        const angle = (spark * Math.PI * 2) / sparkCount;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        push(el, [
            { opacity: 0, transform: `translate(${x * 90}px,${y * 90}px) scale(.3)` },
            { opacity: 0, offset: 0.53 },
            {
                opacity: 0.9,
                transform: `translate(${x * 150}px,${y * 150}px) scale(1)`,
                offset: 0.6
            },
            {
                opacity: 0,
                transform: `translate(${x * 650}px,${y * 650}px) scale(.2)`,
                offset: 0.76
            },
            { opacity: 0 }
        ]);
    }
}

function appendOpeningElements(
    shell: HTMLElement,
    mobile: boolean
): {
    intro: HTMLDivElement;
    animations: Animation[];
} {
    const intro = document.createElement('div');
    intro.className = 'story-intro';
    const glow = document.createElement('div');
    glow.className = 'story-intro-glow';
    const logoWrap = document.createElement('div');
    logoWrap.className = 'story-intro-logo';
    const logoImg = document.createElement('img');
    logoImg.src = '/images/osu-intro-logo.svg';
    logoImg.alt = 'osu!';
    logoImg.width = 200;
    logoImg.height = 200;
    logoWrap.append(logoImg);
    const flash = document.createElement('div');
    flash.className = 'story-intro-flash';
    intro.append(glow, logoWrap, flash);

    const animations: Animation[] = [];
    const push = makeAnimationPusher(animations, 4200);
    push(intro, [
        { backgroundColor: '#15101e' },
        { backgroundColor: '#15101e', offset: 0.72 },
        { backgroundColor: 'transparent', offset: 0.75 },
        { backgroundColor: 'transparent' }
    ]);
    push(
        logoWrap,
        [
            { opacity: 0, transform: 'scale(.35)' },
            { opacity: 1, transform: 'scale(1.04)', offset: 0.22 },
            { transform: 'scale(1)', offset: 0.4 },
            { transform: 'scale(.94)', offset: 0.6 },
            { transform: 'scale(1.12)', offset: 0.72 },
            { transform: 'scale(.98)', offset: 0.82 },
            { opacity: 1, transform: 'scale(1.2)', offset: 0.91 },
            { opacity: 0, transform: mobile ? 'scale(2.2)' : 'scale(3.4)' }
        ],
        3150,
        'cubic-bezier(.2,.7,.2,1)'
    );
    push(flash, [
        { opacity: 0 },
        { opacity: 0, offset: 0.7 },
        { opacity: 1, offset: 0.75, easing: 'ease-out' },
        { opacity: 0 }
    ]);
    push(glow, [
        { opacity: 0, transform: 'scale(.4)' },
        { opacity: 0.8, transform: 'scale(1)', offset: 0.35 },
        { opacity: 1, transform: 'scale(1.3)', offset: 0.65 },
        { opacity: 0, transform: 'scale(2)', offset: 0.76 },
        { opacity: 0 }
    ]);

    appendOpeningRingsAndSparks(intro, mobile, push);
    const controlInk = getComputedStyle(shell).getPropertyValue('--story-ink').trim();
    for (const control of shell.querySelectorAll(
        '.story-top,.story-bottom,.story-progress button'
    )) {
        push(control, [
            { color: '#fff' },
            { color: '#fff', offset: 0.75, easing: 'ease-out' },
            { color: controlInk }
        ]);
    }
    shell.append(intro);
    return { intro, animations };
}

/** Build and scrub Web Animations API layers for the opening (`triangles`) or finale (`circles`) intro. */
export function startIntroSequence(
    shell: HTMLElement,
    kind: 'opening' | 'final',
    mobile: boolean
): IntroSequenceHandle {
    shell.querySelector('.story-intro')?.remove();
    shell.classList.add('story-animation-active');
    const built =
        kind === 'opening'
            ? appendOpeningElements(shell, mobile)
            : appendFinaleElements(shell, mobile, makeAnimationPusher);

    return {
        setTime(ms: number) {
            for (const anim of built.animations) anim.currentTime = ms;
        },
        pause() {
            for (const anim of built.animations) anim.pause();
        },
        remove() {
            shell.classList.remove('story-animation-active');
            built.intro.remove();
            for (const anim of built.animations) anim.cancel();
        }
    };
}

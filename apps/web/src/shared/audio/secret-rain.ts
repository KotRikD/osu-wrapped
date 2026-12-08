import { unitRandom } from './sfx-helpers';

const SECRET_COLORS = ['#fa82b5', '#8edcff', '#ffd46b', '#b7e58b', '#ffffff'] as const;

interface SecretParticle {
    sprite: HTMLCanvasElement;
    x: number;
    y: number;
    scale: number;
    speed: number;
}

function createSecretSprites(): HTMLCanvasElement[] {
    const sprites: HTMLCanvasElement[] = [];
    for (const text of ['🫵', '727']) {
        const palette = text === '🫵' ? ['#ffffff'] : SECRET_COLORS;
        for (const color of palette) {
            const sprite = document.createElement('canvas');
            sprite.width = 100;
            sprite.height = 64;
            const paint = sprite.getContext('2d');
            if (!paint) continue;
            paint.font = '800 40px "Torus", sans-serif';
            paint.textAlign = 'center';
            paint.textBaseline = 'middle';
            paint.fillStyle = color;
            paint.fillText(text, 50, 32);
            sprites.push(sprite);
        }
    }
    return sprites;
}

function bindTopLayerCanvas(canvas: HTMLCanvasElement): () => void {
    const topLayer = typeof canvas.showPopover === 'function';
    if (topLayer) canvas.setAttribute('popover', 'manual');
    let lastDialog: Element | null = null;
    const bringForward = () => {
        const dialog = [...document.querySelectorAll('dialog[open]')].at(-1) ?? null;
        if (topLayer) {
            if (lastDialog !== dialog || !canvas.matches(':popover-open')) {
                if (canvas.matches(':popover-open')) canvas.hidePopover();
                canvas.showPopover();
            }
        } else {
            const parent = dialog ?? document.body;
            if (canvas.parentElement !== parent) parent.append(canvas);
        }
        lastDialog = dialog;
    };
    bringForward();
    const layers = new MutationObserver(bringForward);
    layers.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['open']
    });
    return () => {
        layers.disconnect();
        if (topLayer && canvas.matches(':popover-open')) canvas.hidePopover();
    };
}

function spawnParticle(
    sprites: ReadonlyArray<HTMLCanvasElement>,
    reduced: boolean
): SecretParticle {
    const useEmoji = unitRandom() < 0.5;
    const sprite = useEmoji
        ? sprites[0]!
        : sprites[1 + Math.floor(unitRandom() * (sprites.length - 1))]!;
    return {
        sprite,
        x: unitRandom() * window.innerWidth,
        y: -60,
        scale: reduced ? 0.7 : 0.65 + unitRandom() * 0.35,
        speed: reduced ? 60 : 130 + unitRandom() * 140
    };
}

function stepParticles(
    ctx: CanvasRenderingContext2D,
    particles: SecretParticle[],
    dt: number
): void {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (let i = particles.length - 1; i >= 0; i--) {
        const particle = particles[i]!;
        particle.y += particle.speed * dt;
        if (particle.y > window.innerHeight + 64) {
            particles.splice(i, 1);
            continue;
        }
        ctx.drawImage(
            particle.sprite,
            particle.x - 50 * particle.scale,
            particle.y,
            100 * particle.scale,
            64 * particle.scale
        );
    }
}

function launchSecretOverlay(opts: {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    audioUrl: string;
    stopPrevious: (() => void) | null;
    registerStop: (fn: (() => void) | null) => void;
}): void {
    const { canvas, ctx, audioUrl, stopPrevious, registerStop } = opts;
    stopPrevious?.();
    const releaseLayer = bindTopLayerCanvas(canvas);
    const audio = new Audio(audioUrl);
    audio.volume = 0.7;
    const sprites = createSecretSprites();
    const particles: SecretParticle[] = [];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let last = 0;
    let spawn = 0;
    let ended = false;
    let fadeTimer: ReturnType<typeof setTimeout> | undefined;

    const resize = () => {
        canvas.width = Math.round(window.innerWidth);
        canvas.height = Math.round(window.innerHeight);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    const cleanup = (restart = false) => {
        if (ended) return;
        ended = true;
        cancelAnimationFrame(frame);
        clearTimeout(timeout);
        clearTimeout(fadeTimer);
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        releaseLayer();
        canvas.remove();
        if (!restart) window.dispatchEvent(new Event('osu-wrapped:secret-end'));
        window.removeEventListener('resize', resize);
        document.removeEventListener('visibilitychange', onHidden);
        document.removeEventListener('keydown', onEscape, true);
        registerStop(null);
    };

    const fade = () => {
        if (ended || fadeTimer !== undefined) return;
        canvas.classList.add('secret-727-fading');
        fadeTimer = setTimeout(() => cleanup(false), 850);
    };
    const onHidden = () => {
        if (document.hidden) cleanup(false);
    };
    const onEscape = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopImmediatePropagation();
            cleanup(false);
        }
    };

    const tick = (time: number) => {
        if (last && time - last < 1000 / 30) {
            frame = requestAnimationFrame(tick);
            return;
        }
        const dt = last ? Math.min((time - last) / 1000, 0.075) : 0;
        last = time;
        spawn += dt;
        if (spawn >= (reduced ? 0.3 : 0.09)) {
            spawn = 0;
            if (particles.length < (reduced ? 12 : 40) && sprites.length > 1) {
                particles.push(spawnParticle(sprites, reduced));
            }
        }
        stepParticles(ctx, particles, dt);
        frame = requestAnimationFrame(tick);
    };

    const timeout = setTimeout(fade, 30_000);
    registerStop(() => cleanup(true));
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onHidden);
    document.addEventListener('keydown', onEscape, true);
    window.dispatchEvent(new Event('osu-wrapped:secret-start'));
    audio.addEventListener('ended', fade, { once: true });
    audio.addEventListener('error', () => cleanup(false), { once: true });
    audio.play().catch(() => cleanup(false));
    frame = requestAnimationFrame(tick);
}

/** Install the undisclosed `window.secret()` console easter egg using `/sounds/wysi.mp3`. */
export function installSecret({
    audioUrl = '/sounds/wysi.mp3'
}: { audioUrl?: string } = {}): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return () => undefined;
    }
    let stopActive: (() => void) | null = null;

    function runSecret(): string {
        const canvas = document.createElement('canvas');
        canvas.className = 'secret-727-rain';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.append(canvas);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            canvas.remove();
            return 'Unavailable';
        }
        launchSecretOverlay({
            canvas,
            ctx,
            audioUrl,
            stopPrevious: stopActive,
            registerStop: (fn) => {
                stopActive = fn;
            }
        });
        return 'WYSI!';
    }

    Object.defineProperty(window, 'secret', { configurable: true, value: runSecret });
    return () => {
        stopActive?.();
    };
}

import {
    type CanvasPainter,
    type ImageDrawOptions,
    MODE_DISPLAY_NAMES,
    RECAP_COLORS,
    RECAP_GRADE_COLORS,
    type TextDrawOptions,
    type WrapTextOptions,
    findPeakActivityMonth,
    formatRecapDate,
    formatRecapNumber,
    normalizeRecapGrade
} from './canvas-format';

export {
    type CanvasPainter,
    type ImageDrawOptions,
    MODE_DISPLAY_NAMES,
    RECAP_COLORS,
    RECAP_GRADE_COLORS,
    type TextDrawOptions,
    type WrapTextOptions,
    findPeakActivityMonth,
    formatRecapDate,
    formatRecapNumber,
    normalizeRecapGrade
};

const DEFAULT_FONT = '"Torus", "Segoe UI", system-ui, sans-serif';

function drawTextOnCtx(
    ctx: CanvasRenderingContext2D,
    value: unknown,
    coords: { x: number; y: number },
    opts: TextDrawOptions = {}
): void {
    const size = opts.size ?? 24;
    const weight = opts.weight ?? 400;
    const maxWidth = opts.maxWidth ?? 1000;
    const family = opts.fontFamily ?? DEFAULT_FONT;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = opts.color ?? RECAP_COLORS.white;
    let label = String(value ?? '');
    while (label.length > 1 && ctx.measureText(label).width > maxWidth) {
        label = `${label.slice(0, -2)}…`;
    }
    ctx.fillText(label, coords.x, coords.y);
}

function drawWrappedOnCtx(ctx: CanvasRenderingContext2D, opts: WrapTextOptions): void {
    const size = opts.size ?? 16;
    const color = opts.color ?? RECAP_COLORS.muted;
    const maxLines = opts.maxLines ?? 2;
    const lineHeight = opts.lineHeight ?? size + 6;
    const words = String(opts.value ?? '').split(/\s+/);
    let current = '';
    let row = 0;

    for (let i = 0; i < words.length; i++) {
        const word = words[i] ?? '';
        ctx.font = `400 ${size}px ${DEFAULT_FONT}`;
        if (current && ctx.measureText(`${current} ${word}`).width > opts.width) {
            if (row === maxLines - 1) {
                current += ` ${words.slice(i).join(' ')}`;
                break;
            }
            drawTextOnCtx(
                ctx,
                current,
                { x: opts.x, y: opts.y + row * lineHeight },
                { size, color, maxWidth: opts.width }
            );
            row++;
            current = word;
        } else {
            current += (current ? ' ' : '') + word;
        }
    }
    if (current) {
        drawTextOnCtx(
            ctx,
            current,
            { x: opts.x, y: opts.y + row * lineHeight },
            { size, color, maxWidth: opts.width }
        );
    }
}

function drawClippedImgOnCtx(ctx: CanvasRenderingContext2D, opts: ImageDrawOptions): void {
    const { img, x, y, w, h } = opts;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const scale = (opts.contain ? Math.min : Math.max)(w / img.naturalWidth, h / img.naturalHeight);
    const iw = img.naturalWidth * scale;
    const ih = img.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    if (opts.circle) {
        ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
    } else {
        ctx.roundRect(x, y, w, h, opts.radius ?? 10);
    }
    ctx.clip();
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    ctx.restore();
}

export function createCanvasPainter(ctx: CanvasRenderingContext2D): CanvasPainter {
    return {
        ctx,
        text: (value, x, y, opts) => drawTextOnCtx(ctx, value, { x, y }, opts),
        right: (value, x, y, opts) => {
            ctx.save();
            ctx.textAlign = 'right';
            drawTextOnCtx(ctx, value, { x, y }, opts);
            ctx.restore();
        },
        wrap: (opts) => drawWrappedOnCtx(ctx, opts),
        box: ({ x, y, w, h, fill = '#241d2d' }) => {
            ctx.fillStyle = fill;
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, 18);
            ctx.fill();
        },
        line: ({ x, y, w, stroke = '#ffffff18' }) => {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + w, y);
            ctx.stroke();
        },
        vertical: (x, y, h) => {
            ctx.strokeStyle = '#ffffff18';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + h);
            ctx.stroke();
        },
        image: (opts) => drawClippedImgOnCtx(ctx, opts),
        clubIcon: ({ iconPath, x, y, size, color }) => {
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(size / 100, size / 100);
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(50, 50, 43, 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke(new Path2D(iconPath));
            ctx.restore();
        },
        mappingIcon: ({ artwork, x, y, size, color }) => {
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(x, y, size, size, Math.round(size * 0.23));
            ctx.stroke();
            const pad = size * 0.2;
            const innerScale = (size - pad * 2) / 24;
            ctx.translate(x + pad, y + pad);
            ctx.scale(innerScale, innerScale);
            ctx.translate(artwork.x, artwork.y);
            ctx.lineWidth = 1.8;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke(new Path2D(artwork.path));
            ctx.restore();
        }
    };
}

export function drawCircleProfileAvatar(
    painter: CanvasPainter,
    opts: {
        img: HTMLImageElement | null | undefined;
        name: string;
        x: number;
        y: number;
        size: number;
    }
): void {
    const { ctx } = painter;
    ctx.save();
    ctx.beginPath();
    ctx.arc(opts.x + opts.size / 2, opts.y + opts.size / 2, opts.size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#68445f';
    ctx.fillRect(opts.x, opts.y, opts.size, opts.size);
    if (opts.img) {
        painter.image({
            img: opts.img,
            x: opts.x,
            y: opts.y,
            w: opts.size,
            h: opts.size,
            circle: true
        });
    } else {
        ctx.textAlign = 'center';
        painter.text(
            [...String(opts.name || '?')][0]?.toUpperCase() ?? '?',
            opts.x + opts.size / 2,
            opts.y + opts.size * 0.7,
            {
                size: opts.size * 0.5,
                color: RECAP_COLORS.white,
                weight: 600,
                maxWidth: opts.size - 4
            }
        );
    }
    ctx.restore();
}

import js from '@eslint/js';
import betterMaxParams from 'eslint-plugin-better-max-params';
import sonarjs from 'eslint-plugin-sonarjs';
import path from 'node:path';
import tseslint from 'typescript-eslint';

const FSD_LAYERS = { shared: 0, entities: 1, features: 2, widgets: 3, views: 4, app: 5 };
const CROSS_SLICE_FORBIDDEN = new Set(['entities', 'features', 'widgets', 'views']);

function parseWebPath(relPath) {
    const parts = relPath.split('/');
    const layer = parts[0];
    if (!(layer in FSD_LAYERS)) return null;
    const slice = layer === 'app' ? 'app' : (parts[1] ?? '');
    return { layer, slice, parts };
}

function resolveImportTarget(filePath, webSrcRoot, spec) {
    if (spec.startsWith('@/')) {
        return { isRelative: false, targetRel: spec.slice(2) };
    }
    if (spec.startsWith('.')) {
        const resolved = path.resolve(path.dirname(filePath), spec);
        const rel = path.relative(webSrcRoot, resolved).replace(/\\/g, '/');
        return { isRelative: true, targetRel: rel };
    }
    return null;
}

function checkFsdImport(context, node, spec) {
    const filename = context.filename.replace(/\\/g, '/');
    const marker = '/apps/web/src/';
    const idx = filename.indexOf(marker);
    if (idx === -1 || filename.includes('/test/')) return;

    const webSrcRoot = filename.slice(0, idx + marker.length - 1);
    const fromRel = filename.slice(idx + marker.length);
    const from = parseWebPath(fromRel);
    if (!from) return;

    if (from.layer === 'shared' && spec.startsWith('@osu-wrapped/domain')) {
        context.report({
            node,
            message: `FSD: shared layer must not depend on domain logic ("${spec}").`
        });
        return;
    }

    const resolved = resolveImportTarget(filename, webSrcRoot, spec);
    if (!resolved) return;
    const to = parseWebPath(resolved.targetRel);
    if (!to) return;

    const outsideSameSlice = to.layer !== from.layer || to.slice !== from.slice;
    if (FSD_LAYERS[to.layer] > FSD_LAYERS[from.layer]) {
        context.report({
            node,
            message: `FSD: upward layer import "${from.layer}" -> "${to.layer}" ("${spec}") is forbidden.`
        });
        return;
    }
    if (to.layer === from.layer && CROSS_SLICE_FORBIDDEN.has(from.layer) && outsideSameSlice) {
        context.report({
            node,
            message: `FSD: cross-slice import "${from.layer}/${from.slice}" -> "${to.layer}/${to.slice}" is forbidden.`
        });
        return;
    }
    if (outsideSameSlice && resolved.isRelative) {
        context.report({
            node,
            message: `FSD: use "@/" alias instead of relative import across slice boundary ("${spec}").`
        });
        return;
    }
    if (outsideSameSlice && to.layer !== 'app' && to.parts.length > 2) {
        context.report({
            node,
            message: `FSD: import "${to.layer}/${to.slice}" via its public API instead of deep path "${spec}".`
        });
    }
}

const fsdPlugin = {
    rules: {
        'enforce-boundaries': {
            meta: { type: 'problem', schema: [] },
            create(context) {
                const check = (node) => {
                    if (node.source && typeof node.source.value === 'string') {
                        checkFsdImport(context, node.source, node.source.value);
                    }
                };
                return {
                    ImportDeclaration: check,
                    ExportNamedDeclaration: check,
                    ExportAllDeclaration: check
                };
            }
        }
    }
};

export default tseslint.config(
    {
        ignores: [
            '**/node_modules/**',
            '**/dist/**',
            '**/.next/**',
            '**/.turbo/**',
            '**/next-env.d.ts',
            '**/drizzle/**',
            'coverage/**',
            '.superpowers/**',
            'docs/**'
        ]
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    sonarjs.configs.recommended,
    {
        plugins: {
            'better-max-params': betterMaxParams,
            fsd: fsdPlugin
        },
        rules: {
            '@typescript-eslint/no-unused-vars': [
                'error',
                { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
            ],
            '@typescript-eslint/no-explicit-any': 'warn',
            'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
            'max-lines-per-function': [
                'error',
                { max: 100, skipBlankLines: true, skipComments: true }
            ],
            'better-max-params/better-max-params': [
                'error',
                {
                    constructor: 10,
                    func: 4
                }
            ],
            'sonarjs/todo-tag': 'warn',
            'fsd/enforce-boundaries': 'error'
        }
    },
    {
        files: ['eslint.config.mjs'],
        rules: {
            'sonarjs/no-hardcoded-passwords': 'off'
        }
    },
    {
        files: ['**/*.test.ts', '**/*.test.tsx', '**/test/**/*.ts'],
        rules: {
            'max-lines': 'off',
            'max-lines-per-function': 'off',
            'sonarjs/no-duplicate-string': 'off',
            'sonarjs/no-hardcoded-passwords': 'off',
            'fsd/enforce-boundaries': 'off'
        }
    }
);

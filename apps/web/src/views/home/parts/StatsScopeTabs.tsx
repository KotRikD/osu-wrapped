import type { KeyboardEvent } from 'react';

export interface StatsScopeTabsProps {
    statsView: 'user' | 'global';
    onChange: (nextView: 'user' | 'global') => void;
}

/** Accessible `Your Stats` / `Global Stats` segmented tab switcher. */
export function StatsScopeTabs({ statsView, onChange }: StatsScopeTabsProps) {
    const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            return;
        }
        event.preventDefault();
        if (event.key === 'Home') {
            onChange('user');
        } else if (event.key === 'End') {
            onChange('global');
        } else {
            onChange(statsView === 'user' ? 'global' : 'user');
        }
    };

    return (
        <div
            className="stats-switch"
            data-view={statsView}
            role="tablist"
            aria-label="Statistics scope"
        >
            <button
                type="button"
                id="stats-tab-user"
                data-stats-view="user"
                role="tab"
                aria-controls="stats-panel"
                aria-selected={statsView === 'user'}
                tabIndex={statsView === 'user' ? 0 : -1}
                onClick={() => onChange('user')}
                onKeyDown={handleKeyDown}
            >
                Your Stats
            </button>
            <button
                type="button"
                id="stats-tab-global"
                data-stats-view="global"
                role="tab"
                aria-controls="stats-panel"
                aria-selected={statsView === 'global'}
                tabIndex={statsView === 'global' ? 0 : -1}
                onClick={() => onChange('global')}
                onKeyDown={handleKeyDown}
            >
                Global Stats
            </button>
        </div>
    );
}

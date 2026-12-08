'use client';

import { apiClient } from '@/shared/api';
import { useCallback, useEffect, useState } from 'react';
import type { AdminReleaseStatus, AdminUser } from '@osu-wrapped/contracts';

export function useEarlyAccessState(onReleaseUpdated?: (status: AdminReleaseStatus) => void) {
    const [releaseInfo, setReleaseInfo] = useState<AdminReleaseStatus | null>(null);
    const [releaseBusy, setReleaseBusy] = useState(true);
    const [releaseError, setReleaseError] = useState<string | null>(null);
    const [users, setUsers] = useState<AdminUser[]>([]);
    const [userInput, setUserInput] = useState('');
    const [usersBusy, setUsersBusy] = useState(true);
    const [status, setStatus] = useState('Loading admin list…');

    const loadAll = useCallback(async () => {
        setReleaseBusy(true);
        setUsersBusy(true);
        setReleaseError(null);
        try {
            const [rel, adminUsers] = await Promise.all([
                apiClient.getAdminRelease(),
                apiClient.getAdminUsers()
            ]);
            setReleaseInfo(rel);
            setUsers(adminUsers.users);
            setStatus('Changes take effect on the next server request.');
        } catch (error) {
            const msg = error instanceof Error ? error.message : 'Unable to load admin settings.';
            setReleaseError(msg);
            setStatus(msg);
        } finally {
            setReleaseBusy(false);
            setUsersBusy(false);
        }
    }, []);

    useEffect(() => {
        loadAll().catch(() => undefined);
    }, [loadAll]);

    const toggleRelease = async () => {
        if (releaseBusy) return;
        setReleaseBusy(true);
        setReleaseError(null);
        try {
            let next: AdminReleaseStatus;
            if (releaseInfo) {
                const action = releaseInfo.publicAccess ? 'restore' : 'open';
                next = await apiClient.setAdminRelease(action);
            } else {
                next = await apiClient.getAdminRelease();
            }
            setReleaseInfo(next);
            onReleaseUpdated?.(next);
        } catch (error) {
            setReleaseError(
                error instanceof Error ? error.message : 'Unable to update release settings.'
            );
        } finally {
            setReleaseBusy(false);
        }
    };

    const mutateUser = async (action: 'add' | 'remove', target: string) => {
        if (usersBusy) return;
        setUsersBusy(true);
        setStatus('Saving…');
        try {
            const updated = await apiClient.mutateAdminUser(action, target);
            setUsers(updated.users);
            if (action === 'add') setUserInput('');
            setStatus('Admin list updated.');
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Unable to update admins.');
        } finally {
            setUsersBusy(false);
        }
    };

    return {
        releaseInfo,
        releaseBusy,
        releaseError,
        users,
        userInput,
        setUserInput,
        usersBusy,
        status,
        toggleRelease,
        mutateUser
    };
}

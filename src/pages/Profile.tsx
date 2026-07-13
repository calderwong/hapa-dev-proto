// @ts-nocheck
import React, { useEffect, useState } from 'react';
import PageContainer from '../components/PageContainer';
import type { UserProfile, SystemStats } from '../types';
import {
    DATA_MANAGEMENT_CONFIRM_PHRASE,
    buildDataManagementExportPayload,
    clearDataManagementBrowserStorage,
    createDataManagementExportFilename,
} from '../utils/dataManagement';

const Profile: React.FC = () => {
    const [profile, setProfile] = useState<UserProfile>({ displayName: '', bio: '' });
    const [stats, setStats] = useState<SystemStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [imageLoading, setImageLoading] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [dataManagementStatus, setDataManagementStatus] = useState('');
    const [clearConfirmation, setClearConfirmation] = useState('');
    const [clearIncludeSecrets, setClearIncludeSecrets] = useState(false);

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        if (!window.electronAPI) return;
        setLoading(true);
        try {
            const [p, s] = await Promise.all([
                window.electronAPI.getProfile!(),
                window.electronAPI.getSystemStats!()
            ]);
            console.log('[Profile] Loaded profile:', p);
            const loadedProfile = p || { displayName: '', bio: '' };
            setProfile(loadedProfile);
            setHasChanges(false);
            setStats(s);
        } catch (err) {
            console.error('Failed to load profile data', err);
        } finally {
            setLoading(false);
        }
    };

    // Simple direct save - pass profile explicitly to avoid closure issues
    const handleSave = async (profileToSave?: UserProfile) => {
        if (!window.electronAPI) return;
        const dataToSave = profileToSave || profile;
        setSaving(true);
        try {
            console.log('[Profile] Saving profile:', dataToSave);
            await window.electronAPI.saveProfile!(dataToSave);
            console.log('[Profile] Profile saved successfully');
            setHasChanges(false);
            window.dispatchEvent(new Event('user-profile-update'));
        } catch (err) {
            console.error('Failed to save profile', err);
        } finally {
            setSaving(false);
        }
    };
    
    // Update display name
    const handleNameChange = (e: any) => {
        const newProfile = { ...profile, displayName: e.target.value };
        setProfile(newProfile);
        setHasChanges(true);
    };
    
    // Update bio
    const handleBioChange = (e: any) => {
        const newProfile = { ...profile, bio: e.target.value };
        setProfile(newProfile);
        setHasChanges(true);
    };

    const formatBytes = (bytes: number) => {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const handleExportBrowserStorage = () => {
        try {
            const now = new Date();
            const payload = buildDataManagementExportPayload(
                {
                    localStorage: window.localStorage,
                    sessionStorage: window.sessionStorage,
                },
                { now },
            );
            const filename = createDataManagementExportFilename(now);
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            setDataManagementStatus(
                `Exported ${payload.totals.records} browser storage records (${formatBytes(payload.totals.bytes)}) to your Downloads folder as ${filename}.`,
            );
        } catch (err) {
            setDataManagementStatus(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    };

    const handleClearBrowserStorage = () => {
        if (clearConfirmation.trim() !== DATA_MANAGEMENT_CONFIRM_PHRASE) {
            setDataManagementStatus(`Type "${DATA_MANAGEMENT_CONFIRM_PHRASE}" before clearing browser storage.`);
            return;
        }

        try {
            const result = clearDataManagementBrowserStorage(
                {
                    localStorage: window.localStorage,
                    sessionStorage: window.sessionStorage,
                },
                { includeSecretLikeKeys: clearIncludeSecrets },
            );
            setClearConfirmation('');
            setDataManagementStatus(
                `Removed ${result.removedCount} browser storage keys. Preserved ${result.preservedCount} secret-like keys. Errors: ${result.errorCount}. Runtime DBs, Hypercore storage, and media files were not touched.`,
            );
        } catch (err) {
            setDataManagementStatus(`Clear failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    };

    return (
        <PageContainer title="Operator Profile" icon="account-circle">
            <div className="max-w-6xl mx-auto space-y-6">

                {/* Header / Identity Section */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="md:col-span-2">
                        <rux-card>
                            <div className="p-6 space-y-6">
                                <div className="flex items-start gap-6">
                                    <div
                                        className={`flex-shrink-0 relative group cursor-pointer transition-all duration-200 ${isDragging ? 'scale-105 ring-4 ring-astro-primary' : ''}`}
                                        onClick={() => !imageLoading && document.getElementById('avatar-upload')?.click()}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            if (!imageLoading) setIsDragging(true);
                                        }}
                                        onDragLeave={(e) => {
                                            e.preventDefault();
                                            setIsDragging(false);
                                        }}
                                        onDrop={async (e) => {
                                            e.preventDefault();
                                            setIsDragging(false);
                                            if (imageLoading) return;

                                            const file = e.dataTransfer.files?.[0];
                                            if (!file || !file.type.startsWith('image/') || !window.electronAPI?.saveProfileImage) return;

                                            try {
                                                setImageLoading(true);
                                                const reader = new FileReader();
                                                reader.onload = async () => {
                                                    const base64 = (reader.result as string).split(',')[1];
                                                    const { imageUrl } = await window.electronAPI.saveProfileImage!({
                                                        bytesBase64: base64,
                                                        mimeType: file.type
                                                    });
                                                    setProfile(prev => ({ ...prev, avatarUrl: imageUrl }));
                                                    window.dispatchEvent(new Event('user-profile-update'));
                                                    setImageLoading(false);
                                                };
                                                reader.readAsDataURL(file);
                                            } catch (err) {
                                                console.error('Failed to upload profile image via drag-and-drop', err);
                                                setImageLoading(false);
                                            }
                                        }}
                                    >
                                        <div className={`w-24 h-24 rounded-full bg-astro-surface-variant border-2 ${isDragging ? 'border-white' : 'border-astro-primary'} flex items-center justify-center overflow-hidden shadow-[0_0_15px_rgba(77,184,255,0.3)] group-hover:border-white transition-colors relative`}>
                                            {profile.avatarUrl ? (
                                                <img src={profile.avatarUrl} alt="Avatar" className={`w-full h-full object-cover transition-opacity duration-300 ${imageLoading ? 'opacity-50' : 'opacity-100'}`} />
                                            ) : (
                                                <rux-icon icon="account-circle" size="large" className="text-astro-primary"></rux-icon>
                                            )}

                                            {imageLoading && (
                                                <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                                                    <rux-progress type="indeterminate" className="w-8"></rux-progress>
                                                </div>
                                            )}
                                        </div>

                                        {!imageLoading && (
                                            <div className={`absolute inset-0 bg-black/50 rounded-full flex items-center justify-center transition-opacity ${isDragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                                                <rux-icon icon="upload" size="small" className="text-white"></rux-icon>
                                            </div>
                                        )}

                                        <input
                                            type="file"
                                            id="avatar-upload"
                                            className="hidden"
                                            accept="image/*"
                                            onChange={async (e) => {
                                                const file = e.target.files?.[0];
                                                if (!file || !window.electronAPI?.saveProfileImage) return;

                                                try {
                                                    setImageLoading(true);
                                                    const reader = new FileReader();
                                                    reader.onload = async () => {
                                                        const base64 = (reader.result as string).split(',')[1];
                                                        const { imageUrl } = await window.electronAPI.saveProfileImage!({
                                                            bytesBase64: base64,
                                                            mimeType: file.type
                                                        });
                                                        setProfile(prev => ({ ...prev, avatarUrl: imageUrl }));
                                                        window.dispatchEvent(new Event('user-profile-update'));
                                                        setImageLoading(false);
                                                    };
                                                    reader.readAsDataURL(file);
                                                } catch (err) {
                                                    console.error('Failed to upload profile image', err);
                                                    setImageLoading(false);
                                                }
                                            }}
                                        />
                                    </div>
                                    <div className="flex-grow space-y-4">
                                        <rux-input
                                            label="Display Name"
                                            placeholder="Enter your operator name"
                                            value={profile.displayName}
                                            onRuxinput={handleNameChange}
                                            className="w-full"
                                        ></rux-input>

                                        <div className="space-y-1">
                                            <label className="text-sm text-gray-400 font-medium ml-1">Operator ID (Public Key)</label>
                                            <div className="flex items-center gap-2 bg-gray-900/50 p-2 rounded border border-gray-700 font-mono text-xs text-emerald-400 break-all">
                                                <rux-icon icon="vpn-key" size="extra-small"></rux-icon>
                                                {stats?.p2pPublicKey || 'Loading key...'}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <rux-textarea
                                    label="Neural Persona (Context)"
                                    placeholder="Define who you are. This context may be used by AI agents to personalize responses."
                                    value={profile.bio || ''}
                                    onRuxinput={handleBioChange}
                                    rows={4}
                                    className="w-full"
                                ></rux-textarea>

                                <div className="flex justify-end items-center gap-3">
                                    {hasChanges && (
                                        <span className="text-xs text-yellow-400">Unsaved changes</span>
                                    )}
                                    <rux-button onClick={() => handleSave()} disabled={saving}>
                                        {saving ? 'Saving...' : hasChanges ? 'Save Profile' : 'Saved ✓'}
                                    </rux-button>
                                </div>
                            </div>
                        </rux-card>
                    </div>

                    {/* Network Status */}
                    <div className="md:col-span-1">
                        <rux-card>
                            <div className="p-6 space-y-6">
                                <h3 className="text-lg font-medium text-white border-b border-gray-700 pb-2">Network Status</h3>

                                <div className="flex items-center justify-between">
                                    <span className="text-gray-400">Swarm Status</span>
                                    <div className="flex items-center gap-2">
                                        <div className={`w-2 h-2 rounded-full ${stats?.p2pPeers ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`}></div>
                                        <span className={stats?.p2pPeers ? 'text-emerald-400' : 'text-red-400'}>
                                            {stats?.p2pPeers ? 'ONLINE' : 'OFFLINE'}
                                        </span>
                                    </div>
                                </div>

                                <div className="bg-gray-900/50 rounded p-4 border border-gray-700 flex flex-col items-center justify-center space-y-2">
                                    <span className="text-4xl font-bold text-white">{stats?.p2pPeers || 0}</span>
                                    <span className="text-xs uppercase tracking-widest text-gray-500">Active Peers</span>
                                </div>

                                <div className="text-xs text-gray-500 leading-relaxed">
                                    Your node is actively discovering peers on the Hyperswarm DHT. Data replication occurs automatically with connected peers.
                                </div>
                            </div>
                        </rux-card>
                    </div>
                </div>

                {/* Operational Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <rux-card>
                        <div className="p-4 flex flex-col items-center justify-center space-y-2">
                            <rux-icon icon="library-books" size="small" className="text-purple-400"></rux-icon>
                            <span className="text-2xl font-bold text-white">{stats?.cardCount || 0}</span>
                            <span className="text-xs uppercase tracking-widest text-gray-500">Cards</span>
                        </div>
                    </rux-card>
                    <rux-card>
                        <div className="p-4 flex flex-col items-center justify-center space-y-2">
                            <rux-icon icon="device-hub" size="small" className="text-blue-400"></rux-icon>
                            <span className="text-2xl font-bold text-white">{stats?.wikiEntryCount || 0}</span>
                            <span className="text-xs uppercase tracking-widest text-gray-500">Wiki Nodes</span>
                        </div>
                    </rux-card>
                    <rux-card>
                        <div className="p-4 flex flex-col items-center justify-center space-y-2">
                            <rux-icon icon="storage" size="small" className="text-orange-400"></rux-icon>
                            <span className="text-2xl font-bold text-white">{formatBytes(stats?.storageUsageBytes || 0)}</span>
                            <span className="text-xs uppercase tracking-widest text-gray-500">Storage</span>
                        </div>
                    </rux-card>
                    <rux-card>
                        <div className="p-4 flex flex-col items-center justify-center space-y-2">
                            <rux-icon icon="memory" size="small" className="text-pink-400"></rux-icon>
                            <span className="text-2xl font-bold text-white">{stats?.wormholeRunCount || '-'}</span>
                            <span className="text-xs uppercase tracking-widest text-gray-500">Ops Run</span>
                        </div>
                    </rux-card>
                </div>

                {/* Data Management */}
                <rux-card>
                    <div className="p-6" data-data-management-panel="true">
                        <h3 className="text-lg font-medium text-white border-b border-gray-700 pb-2 mb-4">Data Management</h3>
                        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-5">
                            <div className="space-y-3">
                                <div>
                                    <h4 className="text-white font-medium">Browser Storage Export</h4>
                                    <p className="text-sm text-gray-400 leading-relaxed">
                                        Exports browser localStorage and sessionStorage to a JSON file in your Downloads folder. Electron settings, provider keys, SQLite projections, Hypercore storage, generated media, profile images, model weights, and cache folders are excluded.
                                    </p>
                                </div>

                                <div className="rounded-lg border border-gray-800 bg-gray-950/40 p-3 space-y-3">
                                    <div>
                                        <h4 className="text-white font-medium">Clear Browser Storage</h4>
                                        <p className="text-sm text-gray-400 leading-relaxed">
                                            Removes browser localStorage and sessionStorage only. Secret-like keys are preserved unless explicitly included. Runtime DBs, Hypercore directories, generated media, and credentials outside browser storage are never deleted here.
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
                                        <label className="space-y-1">
                                            <span className="block text-xs uppercase tracking-widest text-gray-500">Confirmation</span>
                                            <input
                                                value={clearConfirmation}
                                                onChange={(e) => setClearConfirmation(e.target.value)}
                                                placeholder={DATA_MANAGEMENT_CONFIRM_PHRASE}
                                                className="w-full rounded-md border border-gray-700 bg-gray-900/80 px-3 py-2 text-sm font-mono text-white outline-none focus:border-cyan-400"
                                                data-data-management-confirm-input="true"
                                            />
                                        </label>

                                        <label className="flex items-center gap-2 rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-100">
                                            <input
                                                type="checkbox"
                                                checked={clearIncludeSecrets}
                                                onChange={(e) => setClearIncludeSecrets(e.target.checked)}
                                                data-data-management-include-secrets="true"
                                            />
                                            Include secret-like browser keys
                                        </label>
                                    </div>
                                </div>

                                {dataManagementStatus ? (
                                    <div
                                        className="rounded-md border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-sm text-cyan-100"
                                        data-data-management-status="true"
                                    >
                                        {dataManagementStatus}
                                    </div>
                                ) : null}
                            </div>

                            <div className="flex lg:flex-col gap-3">
                                <rux-button
                                    size="small"
                                    secondary
                                    icon="file-download"
                                    onClick={handleExportBrowserStorage}
                                    data-data-management-action="export-browser-storage"
                                >
                                    Export Data
                                </rux-button>
                                <rux-button
                                    size="small"
                                    secondary
                                    icon="delete-forever"
                                    className="text-red-400 border-red-900/50 hover:border-red-500"
                                    onClick={handleClearBrowserStorage}
                                    disabled={clearConfirmation.trim() !== DATA_MANAGEMENT_CONFIRM_PHRASE}
                                    data-data-management-action="clear-browser-storage"
                                >
                                    Clear Storage
                                </rux-button>
                            </div>
                        </div>
                    </div>
                </rux-card>

            </div>
        </PageContainer>
    );
};

export default Profile;

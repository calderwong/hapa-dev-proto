// @ts-nocheck
import React from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
    ArrowLeft,
    Bug,
    Clock3,
    LogOut,
    Smartphone,
    UserRound,
    Video,
    Volume2,
    VolumeX,
} from 'lucide-react';
import PetPortal from './pets/PetPortal';
import { DevProtoHeaderHand } from '../overcard/DevProtoHeaderHand';
import { DragCanvas } from './DragCanvas';
import { useDragCanvas } from '../contexts/DragCanvasContext';
import { createFlyingCardClone } from '../hooks/useAnime';
import { useNavigationHistory } from '../contexts/NavigationHistoryContext';
import { UiModeSwitcher } from '../gravity/UiModeSwitcher';
import { MODE_CONFIG, animationSpeedToMs } from '../gravity/uiModes';
import { useUiModeStore } from '../gravity/useUiModeStore';
import { prefetchNexusRoute } from '../nexusRouteLoader';
import { useLiveCards } from '../contexts/useLiveCards';
import { useHand } from '../contexts/HandContext';

const MENU_STACKS_KEY = 'hapa.menuStacks.v1';

// Ensure icon path is set
if (typeof window !== 'undefined') {
    (window as any).RUX_ICONS_PATH = '/icons/';

    // Force Astro components to reinitialize if needed
    const forceIconLoad = () => {
        const icons = document.querySelectorAll('rux-icon');
        icons.forEach((icon: any) => {
            if (icon.icon && !icon.svg) {
                const currentIcon = icon.icon;
                icon.setAttribute('icon', '');
                requestAnimationFrame(() => {
                    icon.setAttribute('icon', currentIcon);
                });
            }
        });
    };

    // Run once on load and again after a delay
    if (document.readyState === 'complete') {
        forceIconLoad();
    } else {
        window.addEventListener('load', forceIconLoad);
    }
    setTimeout(forceIconLoad, 500);
}

interface NavItemConfig {
    path: string;
    label: string;
    icon: string;
}

const NAV_ITEMS: NavItemConfig[] = [
    { path: '/', label: 'Chat', icon: 'chat' },
    { path: '/master', label: 'Master', icon: 'dashboard' },
    { path: '/atlas', label: 'Atlas', icon: 'storage' },
    { path: '/hermes', label: 'Hermes', icon: 'forum' },
    { path: '/hapa-card-quest', label: 'Card Quest', icon: 'videogame-asset' },
    { path: '/prototypes', label: 'Prototypes', icon: 'build' },
    { path: '/forge', label: "Hapa's Forge", icon: 'whatshot' },
    { path: '/thors-hamma', label: "Thor's Hamma", icon: 'satellite' },
    { path: '/cards', label: 'Card Library', icon: 'photo-library' },
    { path: '/nexus', label: '3D Nexus', icon: 'visibility' },
    { path: '/formations', label: 'Formations', icon: 'hub' },
    { path: '/tarot-draw', label: 'Tarot Draw', icon: 'camera-alt' },
    { path: '/wormhole', label: 'Wormhole', icon: 'cloud-download' },

    { path: '/wiki', label: 'Wiki', icon: 'library-books' },
    { path: '/mermaid', label: 'Diagrams', icon: 'timeline' },
    { path: '/node-flows', label: 'Node Flows', icon: 'device-hub' },
    { path: '/archives', label: 'Archives', icon: 'archive' },
    { path: '/local-llama', label: 'Local Llama', icon: 'memory' },
    { path: '/local-vision', label: 'Local Vision', icon: 'visibility' },
    { path: '/revid', label: 'Revid (Video)', icon: 'videocam' },
    { path: '/revid-media', label: 'Revid Media', icon: 'movie' },
    { path: '/p2p', label: 'P2P Network', icon: 'device-hub' },
    { path: '/operator', label: 'Operator', icon: 'security' },
    { path: '/settings', label: 'Settings', icon: 'settings' },
    { path: '/admin', label: 'Admin', icon: 'security' },
    { path: '/healing', label: 'Media Healing', icon: 'healing' },
    { path: '/pets', label: 'Sanctuary', icon: 'pets' },
    { path: '/camp', label: 'Camp Refactor', icon: 'school' },
    { path: '/pipeline', label: 'Hell Week', icon: 'satellite' },
    { path: '/skill-card-forge', label: 'Skill Forge', icon: 'auto-fix-high' },
    { path: '/flow', label: 'Flow Forger', icon: 'call-split' },
];

const SystemClock = () => {
    const [time, setTime] = React.useState(new Date());

    React.useEffect(() => {
        let interval: number | undefined;
        const syncClock = () => setTime(new Date());
        const untilNextMinute = 60_000 - (Date.now() % 60_000);
        const timeout = window.setTimeout(() => {
            syncClock();
            interval = window.setInterval(syncClock, 60_000);
        }, untilNextMinute);

        return () => {
            window.clearTimeout(timeout);
            if (interval !== undefined) window.clearInterval(interval);
        };
    }, []);

    const clockLabel = time.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' });

    return (
        <time className="hapa-runtime-header__clock" dateTime={time.toISOString()} title="Local system time">
            <Clock3 size={15} aria-hidden="true" />
            {clockLabel}
        </time>
    );
};

type HeaderReadoutState = 'live' | 'standby' | 'unavailable';

const HeaderStatusChip: React.FC<{
    label: string;
    detail: string;
    state: HeaderReadoutState;
    title: string;
}> = ({ label, detail, state, title }) => (
    <output
        className="hapa-runtime-header__readout"
        data-state={state}
        data-header-readout={label}
        aria-label={`${label}: ${detail}`}
        title={title}
    >
        <span className="hapa-runtime-header__readout-dot" aria-hidden="true" />
        <span>{label}</span>
        <span className="hapa-runtime-header__readout-detail">{detail}</span>
    </output>
);

const LiveCardHeaderControls: React.FC<{ navigationLocked: boolean; opacity: number }> = ({ navigationLocked, opacity }) => {
    const liveCards = useLiveCards();
    const webcamActive = !!liveCards.webcamStream || liveCards.webcamStatus === 'live' || liveCards.webcamStatus === 'requesting';
    const phoneActive = liveCards.phoneEnabled || !!liveCards.phoneBridgeInfo || !!liveCards.phoneStream || liveCards.phoneStatus === 'requesting';

    return (
        <div
            className="hapa-runtime-header__trailing transition-opacity"
            style={{
                opacity: navigationLocked ? opacity : 1,
                pointerEvents: navigationLocked ? 'none' : 'auto',
                transitionDuration: 'var(--hapa-anim-ms)',
            }}
            data-live-card-header-controls="true"
            data-header-zone="live-cards"
            aria-label="Live card controls"
        >
            <button
                type="button"
                onClick={() => liveCards.summonWebcamCard()}
                disabled={navigationLocked}
                title={webcamActive ? 'Show Webcam Card' : 'Start Webcam Card'}
                aria-label={webcamActive ? 'Show webcam card' : 'Start webcam card'}
                data-live-card-header-button="webcam"
                data-state={webcamActive ? 'live' : 'standby'}
                data-kind="webcam"
                className="hapa-runtime-header__button"
            >
                <Video size={15} aria-hidden="true" />
                CAM
            </button>

            <button
                type="button"
                onClick={() => liveCards.summonPhoneCard()}
                disabled={navigationLocked}
                title={phoneActive ? 'Show Phone Card' : 'Start Phone Card bridge'}
                aria-label={phoneActive ? 'Show phone card' : 'Start phone card bridge'}
                data-live-card-header-button="phone"
                data-state={phoneActive ? 'live' : 'standby'}
                data-kind="phone"
                className="hapa-runtime-header__button"
            >
                <Smartphone size={15} aria-hidden="true" />
                PHONE
            </button>
        </div>
    );
};

const useWormholeActivity = () => {
    const [state, setState] = React.useState<{ count: number; lastStep?: string | null }>(
        {
            count: 0,
            lastStep: null,
        },
    );

    React.useEffect(() => {
        const handleStart = (event: any) => {
            const step = event?.detail?.step || null;
            setState((prev) => ({
                count: prev.count + 1,
                lastStep: step || prev.lastStep || null,
            }));
        };

        const handleEnd = () => {
            setState((prev) => ({
                ...prev,
                count: Math.max(0, prev.count - 1),
            }));
        };

        window.addEventListener('wormhole-run-start', handleStart as EventListener);
        window.addEventListener('wormhole-run-end', handleEnd as EventListener);

        return () => {
            window.removeEventListener('wormhole-run-start', handleStart as EventListener);
            window.removeEventListener('wormhole-run-end', handleEnd as EventListener);
        };
    }, []);

    return {
        busy: state.count > 0,
        lastStep: state.lastStep,
    };
};

import {
    playHoverSound,
    playClickSound,
    toggleMute,
    getMuteState,
    playDropdownOpenSound,
    playDropdownHoverSound,
    playDropdownSelectSound,
} from '../utils/audio';

const Layout: React.FC = () => {
    const location = useLocation();
    const uiMode = useUiModeStore((s) => s.mode);
    const setUiMode = useUiModeStore((s) => s.setMode);
    const setUiModeForRoute = useUiModeStore((s) => s.setModeForRoute);
    const uiModeState = MODE_CONFIG[uiMode];
    const uiAnimMs = animationSpeedToMs(uiModeState.animationSpeed);
    const navigationLocked = uiMode === 'forge' && uiModeState.panelLocking === 'full';

    const navHistory = useNavigationHistory();
    const wormholeActivity = useWormholeActivity();
    const [isMuted, setIsMuted] = React.useState(getMuteState());
    const { registerSnapZone, unregisterSnapZone, items: overlayItems, removeItem, selectedItemId } = useDragCanvas();
    const { addCard: addCardToHand } = useHand();
    const [menuStacks, setMenuStacks] = React.useState<Record<string, any[]>>(() => {
        try {
            const parsed = JSON.parse(localStorage.getItem(MENU_STACKS_KEY) || '{}');
            if (!parsed || typeof parsed !== 'object') return {};
            return Object.fromEntries(Object.entries(parsed).map(([path, entries]) => {
                const seen = new Set<string>();
                const safe = (Array.isArray(entries) ? entries : []).filter((entry: any) => {
                    const key = String(entry?.id || entry?.cardId || '');
                    if (!key || seen.has(key)) return false;
                    seen.add(key);
                    return true;
                });
                return [path, safe];
            }));
        } catch { return {}; }
    });
    const [hopeBurstKey, setHopeBurstKey] = React.useState(0);
    const bottomDockRef = React.useRef<HTMLDivElement | null>(null);
    const wormholeBusy = wormholeActivity.busy;
    const wormholeLabel = wormholeBusy
        ? `WH:${String(wormholeActivity.lastStep || 'RUN').toUpperCase()}`
        : 'WH:IDLE';

    const hasOverlayItems = overlayItems.length > 0;
    const showLocationTargets = !navigationLocked;
    const hasShootableSelected = !!selectedItemId || overlayItems.length === 1;
    const nonEssentialOpacity = navigationLocked ? 0.45 : uiModeState.panelOpacity;

    React.useEffect(() => {
        localStorage.setItem(MENU_STACKS_KEY, JSON.stringify(menuStacks));
    }, [menuStacks]);

    React.useEffect(() => {
        setUiModeForRoute(location.pathname);
    }, [location.pathname, setUiModeForRoute]);

    React.useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            const target = event.target as HTMLElement | null;
            const tag = target?.tagName ? String(target.tagName).toLowerCase() : '';
            const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || !!target?.isContentEditable;
            if (isTyping) return;
            setUiMode('browse');
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [setUiMode]);

    const toFileUrl = React.useCallback((p?: string) => {
        if (!p) return null;
        const raw = String(p);
        if (raw.startsWith('file://')) return raw;
        if (raw.startsWith('data:')) return raw;
        if (raw.startsWith('blob:')) return raw;
        if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
        const normalized = raw.replace(/\\/g, '/');
        return `file:///${encodeURI(normalized)}`;
    }, []);

    const getBestThumbnail = React.useCallback((data: any) => {
        const d: any = data || {};
        const cardRecord: any = d.cardRecord || {};
        const rawRecord: any = d.raw || {};
        const kind = String(d.mediaKind || cardRecord.mediaKind || rawRecord.mediaKind || '');

        const isImagePath = (p: any) => {
            if (!p) return false;
            const s = String(p).toLowerCase();
            return s.endsWith('.png') || s.endsWith('.jpg') || s.endsWith('.jpeg') || s.endsWith('.webp') || s.endsWith('.gif') || s.endsWith('.bmp') || s.endsWith('.svg');
        };

        const isVideoPath = (p: any) => {
            if (!p) return false;
            const s = String(p).toLowerCase();
            return s.endsWith('.mp4') || s.endsWith('.webm') || s.endsWith('.mov') || s.endsWith('.m4v') || s.endsWith('.avi');
        };

        const normalizeMaybeLocalUrl = (v: any) => {
            if (!v) return null;
            const s = String(v).trim();
            if (!s) return null;

            if (s.startsWith('file://')) {
                if (!s.startsWith('file:///')) {
                    const after = s.slice('file://'.length).replace(/\\/g, '/');
                    if (/^[A-Za-z]:\//.test(after)) return `file:///${encodeURI(after)}`;
                }
                return s;
            }

            if (s.startsWith('data:') || s.startsWith('blob:') || s.startsWith('http://') || s.startsWith('https://')) {
                return s;
            }

            return toFileUrl(s);
        };

        const normalizeCandidate = (v: any) => {
            if (!v) return null;
            if (Array.isArray(v)) {
                for (const x of v) {
                    const got = normalizeCandidate(x);
                    if (got) return got;
                }
                return null;
            }

            if (typeof v === 'object') {
                const obj: any = v;
                return (
                    normalizeMaybeLocalUrl(obj.url) ||
                    normalizeMaybeLocalUrl(obj.dataUrl) ||
                    normalizeMaybeLocalUrl(obj.localPath) ||
                    normalizeMaybeLocalUrl(obj.path) ||
                    normalizeMaybeLocalUrl(obj.remoteUrl) ||
                    normalizeMaybeLocalUrl(obj.uri) ||
                    normalizeMaybeLocalUrl(obj.src)
                );
            }

            return normalizeMaybeLocalUrl(v);
        };

        const records = [d, cardRecord, rawRecord];

        for (const rec of records) {
            const direct = rec?.thumbnail || rec?.imageUrl || rec?.thumbUrl || rec?.thumbnailUrl || rec?.poster;
            const got = normalizeCandidate(direct);
            if (got) return got;
        }

        for (const rec of records) {
            const sourceImagePath = rec?.sourceImage?.localPath;
            const got = normalizeCandidate(sourceImagePath);
            if (got) return got;
        }

        for (const rec of records) {
            const imageLocal = rec?.mediaLocalPath || rec?.image?.localPath || rec?.mediaPrompts?.generated_image_local;
            if (imageLocal && (kind === 'image' || isImagePath(imageLocal))) {
                const got = normalizeCandidate(imageLocal);
                if (got) return got;
            }
        }

        for (const rec of records) {
            const imageRemote = rec?.mediaRemoteUrl || rec?.image?.remoteUrl;
            if (imageRemote && (kind === 'image' || isImagePath(imageRemote))) {
                const got = normalizeCandidate(imageRemote);
                if (got) return got;
            }
        }

        for (const rec of records) {
            const videoLocal = rec?.video?.localPath || rec?.mediaLocalPath;
            if (videoLocal && (kind === 'video' || isVideoPath(videoLocal))) {
                const got = normalizeCandidate(videoLocal);
                if (got) return got;
            }
        }

        for (const rec of records) {
            const videoRemote = rec?.video?.remoteUrl || rec?.mediaRemoteUrl;
            if (videoRemote && (kind === 'video' || isVideoPath(videoRemote))) {
                const got = normalizeCandidate(videoRemote);
                if (got) return got;
            }
        }

        for (const rec of records) {
            const attachment = rec?.attachments?.[0];
            const got = normalizeCandidate(attachment);
            if (got) return got;
        }

        return null;
    }, [toFileUrl]);

    const handleAttachToLocation = React.useCallback((to: string, item: any) => {
        const d = item?.data || {};
        const bestThumb = getBestThumbnail(d);
        if ((import.meta as any)?.env?.DEV) {
            console.log('[MenuStack] attach', {
                to,
                type: item?.type,
                id: item?.id,
                bestThumb,
                dataThumb: d?.thumbnail,
                cardRecordThumb: d?.cardRecord?.thumbnail,
                rawThumb: d?.raw?.thumbnail,
            });
        }
        const entry = {
            id: item.id,
            type: item.type,
            cardId: d.cardId || d.id || item.id,
            name: d.name,
            thumbnail: bestThumb || undefined,
            mediaKind: d.mediaKind,
            createdAt: d.createdAt,
            provider: d.provider,
            attachedAt: Date.now(),
        };

        const existingStack = Array.isArray(menuStacks[to]) ? menuStacks[to] : [];
        if (existingStack.some((existing: any) => String(existing.id) === String(entry.id) || String(existing.cardId) === String(entry.cardId))) {
            return { accepted: false as const, code: 'duplicate' as const, reason: `${entry.name || entry.cardId} is already attached to this menu item.` };
        }
        setMenuStacks((prev) => {
            const stack = Array.isArray(prev[to]) ? prev[to] : [];
            if (stack.some((existing: any) => String(existing.id) === String(entry.id) || String(existing.cardId) === String(entry.cardId))) {
                return prev;
            }
            return {
                ...prev,
                [to]: [entry, ...stack],
            };
        });
        return { accepted: true as const, message: `${entry.name || entry.cardId} attached to ${to}.` };
    }, [getBestThumbnail, menuStacks]);

    const mutateMenuStack = React.useCallback((to: string, mutate: (stack: any[]) => any[]) => {
        setMenuStacks((prev) => ({ ...prev, [to]: mutate(Array.isArray(prev[to]) ? prev[to] : []) }));
    }, []);

    const detachMenuEntry = React.useCallback((to: string, id: string) => {
        mutateMenuStack(to, (stack) => stack.filter((entry) => String(entry.id) !== String(id)));
    }, [mutateMenuStack]);

    const returnMenuEntryToHand = React.useCallback((to: string, entry: any) => {
        const accepted = addCardToHand({
            cardId: entry.cardId || entry.id,
            name: entry.name || entry.cardId || entry.id,
            thumbnail: entry.thumbnail,
            mediaKind: entry.mediaKind,
            createdAt: entry.createdAt,
        });
        if (accepted) detachMenuEntry(to, entry.id);
        else window.dispatchEvent(new CustomEvent('hapa.overlayCard.dropResult', { detail: { accepted: false, code: 'full', reason: 'Hand is full. The menu attachment was preserved.' } }));
    }, [addCardToHand, detachMenuEntry]);

    const moveMenuEntry = React.useCallback((to: string, id: string, direction: -1 | 1) => {
        mutateMenuStack(to, (stack) => {
            const from = stack.findIndex((entry) => String(entry.id) === String(id));
            const target = Math.max(0, Math.min(stack.length - 1, from + direction));
            if (from < 0 || from === target) return stack;
            const next = [...stack];
            const [entry] = next.splice(from, 1);
            next.splice(target, 0, entry);
            return next;
        });
    }, [mutateMenuStack]);

    const shootSelectedToLocation = React.useCallback((to: string, targetRect: DOMRect) => {
        const id = selectedItemId || (overlayItems.length === 1 ? overlayItems[0]?.id : null);
        if (!id) return false;

        const item = overlayItems.find((it) => it.id === id);
        if (!item) return false;

        const overlayEl = document.querySelector(`[data-overlay-card-id="${CSS.escape(String(item.id))}"]`) as HTMLElement | null;
        const startRect = overlayEl?.getBoundingClientRect();
        if (!startRect) return false;

        const startX = startRect.left + startRect.width / 2 - 30;
        const startY = startRect.top + startRect.height / 2 - 42;

        const targetX = targetRect.left + targetRect.width / 2 - 30;
        const targetY = targetRect.top + targetRect.height / 2 - 42;

        const bestThumb = getBestThumbnail(item?.data);
        createFlyingCardClone(bestThumb || undefined, startX, startY, targetX, targetY, () => {
            const result = handleAttachToLocation(to, item);
            if (result.accepted) removeItem(item.id);
            else window.dispatchEvent(new CustomEvent('hapa.overlayCard.dropResult', { detail: { id: item.id, ...result } }));
        });

        return true;
    }, [getBestThumbnail, handleAttachToLocation, overlayItems, removeItem, selectedItemId]);

    const [userProfile, setUserProfile] = React.useState<{ displayName?: string; avatarUrl?: string } | null>(null);

    const loadProfile = async () => {
        if (!window.electronAPI?.getProfile) return;
        try {
            const profile = await window.electronAPI.getProfile();
            setUserProfile(profile || null);
        } catch (error) {
            console.warn('[Layout] Unable to load operator profile', error);
        }
    };

    React.useEffect(() => {
        loadProfile();
        const handleUpdate = () => loadProfile();
        window.addEventListener('user-profile-update', handleUpdate);
        return () => window.removeEventListener('user-profile-update', handleUpdate);
    }, []);

    const handleMuteToggle = () => {
        const newState = toggleMute();
        setIsMuted(newState);
    };

    const operatorName = userProfile?.displayName?.trim() || 'Operator';
    const operatorInitials = operatorName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('') || 'OP';

    const triggerHope = React.useCallback(() => {
        setHopeBurstKey(Date.now());
    }, []);

    React.useEffect(() => {
        const el = bottomDockRef.current;
        if (!el) return;

        const publish = () => {
            const r = el.getBoundingClientRect();
            window.dispatchEvent(
                new CustomEvent('hapa.bottomDock.rect', {
                    detail: { rect: { left: r.left, top: r.top, width: r.width, height: r.height } },
                })
            );
        };

        publish();

        let ro: ResizeObserver | null = null;
        try {
            ro = new ResizeObserver(() => publish());
            ro.observe(el);
        } catch {
            ro = null;
        }

        window.addEventListener('resize', publish);
        return () => {
            window.removeEventListener('resize', publish);
            try {
                ro?.disconnect();
            } catch {
                // ignore
            }
        };
    }, []);

    // Sound Effects integration
    React.useEffect(() => {
        let lastHovered: Element | null = null;
        let dropdownHoverOption: Element | null = null;
        let dropdownActiveSelect: HTMLElement | null = null;

        const findInPath = (event: Event, predicate: (node: HTMLElement) => boolean) => {
            const path = event.composedPath ? event.composedPath() : [];
            return path.find((node) => node instanceof HTMLElement && predicate(node as HTMLElement)) as HTMLElement | undefined;
        };

        const handlePointerOver = (event: PointerEvent) => {
            const interactive = findInPath(event, (el) =>
                el.matches('button, a, [role="button"], input[type="submit"], input[type="button"], .interactive'),
            );

            if (interactive) {
                if (interactive !== lastHovered) {
                    playHoverSound();
                    lastHovered = interactive;
                }
            } else {
                lastHovered = null;
            }
        };

        const handlePointerDown = (event: PointerEvent) => {
            const select = findInPath(event, (el) => el.tagName === 'RUX-SELECT');
            if (select && dropdownActiveSelect !== select) {
                dropdownActiveSelect = select;
                dropdownHoverOption = null;
                playDropdownOpenSound();
            } else if (!select) {
                dropdownActiveSelect = null;
                dropdownHoverOption = null;
            }
        };

        const handlePointerMove = (event: PointerEvent) => {
            if (!dropdownActiveSelect) return;
            const element = document.elementFromPoint(event.clientX, event.clientY);
            if (!element) {
                dropdownHoverOption = null;
                return;
            }
            const option = element.closest('.rux-select__option');
            if (option && option !== dropdownHoverOption) {
                playDropdownHoverSound();
                dropdownHoverOption = option;
            } else if (!option) {
                dropdownHoverOption = null;
            }
        };

        const handleClick = (event: MouseEvent) => {
            const overlayCard = findInPath(event, (el) => el.hasAttribute('data-overlay-card'));
            if (overlayCard) return;

            const interactive = findInPath(event, (el) =>
                el.matches('button, a, [role="button"], input[type="submit"], input[type="button"], .interactive'),
            );
            if (interactive) {
                playClickSound();
            }
        };

        const handleDropdownSelect = (event: Event) => {
            const select = findInPath(event, (el) => el.tagName === 'RUX-SELECT');
            if (select && dropdownActiveSelect === select) {
                playDropdownSelectSound();
                dropdownHoverOption = null;
                dropdownActiveSelect = null;
            }
        };

        const handleKeydown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                dropdownHoverOption = null;
                dropdownActiveSelect = null;
            }
        };

        window.addEventListener('pointerover', handlePointerOver, true);
        window.addEventListener('pointerdown', handlePointerDown, true);
        window.addEventListener('pointermove', handlePointerMove, true);
        window.addEventListener('click', handleClick, true);
        window.addEventListener('ruxchange', handleDropdownSelect as EventListener, true);
        window.addEventListener('keydown', handleKeydown, true);

        return () => {
            window.removeEventListener('pointerover', handlePointerOver, true);
            window.removeEventListener('pointerdown', handlePointerDown, true);
            window.removeEventListener('pointermove', handlePointerMove, true);
            window.removeEventListener('click', handleClick, true);
            window.removeEventListener('ruxchange', handleDropdownSelect as EventListener, true);
            window.removeEventListener('keydown', handleKeydown, true);
        };
    }, []);

    const shellStyle = React.useMemo(
        () => ({
            '--hapa-panel-opacity': String(uiModeState.panelOpacity),
            '--hapa-bg-blur-px': String(uiModeState.backgroundBlurPx),
            '--hapa-anim-ms': `${uiAnimMs}ms`,
            '--hapa-input-density': uiModeState.inputDensity,
            '--hapa-data-density': uiModeState.dataDensity,
            '--hapa-panel-locking': uiModeState.panelLocking,
        }),
        [uiAnimMs, uiModeState],
    );

    return (
        <div
            className="flex h-full min-h-0 bg-gray-900 text-white font-sans overflow-hidden"
            data-ui-mode={uiMode}
            style={shellStyle}
        >
            <DragCanvas />
            {/* Sidebar */}
            <aside
                className="w-64 bg-gray-800 border-r border-gray-700 flex flex-col transition-opacity"
                style={{
                    opacity: nonEssentialOpacity,
                    pointerEvents: navigationLocked ? 'none' : 'auto',
                    transitionDuration: 'var(--hapa-anim-ms)',
                }}
            >
                <div className="relative p-6 border-b border-gray-700 overflow-hidden group bg-gray-900/50">
                    {/* Background decorative elements */}
                    <div className="absolute top-0 left-0 w-full h-0.5 bg-gradient-to-r from-astro-primary to-purple-500"></div>
                    <div className="absolute -right-8 -top-8 w-32 h-32 bg-astro-primary/10 rounded-full blur-3xl group-hover:bg-astro-primary/20 transition-colors duration-700"></div>

                    <div className="relative flex items-center gap-4">
                        <div className="relative flex-shrink-0">
                            <div className="absolute inset-0 bg-astro-primary blur-md opacity-20 rounded-lg group-hover:opacity-40 transition-opacity duration-500"></div>
                            <img
                                src="/Paramation_Logo.png"
                                alt="Paramation logo"
                                className="relative w-12 h-12 rounded-lg object-contain bg-gray-800 border border-gray-600 shadow-xl ring-1 ring-white/10"
                            />
                            <div className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-emerald-500 border-2 border-gray-800 rounded-full shadow-[0_0_8px_rgba(16,185,129,0.6)]"></div>
                        </div>

                        <div className="flex flex-col min-w-0">
                            <h1 className="text-lg font-bold text-white tracking-wider flex items-center gap-1 leading-none mb-1.5">
                                HAPA <span className="text-astro-primary font-mono font-normal opacity-90">AI</span>
                            </h1>
                            <div className="flex items-center gap-2">
                                <div className="flex gap-0.5">
                                    <span className="w-0.5 h-2 bg-astro-primary/40 rounded-full"></span>
                                    <span className="w-0.5 h-3 bg-astro-primary/60 rounded-full"></span>
                                    <span className="w-0.5 h-2 bg-astro-primary/40 rounded-full"></span>
                                </div>
                                <span className="text-[9px] text-blue-200/60 uppercase tracking-[0.2em] font-medium truncate">
                                    Ops Terminal
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                <nav className="flex-1 py-4 space-y-1 overflow-y-auto sidebar-nav">
                    {NAV_ITEMS.map((item) => (
                        <SidebarNavItem
                            key={item.path}
                            to={item.path}
                            label={item.label}
                            icon={item.icon}
                            active={location.pathname === item.path}
                            stack={menuStacks[item.path]}
                            showLocationTargets={showLocationTargets && (hasOverlayItems || true)}
                            registerSnapZone={registerSnapZone}
                            unregisterSnapZone={unregisterSnapZone}
                            onAttachToLocation={handleAttachToLocation}
                            onShootSelectedToLocation={shootSelectedToLocation}
                            onDetach={detachMenuEntry}
                            onReturnToHand={returnMenuEntryToHand}
                            onMove={moveMenuEntry}
                            onClear={(to) => mutateMenuStack(to, () => [])}
                            hasShootableSelected={hasShootableSelected}
                            navigationLocked={navigationLocked}
                        />
                    ))}
                </nav>

                <div className="p-4 border-t border-gray-700 text-center text-[11px] text-gray-500">
                    v0.1.0-alpha
                </div>
            </aside>

            {/* Main content area */}
            <main className="flex-1 overflow-hidden flex flex-col min-w-0 bg-gray-900">
        <header data-hapa-app-header="true">
          <div className="hapa-runtime-header" role="group" aria-label="Hapa operator controls">
            <div className="hapa-runtime-header__primary">
                <div className="hapa-runtime-header__leading" data-header-zone="navigation">
                    <div
                        className="hapa-runtime-header__pet transition-opacity"
                        data-header-zone="phamiliar"
                        style={{
                            opacity: navigationLocked ? nonEssentialOpacity : 1,
                            pointerEvents: navigationLocked ? 'none' : 'auto',
                            transitionDuration: 'var(--hapa-anim-ms)',
                        }}
                    >
                        <PetPortal />
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            if (navigationLocked) return;
                            navHistory.goBack();
                        }}
                        disabled={!navHistory.canGoBack || navigationLocked}
                        className="hapa-runtime-header__button"
                        title={
                            navigationLocked
                                ? 'Navigation locked in forge mode'
                                : navHistory.canGoBack ? 'Back (Alt+←)' : 'Back'
                        }
                        aria-label="Go back"
                    >
                        <ArrowLeft size={15} aria-hidden="true" />
                        <span data-label>Back</span>
                    </button>

                    {navigationLocked && (
                        <button
                            type="button"
                            onClick={() => {
                                setUiMode('browse');
                                navHistory.goBackOr('/cards');
                            }}
                            className="hapa-runtime-header__button"
                            data-intent="warning"
                            title="Exit Forge"
                            aria-label="Exit Forge"
                        >
                            <LogOut size={15} aria-hidden="true" />
                            <span data-label>Exit Forge</span>
                        </button>
                    )}
                </div>

                <section
                    className="hapa-runtime-header__hand transition-opacity"
                    data-header-zone="hand"
                    aria-label="Active Hand"
                >
                    <DevProtoHeaderHand />
                </section>

                <div className="hapa-runtime-header__trailing">
                    <LiveCardHeaderControls navigationLocked={navigationLocked} opacity={nonEssentialOpacity} />

                    <Link
                        to="/profile"
                        data-profile-ingress="true"
                        data-header-zone="account"
                        className="hapa-runtime-header__profile"
                        aria-label={`Open operator profile for ${operatorName}`}
                        title={`Operator profile — ${operatorName}`}
                    >
                        <span className="hapa-runtime-header__profile-face" aria-hidden="true">
                            {userProfile?.avatarUrl ? (
                                <img src={userProfile.avatarUrl} alt="" />
                            ) : operatorInitials !== 'OP' ? (
                                operatorInitials
                            ) : (
                                <UserRound size={18} />
                            )}
                        </span>
                    </Link>
                </div>
            </div>

            <div className="hapa-runtime-header__secondary">
                <section className="hapa-runtime-header__mode" data-header-zone="mode" aria-label="Operator mode">
                    <span className="hapa-runtime-header__zone-label">Mode</span>
                    <UiModeSwitcher compact={false} />
                </section>

                <section className="hapa-runtime-header__telemetry" data-header-zone="telemetry" aria-label="Runtime readouts">
                    <HeaderStatusChip
                        state="unavailable"
                        label="NET"
                        detail="N/A"
                        title="Network telemetry is not connected"
                    />
                    <HeaderStatusChip
                        state={wormholeBusy ? 'live' : 'standby'}
                        label="WH"
                        detail={wormholeLabel.replace(/^WH:/, '')}
                        title="Wormhole activity"
                    />
                    <HeaderStatusChip
                        state="unavailable"
                        label="SYS"
                        detail="N/A"
                        title="System telemetry is not connected"
                    />
                    <HeaderStatusChip
                        state="unavailable"
                        label="MEM"
                        detail="N/A"
                        title="Memory telemetry is not connected"
                    />
                </section>

                <button
                    type="button"
                    role="switch"
                    aria-checked={!isMuted}
                    aria-label={isMuted ? 'Enable interface sound' : 'Disable interface sound'}
                    onClick={handleMuteToggle}
                    className="hapa-runtime-header__button"
                    title={isMuted ? 'Enable interface sound' : 'Disable interface sound'}
                >
                    {isMuted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
                    <span data-label>{isMuted ? 'Sound off' : 'Sound on'}</span>
                </button>

                <button
                    type="button"
                    onClick={() => window.electronAPI?.toggleDevTools()}
                    className="hapa-runtime-header__button"
                    title="Toggle developer tools"
                    aria-label="Toggle developer tools"
                >
                    <Bug size={15} aria-hidden="true" />
                    <span data-label>Dev</span>
                </button>

                <SystemClock />
            </div>
          </div>
        </header>

        <div className="flex-1 relative overflow-auto pb-32">
            <Outlet />
        </div>

        <div ref={bottomDockRef} className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[60] pointer-events-none">
            <div
                className={`relative group ${navigationLocked ? 'pointer-events-none' : 'pointer-events-auto'} transition-opacity`}
                style={{
                    opacity: navigationLocked ? nonEssentialOpacity : 1,
                    transitionDuration: 'var(--hapa-anim-ms)',
                }}
            >
                <div className="absolute -inset-4 pointer-events-none">
                    <div className="absolute inset-0 bg-cyan-500/10 blur-2xl opacity-35 group-hover:opacity-55 transition-opacity duration-500" />
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-cyan-400/15 to-transparent opacity-70 animate-pulse" />
                </div>

                <div className="relative rounded-2xl border border-cyan-500/20 bg-gradient-to-b from-gray-950/70 to-gray-950/45 shadow-[0_0_26px_rgba(34,211,238,0.12)] backdrop-blur-md overflow-hidden">
                    <div className="absolute inset-0 pointer-events-none">
                        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent" />
                        <div className="absolute inset-0 bg-gradient-to-b from-cyan-500/6 via-transparent to-transparent" />
                        <div className="absolute -left-10 -top-10 w-40 h-40 bg-cyan-500/10 rounded-full blur-3xl opacity-40 group-hover:opacity-60 transition-opacity duration-700" />
                        <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-purple-500/10 rounded-full blur-3xl opacity-35 group-hover:opacity-55 transition-opacity duration-700" />
                    </div>

                    <div className="relative flex items-center gap-2 px-3 py-2">
                        <div className="flex items-center gap-1.5 rounded-xl border border-gray-800/70 bg-gray-900/20 px-1.5 py-1">
                            {NAV_ITEMS.slice(0, 7).map((item) => {
                                const active = location.pathname === item.path;
                                return (
                                    <Link
                                        key={`dock:${item.path}`}
                                        to={item.path}
                                        onClick={(e) => {
                                            if (!navigationLocked) return;
                                            e.preventDefault();
                                            e.stopPropagation();
                                        }}
                                        aria-disabled={navigationLocked}
                                        tabIndex={navigationLocked ? -1 : undefined}
                                        title={
                                            navigationLocked
                                                ? (active ? `${item.label} (active)` : 'Navigation locked in forge mode')
                                                : (active ? `${item.label} (active)` : item.label)
                                        }
                                        className={`w-10 h-10 flex items-center justify-center rounded-xl border transition-all ${
                                            active
                                                ? 'border-cyan-300/60 bg-cyan-500/10 text-cyan-100 shadow-[0_0_18px_rgba(34,211,238,0.18)]'
                                                : navigationLocked
                                                    ? 'border-gray-800/70 bg-gray-950/20 text-gray-700 cursor-not-allowed'
                                                    : 'border-gray-800/70 bg-gray-950/20 text-gray-300 hover:bg-gray-800/50 hover:border-cyan-500/20'
                                        }`}
                                    >
                                        <rux-icon icon={item.icon} size="extra-small" className={active ? 'text-cyan-200' : navigationLocked ? 'text-gray-700' : 'text-gray-400'}></rux-icon>
                                    </Link>
                                );
                            })}
                        </div>

                        <div className="w-px h-9 bg-gray-800/80 mx-1" />

                        <button
                            type="button"
                            onClick={triggerHope}
                            title="Send it hope — spark the horizon"
                            className="relative overflow-hidden flex items-center gap-2 px-3 py-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-100 shadow-[0_0_22px_rgba(34,211,238,0.18)] hover:bg-cyan-500/15 hover:border-cyan-300/55 transition-all"
                        >
                            Hope
                            <span className="absolute inset-0 neon-breathe opacity-25"></span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
            </main>
        </div>
    );
};

interface SidebarNavItemProps {
    to: string;
    label: string;
    icon: string;
    active: boolean;
    stack?: any[];
    showLocationTargets: boolean;
    registerSnapZone: (zone: any) => void;
    unregisterSnapZone: (id: string) => void;
    onAttachToLocation: (to: string, item: any) => void;
    onShootSelectedToLocation: (to: string, targetRect: DOMRect) => boolean;
    onDetach: (to: string, id: string) => void;
    onReturnToHand: (to: string, entry: any) => void;
    onMove: (to: string, id: string, direction: -1 | 1) => void;
    onClear: (to: string) => void;
    hasShootableSelected: boolean;
    navigationLocked?: boolean;
}

const SidebarNavItem: React.FC<SidebarNavItemProps> = ({
    to,
    label,
    icon,
    active,
    stack,
    showLocationTargets,
    registerSnapZone,
    unregisterSnapZone,
    onAttachToLocation,
    onShootSelectedToLocation,
    onDetach,
    onReturnToHand,
    onMove,
    onClear,
    hasShootableSelected,
    navigationLocked,
}) => {
    // Force icon refresh on mount
    React.useEffect(() => {
        // Small delay to ensure Astro components are ready
        const timer = setTimeout(() => {
            const iconElements = document.querySelectorAll('rux-icon');
            iconElements.forEach((el: any) => {
                if (el.icon && !el.svg) {
                    // Force icon to re-fetch by setting icon attribute again
                    const currentIcon = el.icon;
                    el.icon = '';
                    requestAnimationFrame(() => {
                        el.icon = currentIcon;
                    });
                }
            });
        }, 100);
        return () => clearTimeout(timer);
    }, []);
    const isExperimental = to === '/prototypes';
    const maybePrefetchRoute = React.useCallback(() => {
        if (to === '/nexus') {
            void prefetchNexusRoute('nav-hover');
        }
    }, [to]);
    const experimentalClass = isExperimental
        ? (active
            ? 'bg-red-900/30 text-red-100 border border-red-500/60 shadow-[0_0_12px_rgba(239,68,68,0.4)] animate-pulse'
            : 'text-red-400 hover:text-red-200 hover:bg-red-900/20 border border-red-900/40')
        : (active
            ? 'bg-blue-600 text-white shadow-md shadow-blue-900/20 font-medium'
            : 'text-gray-400 hover:bg-gray-700/60 hover:text-gray-100');

    const containerRef = React.useRef<HTMLDivElement | null>(null);
    const padRef = React.useRef<HTMLButtonElement | null>(null);
    const stackCount = Array.isArray(stack) ? stack.length : 0;
    const top = stackCount > 0 ? stack![0] : null;
    const topThumb = top?.thumbnail ? String(top.thumbnail) : '';
    const topIsVideo = !!topThumb && (topThumb.toLowerCase().endsWith('.mp4') || topThumb.toLowerCase().endsWith('.webm') || topThumb.toLowerCase().endsWith('.mov') || topThumb.toLowerCase().endsWith('.m4v') || topThumb.toLowerCase().endsWith('.avi'));

    React.useEffect(() => {
        const el = padRef.current;
        const id = `menu-location:${to}`;
        if (!el || navigationLocked || !showLocationTargets) {
            unregisterSnapZone(id);
            return;
        }

        const update = () => {
            const rect = el.getBoundingClientRect();
            registerSnapZone({
                id,
                rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
                threshold: 32,
                onSnap: (item: any) => onAttachToLocation(to, item),
            });
        };

        update();

        const ro = new ResizeObserver(() => update());
        ro.observe(el);

        const navEl = el.closest('.sidebar-nav');
        const onScroll = () => update();
        navEl?.addEventListener('scroll', onScroll, { passive: true } as any);

        window.addEventListener('resize', update);

        return () => {
            ro.disconnect();
            window.removeEventListener('resize', update);
            navEl?.removeEventListener('scroll', onScroll as any);
            unregisterSnapZone(id);
        };
    }, [navigationLocked, onAttachToLocation, registerSnapZone, showLocationTargets, to, unregisterSnapZone]);

    return (
        <div
            ref={containerRef}
            className={`mx-3 flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-200 group relative ${experimentalClass}`}
            onMouseEnter={maybePrefetchRoute}
        >
            <Link
                to={to}
                onFocus={maybePrefetchRoute}
                onClick={(e) => {
                    if (!navigationLocked) return;
                    e.preventDefault();
                    e.stopPropagation();
                }}
                aria-disabled={!!navigationLocked}
                tabIndex={navigationLocked ? -1 : undefined}
                title={navigationLocked ? 'Navigation locked in forge mode' : undefined}
                className={`flex items-center gap-3 min-w-0 flex-1 ${navigationLocked ? 'cursor-not-allowed opacity-70' : ''}`}
            >
                <div
                    className={`${active
                        ? (isExperimental ? 'text-red-400 animate-spin-slow' : 'text-white animate-neon-breathe')
                        : (isExperimental ? 'text-red-500/70 group-hover:text-red-400' : 'text-gray-500 group-hover:text-gray-300 group-hover:animate-neon-breathe')
                        } transition-colors flex-shrink-0 flex items-center justify-center`}
                >
                    <rux-icon icon={icon} size="small"></rux-icon>
                </div>
                <span className="truncate leading-none pt-0.5">{label}</span>
            </Link>

            <div className="relative flex-shrink-0">
                <button
                    ref={padRef}
                    type="button"
                    disabled={!!navigationLocked}
                    onClick={(e) => {
                        if (!padRef.current) return;
                        if (navigationLocked) return;
                        if (!hasShootableSelected) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = padRef.current.getBoundingClientRect();
                        onShootSelectedToLocation(to, rect);
                    }}
                    title={navigationLocked ? 'Navigation locked in forge mode' : (hasShootableSelected ? 'Shoot selected card here' : 'Drop a card here')}
                    className={`relative w-16 h-11 rounded-md border overflow-hidden transition-all duration-200 ${stackCount > 0
                        ? 'border-red-400/70 shadow-[0_0_18px_rgba(239,68,68,0.35)] bg-red-950/20'
                        : showLocationTargets
                            ? 'border-red-900/40 bg-gray-900/30 opacity-75 group-hover:opacity-95'
                            : 'border-gray-700/40 bg-gray-900/20 opacity-35 group-hover:opacity-60'
                        } ${hasShootableSelected ? 'ring-1 ring-cyan-300/40 shadow-[0_0_16px_rgba(34,211,238,0.18)]' : ''} ${navigationLocked ? 'cursor-not-allowed opacity-30' : ''}`}
                >
                    {stackCount > 1 && (
                        <div className="absolute inset-0 pointer-events-none">
                            <div className="absolute inset-0 rounded-md border border-red-400/15 opacity-60" style={{ transform: 'translate(3px, -2px)' }} />
                            <div className="absolute inset-0 rounded-md border border-red-400/10 opacity-40" style={{ transform: 'translate(5px, -4px)' }} />
                        </div>
                    )}

                    {top?.thumbnail ? (
                        <div className="absolute inset-0">
                            {topIsVideo ? (
                                <video
                                    src={topThumb}
                                    className="absolute left-1/2 top-1/2 w-[72px] h-[54px] object-cover -translate-x-1/2 -translate-y-1/2 rotate-90"
                                    muted
                                    playsInline
                                    loop
                                    autoPlay
                                    preload="metadata"
                                />
                            ) : (
                                <img
                                    src={top.thumbnail}
                                    alt={top.name || top.cardId || 'Card'}
                                    className="absolute left-1/2 top-1/2 w-[72px] h-[54px] object-cover -translate-x-1/2 -translate-y-1/2 rotate-90"
                                    draggable={false}
                                />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-transparent to-black/35" />
                            <div className="absolute inset-0 ring-1 ring-white/5" />
                        </div>
                    ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className={`w-6 h-6 rounded border ${showLocationTargets ? 'border-red-500/25 bg-red-950/15' : 'border-gray-700 bg-gray-900/30'} ${hasShootableSelected ? 'border-cyan-300/35 shadow-[0_0_18px_rgba(34,211,238,0.12)]' : ''}`} />
                        </div>
                    )}

                    {(showLocationTargets || stackCount > 0) && (
                        <div className="absolute inset-0 pointer-events-none">
                            <div className={`${stackCount > 0 ? 'opacity-0' : 'opacity-100'} absolute inset-0 bg-gradient-to-b from-red-500/5 via-transparent to-transparent`} />
                        </div>
                    )}
                </button>

                {stackCount > 0 && (
                    <div className="absolute -top-2 -right-2 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow-[0_0_10px_rgba(239,68,68,0.35)]">
                        {stackCount}
                    </div>
                )}

                {stackCount > 0 && (
                    <div className="absolute right-16 top-1/2 -translate-y-1/2 hidden group-hover:block focus-within:block pointer-events-auto z-50">
                        <div className="w-64 rounded-xl bg-gray-950/92 border border-red-500/30 shadow-[0_0_30px_rgba(239,68,68,0.18)] backdrop-blur-sm p-2">
                            <div className="text-[10px] font-bold uppercase tracking-widest text-red-200 px-1">{label} Stack</div>
                            <div className="mt-2 space-y-1 max-h-56 overflow-hidden">
                                {stack!.slice(0, 8).map((c: any, idx: number) => (
                                    <div key={`${c.cardId}-${idx}`} className="flex items-center gap-2 px-1 py-1 rounded-lg bg-gray-900/30 border border-gray-800/40">
                                        <div className="w-9 h-6 rounded-md overflow-hidden border border-red-400/20 bg-gray-900/30 flex-shrink-0">
                                            {c.thumbnail ? (
                                                (String(c.thumbnail).toLowerCase().endsWith('.mp4') || String(c.thumbnail).toLowerCase().endsWith('.webm') || String(c.thumbnail).toLowerCase().endsWith('.mov') || String(c.thumbnail).toLowerCase().endsWith('.m4v') || String(c.thumbnail).toLowerCase().endsWith('.avi'))
                                                    ? <video src={c.thumbnail} className="w-full h-full object-cover" muted playsInline loop autoPlay preload="metadata" />
                                                    : <img src={c.thumbnail} alt={c.name || c.cardId} className="w-full h-full object-cover" draggable={false} />
                                            ) : (
                                                <div className="w-full h-full" />
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-[10px] text-gray-200 truncate">{c.name || c.cardId}</div>
                                            <div className="text-[9px] text-gray-500 font-mono truncate">#{idx + 1}</div>
                                        </div>
                                        <div className="ml-auto flex items-center gap-1">
                                            <button type="button" onClick={() => onMove(to, c.id, -1)} disabled={idx === 0} aria-label={`Move ${c.name || c.cardId} up`} className="px-1 text-gray-400 hover:text-white disabled:opacity-25">↑</button>
                                            <button type="button" onClick={() => onMove(to, c.id, 1)} disabled={idx === stackCount - 1} aria-label={`Move ${c.name || c.cardId} down`} className="px-1 text-gray-400 hover:text-white disabled:opacity-25">↓</button>
                                            <button type="button" onClick={() => onReturnToHand(to, c)} aria-label={`Return ${c.name || c.cardId} to Hand`} title="Return to Hand" className="px-1 text-cyan-300 hover:text-cyan-100">H</button>
                                            <button type="button" onClick={() => onDetach(to, c.id)} aria-label={`Detach ${c.name || c.cardId}`} title="Detach (card remains in Library)" className="px-1 text-red-300 hover:text-red-100">×</button>
                                        </div>
                                    </div>
                                ))}
                                {stackCount > 8 && (
                                    <div className="text-[10px] text-gray-500 font-mono px-1">+{stackCount - 8} more…</div>
                                )}
                            </div>
                            <div className="mt-2 text-[9px] text-gray-500 font-mono px-1">Priority: top → bottom</div>
                            <button type="button" onClick={() => onClear(to)} className="mt-2 w-full rounded border border-red-500/30 px-2 py-1 text-[9px] font-mono uppercase tracking-wider text-red-200 hover:bg-red-950/40">Clear attachments</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Layout;

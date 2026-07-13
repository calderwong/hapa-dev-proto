import React, { useRef, useState, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { acquireNexusTexture, resolveTextureSource, type NexusTextureHandle } from './textureCache';

// Tier colors and labels
const TIER_CONFIG: Record<string, { color: string; label: string; glow: number; trim: string }> = {
    common: { color: '#6b7280', label: 'COMMON', glow: 0.2, trim: '#94a3b8' },
    uncommon: { color: '#10b981', label: 'UNCOMMON', glow: 0.3, trim: '#34d399' },
    rare: { color: '#3b82f6', label: 'RARE', glow: 0.4, trim: '#60a5fa' },
    epic: { color: '#a855f7', label: 'EPIC', glow: 0.5, trim: '#c084fc' },
    legendary: { color: '#f97316', label: 'LEGENDARY', glow: 0.6, trim: '#fbbf24' },
    mythic: { color: '#ec4899', label: 'MYTHIC', glow: 0.8, trim: '#f0abfc' },
};

const TIER_TEXT_CLASS: Record<string, string> = {
    common: 'text-gray-400',
    uncommon: 'text-emerald-400',
    rare: 'text-blue-400',
    epic: 'text-purple-400',
    legendary: 'text-orange-400',
    mythic: 'text-pink-400',
};

// Media kind icons
const MEDIA_ICONS: Record<string, string> = {
    video: '🎬',
    image: '🖼️',
    audio: '🎵',
    document: '📄',
};

let MEDIA_OVERLAY_TEXTURE: THREE.CanvasTexture | null = null;
const COMPACT_CARD_PLANE_GEOMETRY = new THREE.PlaneGeometry(1, 1);
const COMPACT_CARD_MATERIAL_CACHE = new Map<string, THREE.MeshBasicMaterial>();

const MEDIA_ACCENT_COLORS: Record<string, string> = {
    video: '#a855f7',
    image: '#22d3ee',
    audio: '#f59e0b',
    document: '#64748b',
};

function getCompactCardMaterial(color: string, opacity = 1, additive = false): THREE.MeshBasicMaterial {
    const key = `${color}:${opacity.toFixed(3)}:${additive ? 'add' : 'normal'}`;
    const cached = COMPACT_CARD_MATERIAL_CACHE.get(key);
    if (cached) return cached;

    const material = new THREE.MeshBasicMaterial({
        color,
        transparent: opacity < 1 || additive,
        opacity,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: opacity >= 1 && !additive,
        depthTest: true,
        side: THREE.DoubleSide,
        toneMapped: false,
    });
    material.userData.nexusSharedMaterial = true;
    COMPACT_CARD_MATERIAL_CACHE.set(key, material);
    return material;
}

function getMediaOverlayTexture(): THREE.CanvasTexture | null {
    if (MEDIA_OVERLAY_TEXTURE) return MEDIA_OVERLAY_TEXTURE;
    if (typeof document === 'undefined') return null;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, canvas.width * 0.52);
    grad.addColorStop(0, 'rgba(255,255,255,0.08)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.02)');
    grad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 0; y < canvas.height; y += 5) {
        ctx.fillRect(0, y, canvas.width, 1);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.03)';
    for (let y = 2; y < canvas.height; y += 5) {
        ctx.fillRect(0, y, canvas.width, 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    MEDIA_OVERLAY_TEXTURE = tex;
    return tex;
}

interface Card3DProps {
    cardId: string;
    name: string;
    tier?: string;
    mediaKind?: string;
    thumbnailUrl?: string;
    videoUrl?: string;
    position?: [number, number, number];
    rotation?: [number, number, number];
    scale?: number;
    isFocused?: boolean;
    isParent?: boolean;
    isChild?: boolean;
    badges?: string[];
    hasSummary?: boolean;
    hasKeyTerms?: boolean;
    hasImages?: boolean;
    childCount?: number;
    labelLodDistance?: number;
    motionEnabled?: boolean;
    textureEnabled?: boolean;
    searchHighlight?: 'match' | 'neighbor' | null;
    videoPlaybackState?: 'active' | 'queued' | null;
    globalMuted?: boolean;
    skills?: string[];
    lore?: string;
    facts?: string[];
    desires?: string[];
    keyTerms?: string[];
    onAssetError?: (issue: { cardId: string; source: string; message: string }) => void;
    onClick?: () => void;
    onDoubleClick?: () => void;
}

export const Card3D: React.FC<Card3DProps> = ({
    cardId,
    name,
    tier = 'common',
    mediaKind = 'document',
    thumbnailUrl,
    videoUrl: _videoUrl,
    position = [0, 0, 0],
    scale = 1,
    isFocused = false,
    isParent = false,
    isChild = false,
    hasSummary = false,
    hasKeyTerms = false,
    hasImages = false,
    childCount = 0,
    labelLodDistance = 12,
    motionEnabled = true,
    textureEnabled = true,
    searchHighlight = null,
    videoPlaybackState = null,
    globalMuted = true,
    skills = [],
    lore,
    facts = [],
    desires = [],
    keyTerms = [],
    onAssetError,
    onClick,
    onDoubleClick,
}) => {
    const groupRef = useRef<THREE.Group>(null);
    const [hovered, setHovered] = useState(false);
    const [showLabel, setShowLabel] = useState(true);
    const { camera } = useThree();
    
    // Card dimensions - slightly smaller for cleaner look
    const cardWidth = 1.8;
    const cardHeight = 2.4;
    const cardDepth = 0.08;
    
    const tierConfig = TIER_CONFIG[tier] || TIER_CONFIG.common;
    const tierTextClass = TIER_TEXT_CLASS[tier] || TIER_TEXT_CLASS.common;
    const mediaIcon = MEDIA_ICONS[mediaKind] || MEDIA_ICONS.document;
    
    // Load texture if thumbnail available
    const [texture, setTexture] = useState<THREE.Texture | null>(null);
    const [textureFailed, setTextureFailed] = useState(false);
    const [resolvedThumbnailUrl, setResolvedThumbnailUrl] = useState<string | null>(null);

    const thumbnailStatusColor = !thumbnailUrl
        ? '#475569'
        : texture
            ? '#22c55e'
            : textureFailed
                ? '#ef4444'
                : resolvedThumbnailUrl
                    ? '#f59e0b'
                    : '#38bdf8';

    useEffect(() => {
        let cancelled = false;
        let handle: NexusTextureHandle | null = null;
        setTexture(null);
        setTextureFailed(false);
        setResolvedThumbnailUrl(null);
        if (!thumbnailUrl || !textureEnabled) return;

        (async () => {
            try {
                const url = await resolveTextureSource(thumbnailUrl);
                if (cancelled) return;
                setResolvedThumbnailUrl(url);

                const nextHandle = await acquireNexusTexture(url);
                if (cancelled) {
                    nextHandle.release();
                    return;
                }

                handle = nextHandle;
                setTexture(nextHandle.texture);
            } catch (error) {
                if (cancelled) return;
                setTexture(null);
                setTextureFailed(true);
                onAssetError?.({
                    cardId,
                    source: thumbnailUrl,
                    message: error instanceof Error ? error.message : 'Unable to load thumbnail texture',
                });
            }
        })();

        return () => {
            cancelled = true;
            handle?.release();
        };
    }, [cardId, onAssetError, textureEnabled, thumbnailUrl]);

    const mediaOverlayTexture = useMemo(() => getMediaOverlayTexture(), []);
    
    // Floating animation - more subtle for non-focused cards
    // Also compute distance-based LOD for labels
    useFrame((state) => {
        if (groupRef.current) {
            if (motionEnabled) {
                const floatIntensity = isFocused ? 0.08 : 0.04;
                const rotateIntensity = isFocused ? 0.03 : hovered ? 0.02 : 0;
                groupRef.current.position.y = position[1] + Math.sin(state.clock.elapsedTime * 0.5 + cardId.charCodeAt(0)) * floatIntensity;

                const baseRotY = Math.sin(state.clock.elapsedTime * 0.3) * rotateIntensity;
                const camDx = camera.position.x - groupRef.current.position.x;
                const camDy = camera.position.y - groupRef.current.position.y;
                const tiltX = hovered && !isFocused ? THREE.MathUtils.clamp(camDy * 0.03, -0.18, 0.18) : 0;
                const tiltY = hovered && !isFocused ? THREE.MathUtils.clamp(-camDx * 0.03, -0.18, 0.18) : 0;
                groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, tiltX, 0.12);
                groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, baseRotY + tiltY, 0.12);
                groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, 0, 0.12);
            } else {
                groupRef.current.position.y = position[1];
                groupRef.current.rotation.x = 0;
                groupRef.current.rotation.y = 0;
                groupRef.current.rotation.z = 0;
            }

            // Distance-based label LOD
            const dist = camera.position.distanceTo(groupRef.current.position);
            const shouldShow = isFocused || hovered || dist < labelLodDistance;
            if (shouldShow !== showLabel) setShowLabel(shouldShow);
        }
    });
    
    // Utility indicators
    const utilityChips: string[] = [];
    if (hasSummary) utilityChips.push('SUM');
    if (hasKeyTerms) utilityChips.push('KEY');
    if (hasImages) utilityChips.push('IMG');
    if (childCount > 0) utilityChips.push(`CH ${childCount}`);

    const mediaWidth = cardWidth - 0.24;
    const mediaHeight = cardHeight * 0.56;

    const renderRichChassis = isFocused || hovered || showLabel;
    const detailLevel = isFocused ? 2 : hovered || showLabel ? 1 : 0;
    const trimOpacity = isFocused ? 0.95 : hovered ? 0.75 : 0.55;
    const lensOpacity = isFocused ? 0.16 : hovered ? 0.12 : 0.07;
    const searchHighlightColor = searchHighlight === 'match'
        ? '#fbbf24'
        : searchHighlight === 'neighbor'
            ? '#22d3ee'
            : null;
    const videoPlaybackColor = videoPlaybackState === 'active'
        ? '#f59e0b'
        : videoPlaybackState === 'queued'
            ? '#64748b'
            : null;

    const lorePreview = useMemo(() => {
        const raw = String(lore ?? '').replace(/\s+/g, ' ').trim();
        if (!raw) return undefined;
        const max = detailLevel >= 2 ? 110 : 60;
        return raw.length > max ? `${raw.slice(0, max - 1)}…` : raw;
    }, [detailLevel, lore]);

    const factChips = useMemo(() => {
        const arr = Array.isArray(facts) ? facts : [];
        const max = detailLevel >= 2 ? 2 : 0;
        return max > 0 ? arr.filter(Boolean).slice(0, max) : [];
    }, [detailLevel, facts]);

    const desireChips = useMemo(() => {
        const arr = Array.isArray(desires) ? desires : [];
        const max = detailLevel >= 2 ? 2 : 0;
        return max > 0 ? arr.filter(Boolean).slice(0, max) : [];
    }, [detailLevel, desires]);
    
    return (
        <group
            ref={groupRef}
            position={position}
            scale={hovered && !isFocused ? scale * 1.05 : scale}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            onPointerOver={() => setHovered(true)}
            onPointerOut={() => setHovered(false)}
        >
            <mesh position={[0, 0, -0.16]} scale={[1.2, 1.2, 1]}>
                <planeGeometry args={[cardWidth, cardHeight]} />
                <meshBasicMaterial
                    color={tierConfig.color}
                    transparent
                    opacity={isFocused ? tierConfig.glow * 1.1 : hovered ? tierConfig.glow * 0.75 : tierConfig.glow * 0.25}
                    side={THREE.DoubleSide}
                />
            </mesh>

            <RoundedBox
                args={[cardWidth + 0.06, cardHeight + 0.06, cardDepth + 0.02]}
                radius={0.09}
                smoothness={4}
                position={[0, 0, 0]}
                castShadow
                receiveShadow
            >
                <meshStandardMaterial
                    color={tierConfig.trim}
                    metalness={0.9}
                    roughness={0.18}
                    emissive={tierConfig.trim}
                    emissiveIntensity={isFocused ? 0.25 : hovered ? 0.12 : 0.05}
                />
            </RoundedBox>

            <RoundedBox
                args={[cardWidth, cardHeight, cardDepth]}
                radius={0.085}
                smoothness={4}
                position={[0, 0, 0.005]}
                castShadow
                receiveShadow
            >
                <meshPhysicalMaterial
                    color="#060b14"
                    metalness={0.38}
                    roughness={0.64}
                    clearcoat={0.52}
                    clearcoatRoughness={0.62}
                />
            </RoundedBox>

            {renderRichChassis && (
                <>
                    <RoundedBox
                        args={[0.055, cardHeight - 0.34, 0.035]}
                        radius={0.02}
                        smoothness={3}
                        position={[-cardWidth / 2 + 0.075, -0.04, cardDepth / 2 + 0.028]}
                    >
                        <meshStandardMaterial
                            color={tierConfig.trim}
                            metalness={0.88}
                            roughness={0.22}
                            emissive={tierConfig.color}
                            emissiveIntensity={isFocused ? 0.18 : 0.07}
                            transparent
                            opacity={trimOpacity}
                        />
                    </RoundedBox>
                    <RoundedBox
                        args={[0.055, cardHeight - 0.34, 0.035]}
                        radius={0.02}
                        smoothness={3}
                        position={[cardWidth / 2 - 0.075, -0.04, cardDepth / 2 + 0.028]}
                    >
                        <meshStandardMaterial
                            color={tierConfig.trim}
                            metalness={0.88}
                            roughness={0.22}
                            emissive={tierConfig.color}
                            emissiveIntensity={isFocused ? 0.18 : 0.07}
                            transparent
                            opacity={trimOpacity}
                        />
                    </RoundedBox>
                </>
            )}
            
            {/* Quality bar at top */}
            <mesh position={[0, cardHeight / 2 - 0.06, cardDepth / 2 + 0.005]}>
                <planeGeometry args={[cardWidth - 0.1, 0.08]} />
                <meshBasicMaterial color={tierConfig.trim} />
            </mesh>

            <mesh position={[cardWidth / 2 - 0.14, cardHeight / 2 - 0.14, cardDepth / 2 + 0.01]}>
                <ringGeometry args={[0.04, 0.067, 18]} />
                <meshStandardMaterial
                    color={tierConfig.trim}
                    metalness={0.92}
                    roughness={0.2}
                    emissive={tierConfig.color}
                    emissiveIntensity={hovered || isFocused ? 0.24 : 0.08}
                />
            </mesh>
            <mesh position={[cardWidth / 2 - 0.14, cardHeight / 2 - 0.14, cardDepth / 2 + 0.012]}>
                <circleGeometry args={[0.026, 16]} />
                <meshBasicMaterial color="#020617" toneMapped={false} />
            </mesh>
            
            {/* Main content area - show thumbnail or placeholder */}
            <RoundedBox
                args={[mediaWidth + 0.08, mediaHeight + 0.08, 0.02]}
                radius={0.06}
                smoothness={4}
                position={[0, 0.15, cardDepth / 2 - 0.01]}
            >
                <meshStandardMaterial
                    color="#070b12"
                    metalness={0.65}
                    roughness={0.28}
                    emissive={tierConfig.trim}
                    emissiveIntensity={isFocused ? 0.1 : hovered ? 0.06 : 0.025}
                />
            </RoundedBox>

            <mesh position={[0, 0.15, cardDepth / 2 + 0.02]} renderOrder={2000}>
                <planeGeometry args={[mediaWidth, mediaHeight]} />
                {texture ? (
                    <meshBasicMaterial
                        key={`thumb-tex:${resolvedThumbnailUrl || 'unknown'}`}
                        map={texture}
                        toneMapped={false}
                        depthWrite={false}
                        depthTest={false}
                        side={THREE.DoubleSide}
                    />
                ) : (
                    <meshBasicMaterial
                        key="thumb-fallback"
                        color="#0f172a"
                        toneMapped={false}
                        depthWrite={false}
                        depthTest={false}
                        side={THREE.DoubleSide}
                    />
                )}
            </mesh>

            {renderRichChassis && (
                <>
                    {[
                        [-1, 1],
                        [1, 1],
                        [-1, -1],
                        [1, -1],
                    ].map(([xSign, ySign]) => (
                        <group
                            key={`bracket:${xSign}:${ySign}`}
                            position={[
                                xSign * (mediaWidth / 2 - 0.08),
                                0.15 + ySign * (mediaHeight / 2 - 0.08),
                                cardDepth / 2 + 0.033,
                            ]}
                            rotation={[0, 0, xSign * ySign < 0 ? Math.PI / 2 : 0]}
                        >
                            <mesh position={[xSign * 0.045, 0, 0]} renderOrder={2010}>
                                <planeGeometry args={[0.12, 0.018]} />
                                <meshBasicMaterial color={tierConfig.trim} transparent opacity={trimOpacity} depthWrite={false} toneMapped={false} />
                            </mesh>
                            <mesh position={[0, ySign * 0.045, 0]} renderOrder={2010}>
                                <planeGeometry args={[0.018, 0.12]} />
                                <meshBasicMaterial color={tierConfig.trim} transparent opacity={trimOpacity} depthWrite={false} toneMapped={false} />
                            </mesh>
                        </group>
                    ))}
                    <mesh position={[0, 0.15, cardDepth / 2 + 0.034]} renderOrder={2015}>
                        <planeGeometry args={[mediaWidth + 0.02, mediaHeight + 0.02]} />
                        <meshPhysicalMaterial
                            color="#dbeafe"
                            transparent
                            opacity={lensOpacity}
                            roughness={0.03}
                            metalness={0}
                            transmission={0.35}
                            thickness={0.04}
                            ior={1.2}
                            clearcoat={1}
                            clearcoatRoughness={0.08}
                            depthWrite={false}
                        />
                    </mesh>
                </>
            )}

            {!texture && (
                <mesh position={[0, 0.15, cardDepth / 2 + 0.009]} renderOrder={11}>
                    <planeGeometry args={[mediaWidth + 0.02, mediaHeight + 0.02]} />
                    <meshPhysicalMaterial
                        color="#0ea5e9"
                        transparent
                        opacity={isFocused ? 0.14 : hovered ? 0.11 : 0.08}
                        roughness={0.06}
                        metalness={0}
                        transmission={0.7}
                        thickness={0.08}
                        ior={1.15}
                        clearcoat={1}
                        clearcoatRoughness={0.14}
                        depthWrite={false}
                        depthTest={false}
                    />
                </mesh>
            )}

            {mediaOverlayTexture && !texture && (
                <mesh position={[0, 0.15, cardDepth / 2 + 0.0105]} renderOrder={12}>
                    <planeGeometry args={[mediaWidth + 0.03, mediaHeight + 0.03]} />
                    <meshBasicMaterial
                        map={mediaOverlayTexture}
                        color="#ffffff"
                        transparent
                        opacity={isFocused ? 0.24 : hovered ? 0.18 : 0.12}
                        blending={THREE.AdditiveBlending}
                        depthWrite={false}
                        depthTest={false}
                    />
                </mesh>
            )}

            {!texture && (
                <mesh position={[0, 0.05, cardDepth / 2 + 0.012]} renderOrder={20}>
                    <planeGeometry args={[cardWidth - 0.12, cardHeight - 0.18]} />
                    <meshPhysicalMaterial
                        color="#0ea5e9"
                        transparent
                        opacity={0.08}
                        roughness={0.08}
                        metalness={0}
                        transmission={0.6}
                        thickness={0.1}
                        ior={1.15}
                        clearcoat={1}
                        clearcoatRoughness={0.12}
                        depthWrite={false}
                        depthTest={false}
                    />
                </mesh>
            )}
            
            {/* HTML overlay for rich content (LOD: hidden when far) */}
            {showLabel && (
            <Html
                position={[0, -cardHeight * 0.28, cardDepth / 2 + 0.02]}
                center
                distanceFactor={6}
                wrapperClass="pointer-events-none"
            >
                <div className="select-none w-44">
                    <div className="rounded-lg border border-gray-700/60 bg-gray-950/80 backdrop-blur-sm px-2 py-1.5 shadow-[0_0_18px_rgba(15,23,42,0.7)]">
                        <div className="flex items-center justify-between">
                            <div
                                className={`text-[8px] font-bold tracking-[0.22em] opacity-90 ${tierTextClass}`}
                            >
                                {tierConfig.label}
                            </div>
                            <div className="flex items-center gap-1">
                                <span className="rounded border border-gray-700/60 bg-black/30 px-1 text-[7px] font-mono text-gray-400">HAPA</span>
                                <span className="text-[10px] opacity-75">{mediaIcon}</span>
                            </div>
                        </div>

                        {videoPlaybackState && (
                            <div className={`mt-1 rounded border px-1.5 py-0.5 text-center text-[7px] font-mono ${
                                videoPlaybackState === 'active'
                                    ? 'border-amber-500/35 bg-amber-950/35 text-amber-200'
                                    : 'border-gray-700/70 bg-gray-900/70 text-gray-400'
                            }`}>
                                {videoPlaybackState === 'active'
                                    ? globalMuted ? 'VIDEO ACTIVE / MUTED' : 'VIDEO ACTIVE / AUDIO'
                                    : 'VIDEO QUEUED'}
                            </div>
                        )}

                        {(!thumbnailUrl || !texture || textureFailed) && (
                            <div className="mt-1 flex items-center justify-center h-16 rounded bg-gray-900/60 border border-gray-800/60">
                                <span className="text-2xl opacity-60">{mediaIcon}</span>
                            </div>
                        )}

                        <div className="mt-1 text-white text-[11px] font-mono text-center rounded bg-black/40 border border-gray-800/60 px-2 py-1 truncate">
                            {name?.substring(0, 28) || 'Untitled'}
                        </div>

                        {utilityChips.length > 0 && (
                            <div className="flex justify-center gap-1 mt-1">
                                {utilityChips.map((chip, i) => (
                                    <span key={i} className="text-[7px] font-mono bg-gray-800/70 border border-gray-700/70 text-gray-200 px-1 rounded">
                                        {chip}
                                    </span>
                                ))}
                            </div>
                        )}
                    
                    {/* Relationship indicator */}
                    {(isParent || isChild) && (
                        <div className={`text-center text-[9px] font-mono mt-1 ${
                            isParent ? 'text-cyan-400' : 'text-purple-400'
                        }`}>
                            {isParent ? '▲ PARENT' : '▼ CHILD'}
                        </div>
                    )}
                    
                    {/* Key Terms / Skills */}
                    {keyTerms.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap justify-center gap-0.5">
                            {keyTerms.slice(0, 3).map((term, i) => (
                                <span key={i} className="text-[7px] font-mono bg-emerald-950/70 border border-emerald-500/25 text-emerald-300 px-1 py-0.5 rounded">
                                    {term.length > 12 ? term.slice(0, 10) + '…' : term}
                                </span>
                            ))}
                        </div>
                    )}
                    
                    {/* Skills */}
                    {skills.length > 0 && (
                        <div className="mt-1 flex flex-wrap justify-center gap-0.5">
                            {skills.slice(0, detailLevel >= 2 ? 3 : 2).map((skill, i) => (
                                <span key={i} className="text-[7px] bg-amber-950/70 border border-amber-500/25 text-amber-300 px-1 py-0.5 rounded font-bold">
                                    {skill.length > 10 ? skill.slice(0, 8) + '…' : skill}
                                </span>
                            ))}
                        </div>
                    )}

                    {(factChips.length > 0 || desireChips.length > 0) && (
                        <div className="mt-1 flex flex-wrap justify-center gap-0.5">
                            {factChips.map((t, i) => (
                                <span key={`f:${i}`} className="text-[7px] bg-cyan-950/60 border border-cyan-500/25 text-cyan-200 px-1 py-0.5 rounded">
                                    {String(t).length > 18 ? String(t).slice(0, 16) + '…' : String(t)}
                                </span>
                            ))}
                            {desireChips.map((t, i) => (
                                <span key={`d:${i}`} className="text-[7px] bg-fuchsia-950/55 border border-fuchsia-500/25 text-fuchsia-200 px-1 py-0.5 rounded">
                                    {String(t).length > 18 ? String(t).slice(0, 16) + '…' : String(t)}
                                </span>
                            ))}
                        </div>
                    )}
                    
                    {/* Lore snippet */}
                    {lorePreview && detailLevel >= 1 && (
                        <div className="mt-1 text-[6px] text-gray-400 italic text-center leading-tight max-h-6 overflow-hidden">
                            "{lorePreview}"
                        </div>
                    )}
                    </div>
                </div>
            </Html>
            )}

            {isFocused && (
                <mesh position={[cardWidth / 2 - 0.11, cardHeight / 2 - 0.11, cardDepth / 2 + 0.03]} renderOrder={50}>
                    <circleGeometry args={[0.03, 16]} />
                    <meshBasicMaterial color={thumbnailStatusColor} toneMapped={false} depthWrite={false} depthTest={false} />
                </mesh>
            )}

            {searchHighlightColor && (
                <mesh position={[0, 0, -0.095]} rotation={[0, 0, 0]} renderOrder={45}>
                    <ringGeometry args={[cardWidth * 0.59, cardWidth * 0.65, 6]} />
                    <meshBasicMaterial
                        color={searchHighlightColor}
                        transparent
                        opacity={searchHighlight === 'match' ? 0.9 : 0.46}
                        side={THREE.DoubleSide}
                        toneMapped={false}
                    />
                </mesh>
            )}

            {videoPlaybackColor && (
                <mesh position={[-cardWidth / 2 + 0.14, cardHeight / 2 - 0.14, cardDepth / 2 + 0.04]} renderOrder={52}>
                    <ringGeometry args={[0.045, 0.075, 16]} />
                    <meshBasicMaterial
                        color={videoPlaybackColor}
                        transparent
                        opacity={videoPlaybackState === 'active' ? 0.9 : 0.45}
                        toneMapped={false}
                    />
                </mesh>
            )}
            
            {/* Focus ring - animated */}
            {isFocused && (
                <mesh position={[0, 0, -0.08]} rotation={[0, 0, 0]}>
                    <ringGeometry args={[cardWidth * 0.52, cardWidth * 0.56, 6]} />
                    <meshBasicMaterial
                        color={tierConfig.color}
                        transparent
                        opacity={0.8}
                        side={THREE.DoubleSide}
                    />
                </mesh>
            )}
        </group>
    );
};

interface CompactCard3DProps {
    cardId: string;
    name: string;
    tier?: string;
    mediaKind?: string;
    position?: [number, number, number];
    scale?: number;
    isFocused?: boolean;
    isParent?: boolean;
    isChild?: boolean;
    childCount?: number;
    searchHighlight?: 'match' | 'neighbor' | null;
    onClick?: () => void;
    onDoubleClick?: () => void;
}

export const CompactCard3D: React.FC<CompactCard3DProps> = ({
    cardId,
    name,
    tier = 'common',
    mediaKind = 'document',
    position = [0, 0, 0],
    scale = 1,
    isFocused = false,
    isParent = false,
    isChild = false,
    childCount = 0,
    searchHighlight = null,
    onClick,
    onDoubleClick,
}) => {
    const [hovered, setHovered] = useState(false);
    const tierConfig = TIER_CONFIG[tier] || TIER_CONFIG.common;
    const mediaIcon = MEDIA_ICONS[mediaKind] || MEDIA_ICONS.document;
    const mediaAccent = MEDIA_ACCENT_COLORS[mediaKind] || MEDIA_ACCENT_COLORS.document;
    const relationColor = isParent ? '#22d3ee' : isChild ? '#a855f7' : tierConfig.trim;
    const searchHighlightColor = searchHighlight === 'match'
        ? '#fbbf24'
        : searchHighlight === 'neighbor'
            ? '#22d3ee'
            : null;
    const cardWidth = 1.8;
    const cardHeight = 2.4;

    return (
        <group
            position={position}
            scale={(hovered || isFocused || searchHighlight === 'match') ? scale * 1.08 : scale}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            onPointerOver={() => setHovered(true)}
            onPointerOut={() => setHovered(false)}
            dispose={null}
        >
            <mesh scale={[cardWidth, cardHeight, 1]} renderOrder={30}>
                <primitive attach="geometry" object={COMPACT_CARD_PLANE_GEOMETRY} />
                <primitive attach="material" object={getCompactCardMaterial('#050914', 0.96)} />
            </mesh>

            <mesh position={[0, cardHeight / 2 - 0.06, 0.012]} scale={[cardWidth - 0.12, 0.08, 1]} renderOrder={31}>
                <primitive attach="geometry" object={COMPACT_CARD_PLANE_GEOMETRY} />
                <primitive attach="material" object={getCompactCardMaterial(tierConfig.trim, 0.92)} />
            </mesh>

            <mesh position={[0, 0.08, 0.014]} scale={[cardWidth - 0.34, cardHeight * 0.54, 1]} renderOrder={31}>
                <primitive attach="geometry" object={COMPACT_CARD_PLANE_GEOMETRY} />
                <primitive attach="material" object={getCompactCardMaterial(mediaAccent, hovered || isFocused ? 0.22 : 0.12)} />
            </mesh>

            <mesh position={[0, -cardHeight / 2 + 0.12, 0.016]} scale={[cardWidth - 0.34, 0.055, 1]} renderOrder={32}>
                <primitive attach="geometry" object={COMPACT_CARD_PLANE_GEOMETRY} />
                <primitive attach="material" object={getCompactCardMaterial(relationColor, isParent || isChild ? 0.9 : 0.45)} />
            </mesh>

            {searchHighlightColor && (
                <mesh position={[0, 0, -0.02]} scale={[cardWidth * 1.12, cardHeight * 1.12, 1]} renderOrder={28}>
                    <primitive attach="geometry" object={COMPACT_CARD_PLANE_GEOMETRY} />
                    <primitive attach="material" object={getCompactCardMaterial(searchHighlightColor, searchHighlight === 'match' ? 0.26 : 0.16, true)} />
                </mesh>
            )}

            {(hovered || isFocused) && (
                <mesh position={[0, 0, -0.018]} scale={[cardWidth * 1.08, cardHeight * 1.08, 1]} renderOrder={29}>
                    <primitive attach="geometry" object={COMPACT_CARD_PLANE_GEOMETRY} />
                    <primitive attach="material" object={getCompactCardMaterial(tierConfig.color, isFocused ? 0.22 : 0.14, true)} />
                </mesh>
            )}

            {(hovered || isFocused) && (
                <Html
                    position={[0, -cardHeight * 0.64, 0.04]}
                    center
                    distanceFactor={7}
                    wrapperClass="pointer-events-none"
                >
                    <div className="select-none w-36 rounded-md border border-gray-700/70 bg-gray-950/85 px-2 py-1 text-center shadow-[0_0_14px_rgba(15,23,42,0.75)]">
                        <div className="flex items-center justify-center gap-1 text-[9px] font-mono text-gray-300">
                            <span>{mediaIcon}</span>
                            <span className="truncate">{name || 'Untitled'}</span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-center gap-1 text-[7px] font-mono">
                            <span style={{ color: tierConfig.trim }}>{tierConfig.label}</span>
                            <span className="text-gray-500">{cardId.slice(-4)}</span>
                            {childCount > 0 && <span className="text-purple-300">CH {childCount}</span>}
                        </div>
                    </div>
                </Html>
            )}
        </group>
    );
};

export default Card3D;

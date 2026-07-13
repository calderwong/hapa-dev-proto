export type NexusQualityLevel = 'low' | 'medium' | 'high';
export type NexusQualityMode = 'auto' | NexusQualityLevel;

export const NEXUS_QUALITY_LEVELS: NexusQualityLevel[] = ['low', 'medium', 'high'];
export const NEXUS_QUALITY_MODES: NexusQualityMode[] = ['auto', ...NEXUS_QUALITY_LEVELS];

export const NEXUS_QUALITY_TARGET_FPS = 60;
export const NEXUS_QUALITY_DEGRADE_FPS = 30;
export const NEXUS_QUALITY_RECOVER_FPS = 52;
export const NEXUS_QUALITY_DEGRADE_SECONDS = 1.5;
export const NEXUS_QUALITY_RECOVER_SECONDS = 6;

export type NexusTexturePolicy = 'focused-only' | 'nearby' | 'all';

export interface NexusQualityProfile {
    level: NexusQualityLevel;
    label: string;
    targetFps: number;
    degradeFps: number;
    recoverFps: number;
    degradeAfterSeconds: number;
    recoverAfterSeconds: number;
    bloomEnabled: boolean;
    bloomIntensity: number;
    starCount: number;
    starFactor: number;
    starSpeed: number;
    edgeParticlesEnabled: boolean;
    cardMotionEnabled: boolean;
    componentMotionEnabled: boolean;
    labelDistanceMultiplier: number;
    cardTexturePolicy: NexusTexturePolicy;
    componentTexturesEnabled: boolean;
    maxActiveVideoTextures: number;
    compactGlobalCardThreshold: number;
    canvasDpr: [number, number];
    shadowsEnabled: boolean;
    reducedMotionApplied: boolean;
}

const BASE_PROFILES: Record<NexusQualityLevel, Omit<NexusQualityProfile, 'reducedMotionApplied'>> = {
    low: {
        level: 'low',
        label: 'Low',
        targetFps: NEXUS_QUALITY_TARGET_FPS,
        degradeFps: NEXUS_QUALITY_DEGRADE_FPS,
        recoverFps: NEXUS_QUALITY_RECOVER_FPS,
        degradeAfterSeconds: NEXUS_QUALITY_DEGRADE_SECONDS,
        recoverAfterSeconds: NEXUS_QUALITY_RECOVER_SECONDS,
        bloomEnabled: false,
        bloomIntensity: 0,
        starCount: 700,
        starFactor: 1.8,
        starSpeed: 0,
        edgeParticlesEnabled: false,
        cardMotionEnabled: false,
        componentMotionEnabled: false,
        labelDistanceMultiplier: 0.55,
        cardTexturePolicy: 'focused-only',
        componentTexturesEnabled: false,
        maxActiveVideoTextures: 1,
        compactGlobalCardThreshold: 48,
        canvasDpr: [1, 1],
        shadowsEnabled: false,
    },
    medium: {
        level: 'medium',
        label: 'Medium',
        targetFps: NEXUS_QUALITY_TARGET_FPS,
        degradeFps: NEXUS_QUALITY_DEGRADE_FPS,
        recoverFps: NEXUS_QUALITY_RECOVER_FPS,
        degradeAfterSeconds: NEXUS_QUALITY_DEGRADE_SECONDS,
        recoverAfterSeconds: NEXUS_QUALITY_RECOVER_SECONDS,
        bloomEnabled: true,
        bloomIntensity: 0.3,
        starCount: 2200,
        starFactor: 3,
        starSpeed: 0.45,
        edgeParticlesEnabled: true,
        cardMotionEnabled: true,
        componentMotionEnabled: false,
        labelDistanceMultiplier: 0.78,
        cardTexturePolicy: 'nearby',
        componentTexturesEnabled: true,
        maxActiveVideoTextures: 2,
        compactGlobalCardThreshold: 96,
        canvasDpr: [1, 1.35],
        shadowsEnabled: false,
    },
    high: {
        level: 'high',
        label: 'High',
        targetFps: NEXUS_QUALITY_TARGET_FPS,
        degradeFps: NEXUS_QUALITY_DEGRADE_FPS,
        recoverFps: NEXUS_QUALITY_RECOVER_FPS,
        degradeAfterSeconds: NEXUS_QUALITY_DEGRADE_SECONDS,
        recoverAfterSeconds: NEXUS_QUALITY_RECOVER_SECONDS,
        bloomEnabled: true,
        bloomIntensity: 0.5,
        starCount: 5000,
        starFactor: 4,
        starSpeed: 1,
        edgeParticlesEnabled: true,
        cardMotionEnabled: true,
        componentMotionEnabled: true,
        labelDistanceMultiplier: 1,
        cardTexturePolicy: 'all',
        componentTexturesEnabled: true,
        maxActiveVideoTextures: 3,
        compactGlobalCardThreshold: 120,
        canvasDpr: [1, 1.75],
        shadowsEnabled: true,
    },
};

export const getNexusQualityProfile = (
    level: NexusQualityLevel,
    options: { reducedMotion?: boolean } = {},
): NexusQualityProfile => {
    const base = BASE_PROFILES[level] || BASE_PROFILES.high;
    const profile: NexusQualityProfile = {
        ...base,
        canvasDpr: [...base.canvasDpr],
        reducedMotionApplied: false,
    };

    if (!options.reducedMotion) return profile;

    return {
        ...profile,
        bloomEnabled: false,
        bloomIntensity: 0,
        starCount: Math.min(profile.starCount, 900),
        starFactor: Math.min(profile.starFactor, 2),
        starSpeed: 0,
        edgeParticlesEnabled: false,
        cardMotionEnabled: false,
        componentMotionEnabled: false,
        labelDistanceMultiplier: Math.min(profile.labelDistanceMultiplier, 0.78),
        maxActiveVideoTextures: Math.min(profile.maxActiveVideoTextures, 1),
        shadowsEnabled: false,
        reducedMotionApplied: true,
    };
};

export const getNextLowerQualityLevel = (level: NexusQualityLevel): NexusQualityLevel => {
    if (level === 'high') return 'medium';
    if (level === 'medium') return 'low';
    return 'low';
};

export const getNextHigherQualityLevel = (level: NexusQualityLevel): NexusQualityLevel => {
    if (level === 'low') return 'medium';
    if (level === 'medium') return 'high';
    return 'high';
};

export const isNexusQualityMode = (mode: string | null | undefined): mode is NexusQualityMode => (
    !!mode && NEXUS_QUALITY_MODES.includes(mode as NexusQualityMode)
);

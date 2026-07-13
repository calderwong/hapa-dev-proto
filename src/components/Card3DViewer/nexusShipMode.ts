import type { NexusQualityLevel } from './nexusQuality';

export type NexusShipModePolicy = {
    motionScale: number;
    effectsEnabled: boolean;
    reticleOpacity: number;
    projectileLimit: number;
    label: string;
};

export const getNexusShipModePolicy = (input: {
    qualityLevel: NexusQualityLevel;
    reducedMotion: boolean;
}): NexusShipModePolicy => {
    if (input.reducedMotion) {
        return {
            motionScale: 0.35,
            effectsEnabled: false,
            reticleOpacity: 0.42,
            projectileLimit: 2,
            label: 'reduced',
        };
    }

    if (input.qualityLevel === 'low') {
        return {
            motionScale: 0.55,
            effectsEnabled: false,
            reticleOpacity: 0.5,
            projectileLimit: 3,
            label: 'low',
        };
    }

    if (input.qualityLevel === 'medium') {
        return {
            motionScale: 0.78,
            effectsEnabled: true,
            reticleOpacity: 0.58,
            projectileLimit: 5,
            label: 'medium',
        };
    }

    return {
        motionScale: 1,
        effectsEnabled: true,
        reticleOpacity: 0.65,
        projectileLimit: 7,
        label: 'high',
    };
};

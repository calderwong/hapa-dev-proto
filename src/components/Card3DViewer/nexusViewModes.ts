import type { ViewMode } from './viewer3DStore.ts';

export type NexusFormationType = 'spiral' | 'helix' | 'sphere' | 'grid' | 'cylinder' | 'wave' | 'dna';

export type NexusComponentVisibility = 'all' | 'media' | 'none';

export type NexusViewModeBehavior = {
    label: string;
    accent: string;
    scopeMode: 'local' | 'global';
    formation: NexusFormationType;
    showComponents: boolean;
    componentVisibility: NexusComponentVisibility;
    includeParent: boolean;
    includeChildren: boolean;
    includeSiblings: boolean;
    includeContext: boolean;
    edgeStructural: boolean;
    edgeFlow: boolean;
    edgeParts: boolean;
    globalEdgeCap: 0 | 150 | 450;
    cameraPreset: 'focus' | 'top' | 'wide';
};

export const NEXUS_VIEW_MODE_LABELS: Array<{ mode: ViewMode; label: string }> = [
    { mode: 'constellation', label: 'CONSTELLATION' },
    { mode: 'focus', label: 'FOCUS' },
    { mode: 'theatre', label: 'THEATRE' },
    { mode: 'lineage', label: 'LINEAGE' },
    { mode: 'badges', label: 'BADGES' },
];

export const NEXUS_VIEW_MODE_BEHAVIOR: Record<ViewMode, NexusViewModeBehavior> = {
    constellation: {
        label: 'Constellation',
        accent: 'cyan',
        scopeMode: 'local',
        formation: 'spiral',
        showComponents: true,
        componentVisibility: 'all',
        includeParent: true,
        includeChildren: true,
        includeSiblings: true,
        includeContext: true,
        edgeStructural: true,
        edgeFlow: true,
        edgeParts: true,
        globalEdgeCap: 450,
        cameraPreset: 'wide',
    },
    focus: {
        label: 'Focus',
        accent: 'emerald',
        scopeMode: 'local',
        formation: 'spiral',
        showComponents: true,
        componentVisibility: 'all',
        includeParent: false,
        includeChildren: false,
        includeSiblings: false,
        includeContext: false,
        edgeStructural: false,
        edgeFlow: true,
        edgeParts: true,
        globalEdgeCap: 150,
        cameraPreset: 'focus',
    },
    theatre: {
        label: 'Theatre',
        accent: 'amber',
        scopeMode: 'local',
        formation: 'spiral',
        showComponents: true,
        componentVisibility: 'media',
        includeParent: false,
        includeChildren: false,
        includeSiblings: false,
        includeContext: false,
        edgeStructural: false,
        edgeFlow: true,
        edgeParts: true,
        globalEdgeCap: 0,
        cameraPreset: 'focus',
    },
    lineage: {
        label: 'Lineage',
        accent: 'purple',
        scopeMode: 'local',
        formation: 'spiral',
        showComponents: false,
        componentVisibility: 'none',
        includeParent: true,
        includeChildren: true,
        includeSiblings: false,
        includeContext: false,
        edgeStructural: true,
        edgeFlow: false,
        edgeParts: false,
        globalEdgeCap: 150,
        cameraPreset: 'top',
    },
    badges: {
        label: 'Badges',
        accent: 'pink',
        scopeMode: 'global',
        formation: 'sphere',
        showComponents: false,
        componentVisibility: 'none',
        includeParent: false,
        includeChildren: false,
        includeSiblings: false,
        includeContext: false,
        edgeStructural: false,
        edgeFlow: false,
        edgeParts: false,
        globalEdgeCap: 0,
        cameraPreset: 'wide',
    },
};

export const NEXUS_MODE_KEY_BINDINGS: Record<string, ViewMode> = {
    '1': 'constellation',
    '2': 'focus',
    '3': 'theatre',
    '4': 'lineage',
    '5': 'badges',
};

export const getNexusViewModeFromKey = (key: string): ViewMode | undefined => NEXUS_MODE_KEY_BINDINGS[key];

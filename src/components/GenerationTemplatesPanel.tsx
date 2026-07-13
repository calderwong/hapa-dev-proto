import React, { useEffect, useMemo, useState } from 'react';
import type { GenerationMediaType, GenerationTemplate, GenerationTemplateSettings, GenerationWorkflow } from '../types';
import { FALLBACK_GENERATION_TEMPLATE_SETTINGS } from '../data/generationTemplateFallback';

const WORKFLOWS: Array<{ id: GenerationWorkflow; label: string }> = [
    { id: 'cms', label: 'CMS' },
    { id: 'healing', label: 'Healing' },
    { id: 'hell-week', label: 'Hell Week' },
    { id: 'wormhole', label: 'Wormhole' },
    { id: 'forge', label: 'Forge' },
];

const EMPTY_SETTINGS: GenerationTemplateSettings = {
    templates: [],
    defaults: { cms: {}, healing: {}, 'hell-week': {}, wormhole: {}, forge: {} },
};

const GenerationTemplatesPanel: React.FC = () => {
    const [settings, setSettings] = useState<GenerationTemplateSettings>(EMPTY_SETTINGS);
    const [selectedId, setSelectedId] = useState('');
    const [status, setStatus] = useState('');
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(false);

    const loadTemplates = async () => {
        if (!window.electronAPI?.getGenerationTemplateSettings) {
            setStatus('Restart Hapa AG once to load the built-in prompt inventory into this screen.');
            return;
        }
        setLoading(true);
        setStatus('');
        try {
            const next = await window.electronAPI.getGenerationTemplateSettings();
            setSettings(next);
            setSelectedId((current) => next.templates.some((item) => item.id === current) ? current : next.templates[0]?.id || '');
            setStatus(`Loaded ${next.templates.length} templates already used by Hapa workflows.`);
        } catch (error: unknown) {
            setSettings(FALLBACK_GENERATION_TEMPLATE_SETTINGS);
            setSelectedId(FALLBACK_GENERATION_TEMPLATE_SETTINGS.templates[0]?.id || '');
            const detail = error instanceof Error ? error.message : 'desktop service unavailable';
            setStatus(`Showing the existing built-in prompts. Fully quit and reopen Hapa AG to enable saving. (${detail})`);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadTemplates();
    }, []);

    const selected = useMemo(
        () => settings.templates.find((item) => item.id === selectedId) || null,
        [settings.templates, selectedId],
    );

    const updateSelected = (patch: Partial<GenerationTemplate>) => {
        setSettings((current) => ({
            ...current,
            templates: current.templates.map((item) => item.id === selectedId ? { ...item, ...patch } : item),
        }));
    };

    const updateDefault = (workflow: GenerationWorkflow, mediaType: GenerationMediaType, templateId: string) => {
        setSettings((current) => ({
            ...current,
            defaults: {
                ...current.defaults,
                [workflow]: { ...current.defaults[workflow], [mediaType]: templateId },
            },
        }));
    };

    const addTemplate = () => {
        const id = `image-custom-${Date.now()}`;
        const next: GenerationTemplate = {
            id,
            name: 'Custom Image Template',
            mediaType: 'image',
            capability: 'image-generation',
            node: 'hapa-media',
            model: 'flux2-klein-9b',
            promptTemplate: 'Create an image prompt for {{cardName}} using this context:\n{{context}}',
            origin: 'custom',
            workflow: 'shared',
            promptStage: 'media-generation',
            source: 'User-created in CMS Generation Templates',
            description: '',
        };
        setSettings((current) => ({ ...current, templates: [...current.templates, next] }));
        setSelectedId(id);
    };

    const save = async () => {
        if (!window.electronAPI?.saveGenerationTemplateSettings) return;
        setSaving(true);
        setStatus('');
        try {
            const next = await window.electronAPI.saveGenerationTemplateSettings(settings);
            setSettings(next);
            setStatus('Templates and workflow defaults saved');
        } catch (error: unknown) {
            setStatus(error instanceof Error ? error.message : 'Could not save generation templates');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-amber-300 font-bold tracking-widest text-xs uppercase">
                    <rux-icon icon="developer-board" size="extra-small"></rux-icon>
                    CMS Generation Templates
                </div>
                <div className="flex gap-2">
                    <button className="btn-primary px-3 py-1.5 rounded text-xs" onClick={() => void loadTemplates()} disabled={loading}>
                        {loading ? 'Loading…' : 'Reload In-use Templates'}
                    </button>
                    <button className="btn-primary px-3 py-1.5 rounded text-xs" onClick={addTemplate}>New Template</button>
                    <button className="btn-primary px-3 py-1.5 rounded text-xs" onClick={save} disabled={saving || !settings.templates.length}>
                        {saving ? 'Saving…' : 'Save Templates'}
                    </button>
                </div>
            </div>

            <div className="glass-panel rounded-xl p-4 space-y-5">
                <div>
                    <div className="flex items-center justify-between gap-3">
                        <div className="text-xs font-bold text-white">EXISTING PROMPTS + DEFAULT GENERATIVE CAPABILITY</div>
                        <div className="text-[10px] text-gray-400 font-mono">{settings.templates.filter((item) => item.origin === 'built-in').length} in-use · {settings.templates.filter((item) => item.origin === 'custom').length} custom</div>
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-1">Built-in entries are populated from the live prompt builders named under Source. Edit one, save, and that saved version overrides the built-in text.</div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
                    {WORKFLOWS.map((workflow) => (
                        <div key={workflow.id} className="rounded-lg border border-white/5 bg-black/20 p-3 space-y-2">
                            <div className="text-[10px] uppercase tracking-wider text-amber-300">{workflow.label}</div>
                            {(['image', 'video'] as GenerationMediaType[]).map((mediaType) => (
                                <label key={mediaType} className="block">
                                    <span className="text-[9px] uppercase text-gray-500">{mediaType}</span>
                                    <select
                                        className="input-base w-full rounded px-2 py-1.5 text-[10px] mt-1"
                                        value={settings.defaults[workflow.id]?.[mediaType] || ''}
                                        onChange={(event) => updateDefault(workflow.id, mediaType, event.target.value)}
                                    >
                                        <option value="">Use first available</option>
                                        {settings.templates.filter((item) => item.mediaType === mediaType).map((item) => (
                                            <option key={item.id} value={item.id}>{item.name}</option>
                                        ))}
                                    </select>
                                </label>
                            ))}
                        </div>
                    ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 border-t border-white/5 pt-4">
                    <div className="space-y-2 max-h-[420px] overflow-y-auto custom-scrollbar pr-1">
                        {settings.templates.map((item) => (
                            <button
                                key={item.id}
                                onClick={() => setSelectedId(item.id)}
                                className={`w-full text-left rounded-lg border p-3 transition-colors ${selectedId === item.id ? 'border-amber-400/50 bg-amber-500/10' : 'border-white/5 bg-black/20 hover:border-white/20'}`}
                            >
                                <div className="text-xs text-white font-bold">{item.name}</div>
                                <div className="text-[10px] text-gray-500 font-mono mt-1">{item.mediaType} · {item.node} · {item.model}</div>
                                <div className="flex flex-wrap gap-1 mt-2">
                                    <span className={`text-[8px] uppercase rounded px-1.5 py-0.5 ${item.origin === 'built-in' ? 'bg-cyan-500/10 text-cyan-300' : 'bg-amber-500/10 text-amber-300'}`}>{item.origin || 'custom'}</span>
                                    <span className="text-[8px] uppercase rounded px-1.5 py-0.5 bg-white/5 text-gray-400">{item.workflow || 'shared'}</span>
                                    {item.promptStage && <span className="text-[8px] uppercase rounded px-1.5 py-0.5 bg-white/5 text-gray-400">{item.promptStage}</span>}
                                </div>
                            </button>
                        ))}
                    </div>

                    {selected ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="md:col-span-2 rounded-lg border border-cyan-400/10 bg-cyan-500/5 p-3">
                                <div className="text-[9px] uppercase tracking-widest text-cyan-300">Source</div>
                                <div className="text-[11px] text-white font-mono mt-1">{selected.source || 'User-created template'}</div>
                                {selected.description && <div className="text-[10px] text-gray-400 mt-2">{selected.description}</div>}
                            </div>
                            <label className="block"><span className="section-label">Template Name</span><input className="input-base w-full rounded px-3 py-2 text-xs" value={selected.name} onChange={(e) => updateSelected({ name: e.target.value })} /></label>
                            <label className="block"><span className="section-label">Media Type</span><select className="input-base w-full rounded px-3 py-2 text-xs" value={selected.mediaType} onChange={(e) => updateSelected({ mediaType: e.target.value as GenerationMediaType })}><option value="image">Image</option><option value="video">Video</option></select></label>
                            <label className="block"><span className="section-label">Capability</span><input className="input-base w-full rounded px-3 py-2 text-xs" value={selected.capability} onChange={(e) => updateSelected({ capability: e.target.value })} /></label>
                            <label className="block"><span className="section-label">Node / Provider</span><input className="input-base w-full rounded px-3 py-2 text-xs" value={selected.node} onChange={(e) => updateSelected({ node: e.target.value })} /></label>
                            <label className="block md:col-span-2"><span className="section-label">Model</span><input className="input-base w-full rounded px-3 py-2 text-xs" value={selected.model} onChange={(e) => updateSelected({ model: e.target.value })} /></label>
                            <label className="block"><span className="section-label">Workflow</span><select className="input-base w-full rounded px-3 py-2 text-xs" value={selected.workflow || 'shared'} onChange={(e) => updateSelected({ workflow: e.target.value as GenerationTemplate['workflow'] })}><option value="shared">Shared</option>{WORKFLOWS.map((workflow) => <option key={workflow.id} value={workflow.id}>{workflow.label}</option>)}</select></label>
                            <label className="block"><span className="section-label">Prompt Stage</span><select className="input-base w-full rounded px-3 py-2 text-xs" value={selected.promptStage || (selected.mediaType === 'video' ? 'motion-generation' : 'media-generation')} onChange={(e) => updateSelected({ promptStage: e.target.value as GenerationTemplate['promptStage'] })}><option value="prompt-authoring">Prompt Authoring (LLM)</option><option value="media-generation">Image Generation</option><option value="motion-generation">Video Generation</option></select></label>
                            <label className="block md:col-span-2"><span className="section-label">Description</span><input className="input-base w-full rounded px-3 py-2 text-xs" value={selected.description || ''} onChange={(e) => updateSelected({ description: e.target.value })} /></label>
                            <label className="block md:col-span-2">
                                <span className="section-label">Prompt Template</span>
                                <textarea className="input-base w-full min-h-[220px] rounded px-3 py-2 text-xs font-mono leading-relaxed" value={selected.promptTemplate} onChange={(e) => updateSelected({ promptTemplate: e.target.value })} />
                                <span className="text-[9px] text-gray-500 font-mono">Variables: {'{{cardName}}'}, {'{{mediaType}}'}, {'{{tags}}'}, {'{{tagsClause}}'}, {'{{context}}'}, {'{{imageNumber}}'}, {'{{previousPrompt}}'}, {'{{seriesNote}}'}; Hell Week also supports chunk/Leo/prior-card variables.</span>
                            </label>
                        </div>
                    ) : <div className="text-xs text-gray-500 font-mono">Select a template to edit.</div>}
                </div>
                {status && <div className="text-xs text-amber-200 font-mono">{status}</div>}
            </div>
        </div>
    );
};

export default GenerationTemplatesPanel;

import type { EntityRendererRegistration } from '@hapa/overcard/react';

export const devProtoOvercardRenderers: EntityRendererRegistration[] = [{
  id: 'hapa-dev-proto-native-card',
  entityTypes: ['avatar', 'card', 'deck', 'set', 'media', 'live-source'],
  render: (entity) => (
    <span className="devproto-overcard-entity" title={entity.label || entity.entityId}>
      {entity.presentation?.thumbnail ? <img src={entity.presentation.thumbnail} alt="" /> : <b>{(entity.label || entity.entityId).slice(0, 2).toUpperCase()}</b>}
      <em>{entity.label || entity.presentation?.title || entity.entityId}</em>
    </span>
  ),
}];

import { OVERCARD_IPC_CHANNELS, assertAllowedOvercardChannel } from '@hapa/overcard/electron';

export function canonicalOvercardIpcChannels() {
  for (const channel of Object.values(OVERCARD_IPC_CHANNELS)) assertAllowedOvercardChannel(channel);
  return OVERCARD_IPC_CHANNELS;
}

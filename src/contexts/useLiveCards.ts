import { useContext } from 'react';
import { LiveCardsContext } from './liveCardsContextValue';

export {
  PHONE_CARD_ID,
  WEBCAM_CARD_ID,
  type PhoneBridgeDebugState,
  type PhoneBridgeInfo,
} from './liveCardsContextValue';

export function useLiveCards() {
  const context = useContext(LiveCardsContext);
  if (!context) {
    throw new Error('useLiveCards must be used within LiveCardsProvider');
  }
  return context;
}

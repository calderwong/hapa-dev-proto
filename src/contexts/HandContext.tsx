/**
 * Hand Context
 * 
 * Global state management for "The Hand" - a persistent collection of cards
 * that follows the user across the UI.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { useOvercardSnapshot, useOvercardStore } from '@hapa/overcard/react';
import type { EntityCollection } from '@hapa/overcard/core';
import type { JSONValue } from '@hapa/overcard/core';

// Card state types for visual indicators
export type CardState = 'idle' | 'thor' | 'leo' | 'conviction' | 'run' | 'processing';

// Simplified card type for the hand (we don't need all CardIndexEntry fields)
export interface HandCard {
  cardId: string;
  name?: string;
  thumbnail?: string;
  mediaKind?: string;
  createdAt?: string;
  tier?: number;
  state?: CardState;  // Visual state indicator
  source?: string;
  kind?: string;
  title?: string;
  subtitle?: string;
  status?: string;
  accent?: string;
  secondary?: string;
  zone?: string;
}

interface HandContextType {
  cards: HandCard[];
  isCollapsed: boolean;
  maxCapacity: number;
  
  // Actions
  addCard: (card: HandCard) => boolean;  // Returns false if at capacity
  removeCard: (cardId: string) => void;
  clearHand: () => void;
  toggleCollapse: () => void;
  hasCard: (cardId: string) => boolean;
  reorderCards: (fromIndex: number, toIndex: number) => void;
  
  // State management (scaffolding for Thor/Leo/Conviction/Run integration)
  setCardState: (cardId: string, state: CardState) => void;
  getCardState: (cardId: string) => CardState;
}

const HAND_STORAGE_KEY = 'hapa-card-hand';
const HAND_COLLAPSED_KEY = 'hapa-card-hand-collapsed';
const DEFAULT_MAX_CAPACITY = 7;

const HandContext = createContext<HandContextType | null>(null);

export const useHand = (): HandContextType => {
  const context = useContext(HandContext);
  if (!context) {
    throw new Error('useHand must be used within a HandProvider');
  }
  return context;
};

interface HandProviderProps {
  children: ReactNode;
  maxCapacity?: number;
}

export const HandProvider: React.FC<HandProviderProps> = ({ 
  children, 
  maxCapacity = DEFAULT_MAX_CAPACITY 
}) => {
  const overcard = useOvercardSnapshot();
  const overcardStore = useOvercardStore();
  const localMutationRef = React.useRef(false);
  const personalCollectionId = 'operator:local-operator:personal-hand';
  // Initialize from localStorage
  const [cards, setCards] = useState<HandCard[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem(HAND_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(HAND_COLLAPSED_KEY) === 'true';
  });

  // Persist cards to localStorage
  useEffect(() => {
    localStorage.setItem(HAND_STORAGE_KEY, JSON.stringify(cards));
  }, [cards]);

  // Canonical state wins on load/import. The legacy key remains a rollback mirror for one release.
  useEffect(() => {
    const canonical = overcard.collections.collections[personalCollectionId];
    if (!canonical || localMutationRef.current) return;
    const next: HandCard[] = canonical.members.map((entity) => ({
      cardId: entity.entityId,
      name: entity.label ?? entity.presentation?.title,
      thumbnail: entity.presentation?.thumbnail,
      source: entity.sourceSystem,
      kind: entity.entityType,
      title: entity.presentation?.title,
      subtitle: entity.presentation?.subtitle,
      accent: entity.presentation?.accent,
    }));
    if (JSON.stringify(next) !== JSON.stringify(cards)) setCards(next);
  }, [cards, overcard.collections.collections]);

  // User changes flow back to the shared personal Hand; imported canonical state never enters this path.
  useEffect(() => {
    if (!localMutationRef.current || overcard.status !== 'ready') return;
    const current = overcard.collections.collections[personalCollectionId];
    if (!current) return;
    localMutationRef.current = false;
    const now = new Date().toISOString();
    const collection: EntityCollection = {
      ...current,
      members: cards.map((card) => ({
        schema: 'hapa.entity-ref.v2', sourceSystem: card.source ?? 'hapa-dev-proto',
        entityType: card.kind === 'avatar' ? 'avatar' : card.kind === 'live-source' ? 'live-source' : 'card',
        entityId: card.cardId, availability: 'available', label: card.name ?? card.title,
        presentation: { title: card.title ?? card.name, subtitle: card.subtitle, thumbnail: card.thumbnail, accent: card.accent },
      })),
      revision: current.revision + 1,
      updatedAt: now,
    };
    const ledger = structuredClone(overcard.collections);
    ledger.collections[personalCollectionId] = collection;
    void overcardStore.dispatch('state.upsert', { record: { kind: 'collection-ledger', id: 'canonical', value: ledger as unknown as JSONValue, summary: 'Dev Proto personal Hand bridge' } }).catch(() => { localMutationRef.current = true; });
  }, [cards, overcard.collections, overcard.status, overcardStore]);

  // Persist collapse state
  useEffect(() => {
    localStorage.setItem(HAND_COLLAPSED_KEY, String(isCollapsed));
  }, [isCollapsed]);

  const addCard = useCallback((card: HandCard): boolean => {
    // Check if already in hand
    if (cards.some(c => c.cardId === card.cardId)) {
      return true; // Already there, consider it a success
    }
    
    // Check capacity
    if (cards.length >= maxCapacity) {
      return false;
    }

    localMutationRef.current = true;
    setCards(prev => [...prev, card]);
    return true;
  }, [cards, maxCapacity]);

  const removeCard = useCallback((cardId: string) => {
    localMutationRef.current = true;
    setCards(prev => prev.filter(c => c.cardId !== cardId));
  }, []);

  const clearHand = useCallback(() => {
    localMutationRef.current = true;
    setCards([]);
  }, []);

  const toggleCollapse = useCallback(() => {
    setIsCollapsed(prev => !prev);
  }, []);

  const hasCard = useCallback((cardId: string): boolean => {
    return cards.some(c => c.cardId === cardId);
  }, [cards]);

  const reorderCards = useCallback((fromIndex: number, toIndex: number) => {
    localMutationRef.current = true;
    setCards(prev => {
      const newCards = [...prev];
      const [removed] = newCards.splice(fromIndex, 1);
      newCards.splice(toIndex, 0, removed);
      return newCards;
    });
  }, []);

  // Set a card's state (for Thor/Leo/Conviction/Run visual indicators)
  const setCardState = useCallback((cardId: string, state: CardState) => {
    localMutationRef.current = true;
    setCards(prev => prev.map(c => 
      c.cardId === cardId ? { ...c, state } : c
    ));
  }, []);

  // Get a card's current state
  const getCardState = useCallback((cardId: string): CardState => {
    const card = cards.find(c => c.cardId === cardId);
    return card?.state || 'idle';
  }, [cards]);

  const value: HandContextType = {
    cards,
    isCollapsed,
    maxCapacity,
    addCard,
    removeCard,
    clearHand,
    toggleCollapse,
    hasCard,
    reorderCards,
    setCardState,
    getCardState,
  };

  return (
    <HandContext.Provider value={value}>
      {children}
    </HandContext.Provider>
  );
};

export default HandContext;

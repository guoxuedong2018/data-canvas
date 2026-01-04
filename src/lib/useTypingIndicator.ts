import { useEffect, useState, useCallback, useRef } from 'react';
import { collaborationManager } from './collaborationManager';

interface TypingState {
  userId: string;
  userName: string;
}

interface UseTypingIndicatorOptions {
  /** Debounce delay in ms before sending typing stop signal */
  stopDelay?: number;
}

/**
 * Hook to manage typing indicator for a specific cell
 * 
 * @example
 * const { isOtherTyping, typingUserName, startTyping, stopTyping } = useTypingIndicator(rowId, fieldId);
 * 
 * // In your input onChange:
 * const handleChange = (value: string) => {
 *   startTyping();
 *   setValue(value);
 * };
 * 
 * // In your input onBlur:
 * const handleBlur = () => {
 *   stopTyping();
 * };
 */
export function useTypingIndicator(
  rowId: string | null,
  fieldId: string | null,
  options: UseTypingIndicatorOptions = {}
) {
  const { stopDelay = 2000 } = options;
  
  const [typingState, setTypingState] = useState<TypingState | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const stopTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Subscribe to typing state changes for this cell
  useEffect(() => {
    if (!rowId || !fieldId) return;

    const unsubscribe = collaborationManager.onTypingChange((states) => {
      const key = `${rowId}:${fieldId}`;
      const state = states.get(key);
      if (state && state.userId !== collaborationManager.getCurrentUserId()) {
        setTypingState({ userId: state.userId, userName: state.userName });
      } else {
        setTypingState(null);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [rowId, fieldId]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (stopTimerRef.current) {
        clearTimeout(stopTimerRef.current);
      }
    };
  }, []);

  /**
   * Call this when user starts typing (e.g., in onChange)
   */
  const startTyping = useCallback(() => {
    if (!rowId || !fieldId) return;

    // Clear any pending stop signal
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }

    // Only send if not already marked as typing
    if (!isTyping) {
      setIsTyping(true);
      collaborationManager.broadcastTyping(rowId, fieldId, true);
    }

    // Schedule automatic stop after delay
    stopTimerRef.current = setTimeout(() => {
      setIsTyping(false);
      collaborationManager.broadcastTyping(rowId, fieldId, false);
    }, stopDelay);
  }, [rowId, fieldId, isTyping, stopDelay]);

  /**
   * Call this when user stops typing (e.g., in onBlur or after save)
   */
  const stopTyping = useCallback(() => {
    if (!rowId || !fieldId) return;

    // Clear pending stop timer
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }

    // Send stop signal if currently typing
    if (isTyping) {
      setIsTyping(false);
      collaborationManager.broadcastTyping(rowId, fieldId, false);
    }
  }, [rowId, fieldId, isTyping]);

  return {
    /** Whether another user is currently typing in this cell */
    isOtherTyping: !!typingState,
    /** Name of the user who is typing (if any) */
    typingUserName: typingState?.userName || null,
    /** Typing user's ID (if any) */
    typingUserId: typingState?.userId || null,
    /** Call this when user starts typing */
    startTyping,
    /** Call this when user stops typing */
    stopTyping,
    /** Current typing indicator state */
    typingState,
  };
}

/**
 * Hook to get all typing states for a project
 * Useful for showing typing indicators in table header or cell overlays
 */
export function useAllTypingStates() {
  const [states, setStates] = useState<Map<string, TypingState>>(new Map());

  useEffect(() => {
    const unsubscribe = collaborationManager.onTypingChange((typingStates) => {
      const currentUserId = collaborationManager.getCurrentUserId();
      const filteredStates = new Map<string, TypingState>();
      
      for (const [key, state] of typingStates.entries()) {
        // Only include typing states from other users
        if (state.userId !== currentUserId) {
          filteredStates.set(key, { userId: state.userId, userName: state.userName });
        }
      }
      
      setStates(filteredStates);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  return {
    /** Map of cellKey (rowId:fieldId) to typing user info */
    typingStates: states,
    /** Check if a specific cell has someone typing */
    isTyping: (rowId: string, fieldId: string) => states.has(`${rowId}:${fieldId}`),
    /** Get typing user for a specific cell */
    getTypingUser: (rowId: string, fieldId: string) => states.get(`${rowId}:${fieldId}`) || null,
  };
}

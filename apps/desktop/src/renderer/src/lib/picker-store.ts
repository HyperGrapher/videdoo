import { create } from 'zustand';

/**
 * The screen picker is a dialog the studio asks for before it shares: `pick()` opens it and
 * resolves true once the teacher has chosen a source (the main process remembers the choice for
 * the next getDisplayMedia call), or false when they cancel.
 */
interface PickerState {
  resolver: ((chosen: boolean) => void) | null;
  pick(): Promise<boolean>;
  finish(chosen: boolean): void;
}

export const usePicker = create<PickerState>((set, get) => ({
  resolver: null,
  pick: () =>
    new Promise<boolean>((resolve) => {
      // A second request while one is open cancels the first.
      get().resolver?.(false);
      set({ resolver: resolve });
    }),
  finish: (chosen) => {
    get().resolver?.(chosen);
    set({ resolver: null });
  },
}));

/** Stable function for the call host. */
export const pickScreen = (): Promise<boolean> => usePicker.getState().pick();

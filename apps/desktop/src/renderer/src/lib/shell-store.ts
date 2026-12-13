import { create } from 'zustand';

/** Which screen of the signed-in app is showing. Client-only state: the lessons come from Convex. */
interface ShellState {
  /** The lesson whose studio is open, or null for the home screen. */
  lessonId: string | null;
  openStudio(lessonId: string): void;
  closeStudio(): void;
}

export const useShell = create<ShellState>((set) => ({
  lessonId: null,
  openStudio: (lessonId) => set({ lessonId }),
  closeStudio: () => set({ lessonId: null }),
}));

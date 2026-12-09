import { createSlice, nanoid, type PayloadAction } from '@reduxjs/toolkit';

export interface Toast {
  id: string;
  message: string;
  severity: 'success' | 'error' | 'info' | 'warning';
}

interface UiState {
  sidebarCollapsed: boolean;
  toasts: Toast[];
}

const read = () => {
  try {
    return localStorage.getItem('rf.sidebarCollapsed') === '1';
  } catch {
    return false;
  }
};

const uiSlice = createSlice({
  name: 'ui',
  initialState: { sidebarCollapsed: read(), toasts: [] } as UiState,
  reducers: {
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      try {
        localStorage.setItem('rf.sidebarCollapsed', state.sidebarCollapsed ? '1' : '0');
      } catch {
        /* storage unavailable */
      }
    },
    toast: {
      reducer(state, action: PayloadAction<Toast>) {
        state.toasts.push(action.payload);
      },
      prepare(message: string, severity: Toast['severity'] = 'success') {
        return { payload: { id: nanoid(), message, severity } };
      },
    },
    dismissToast(state, action: PayloadAction<string>) {
      state.toasts = state.toasts.filter((t) => t.id !== action.payload);
    },
  },
});

export const { toggleSidebar, toast, dismissToast } = uiSlice.actions;
export default uiSlice.reducer;

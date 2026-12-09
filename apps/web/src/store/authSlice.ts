import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/**
 * The access token lives only in memory. The refresh token is an httpOnly cookie the
 * browser sends to /api/auth/refresh; JavaScript can never read it.
 */
interface AuthState {
  accessToken: string | null;
  status: 'booting' | 'authenticated' | 'anonymous';
}

const initialState: AuthState = { accessToken: null, status: 'booting' };

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    tokenReceived(state, action: PayloadAction<string>) {
      state.accessToken = action.payload;
      state.status = 'authenticated';
    },
    loggedOut(state) {
      state.accessToken = null;
      state.status = 'anonymous';
    },
  },
});

export const { tokenReceived, loggedOut } = authSlice.actions;
export default authSlice.reducer;

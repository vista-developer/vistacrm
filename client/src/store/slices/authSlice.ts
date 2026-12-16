import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export type AuthState = {
  accessToken: string | null;
  accessTokenExpiresAt: string | null;
  /** True while a user-initiated sign-out is in progress; AuthGate skips its next= redirect. */
  userSignedOut: boolean;
};

const initialState: AuthState = {
  accessToken: null,
  accessTokenExpiresAt: null,
  userSignedOut: false,
};

/** Memory only. Never persisted; the httpOnly cookies restore the session. */
const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    tokenReceived(
      state,
      action: PayloadAction<{
        accessToken: string;
        accessTokenExpiresAt: string;
      }>,
    ) {
      state.accessToken = action.payload.accessToken;
      state.accessTokenExpiresAt = action.payload.accessTokenExpiresAt;
      state.userSignedOut = false;
    },
    signOutRequested(state) {
      state.userSignedOut = true;
    },
    signedOut(state) {
      state.accessToken = null;
      state.accessTokenExpiresAt = null;
    },
  },
});

export const { tokenReceived, signedOut, signOutRequested } = authSlice.actions;
export const authReducer = authSlice.reducer;

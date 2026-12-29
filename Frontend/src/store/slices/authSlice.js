import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      const { user, accessToken, refreshToken } = action.payload;
      state.user = user;
      state.accessToken = accessToken;
      state.refreshToken = refreshToken || state.refreshToken;
      state.isAuthenticated = Boolean(user && accessToken);
    },
    updateTokens: (state, action) => {
      const { accessToken, refreshToken } = action.payload;
      state.accessToken = accessToken;
      if (refreshToken) {
        state.refreshToken = refreshToken;
      }
      state.isAuthenticated = Boolean(state.user && accessToken);
    },
    updateUserProfile: (state, action) => {
      state.user = action.payload;
    },
    clearMustChangePassword: (state) => {
      if (state.user) {
        state.user.mustChangePassword = false;
      }
    },
    logoutState: () => initialState,
  },
});

export const {
  setCredentials,
  updateTokens,
  updateUserProfile,
  clearMustChangePassword,
  logoutState,
} = authSlice.actions;

export default authSlice.reducer;

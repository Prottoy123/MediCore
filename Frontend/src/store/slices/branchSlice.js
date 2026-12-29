import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import api from "../../services/api.js";

export const fetchPublicBranches = createAsyncThunk(
  "branch/fetchPublicBranches",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/appointments/branches");
      return response.data.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to load branches"
      );
    }
  }
);

const initialState = {
  branches: [],
  loading: false,
  error: null,
};

const branchSlice = createSlice({
  name: "branch",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPublicBranches.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchPublicBranches.fulfilled, (state, action) => {
        state.loading = false;
        state.branches = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchPublicBranches.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      });
  },
});

export default branchSlice.reducer;

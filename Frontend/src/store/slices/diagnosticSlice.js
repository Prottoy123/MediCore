import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import api from "../../services/api.js";

export const fetchDiagnosticTests = createAsyncThunk(
  "diagnostic/fetchDiagnosticTests",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/diagnostics/tests", { params });
      return response.data.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch diagnostic catalog"
      );
    }
  }
);

export const fetchDiagnosticOrders = createAsyncThunk(
  "diagnostic/fetchDiagnosticOrders",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/diagnostics/orders", { params });
      return response.data.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch diagnostic orders"
      );
    }
  }
);

const initialState = {
  tests: [],
  orders: [],
  pagination: null,
  loading: false,
  error: null,
};

const diagnosticSlice = createSlice({
  name: "diagnostic",
  initialState,
  reducers: {
    clearDiagnosticState: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDiagnosticTests.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchDiagnosticTests.fulfilled, (state, action) => {
        state.loading = false;
        state.tests = Array.isArray(action.payload) ? action.payload : [];
      })
      .addCase(fetchDiagnosticTests.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchDiagnosticOrders.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchDiagnosticOrders.fulfilled, (state, action) => {
        state.loading = false;
        state.orders = action.payload?.records || [];
        state.pagination = action.payload?.pagination || null;
      })
      .addCase(fetchDiagnosticOrders.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      });
  },
});

export const { clearDiagnosticState } = diagnosticSlice.actions;
export default diagnosticSlice.reducer;

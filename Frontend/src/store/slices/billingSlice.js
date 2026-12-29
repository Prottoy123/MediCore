import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import api from "../../services/api.js";

export const fetchInvoices = createAsyncThunk(
  "billing/fetchInvoices",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/billing/invoices", { params });
      return response.data.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch invoices"
      );
    }
  }
);

export const fetchBillingSummary = createAsyncThunk(
  "billing/fetchBillingSummary",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/billing/summary", { params });
      return response.data.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch billing summary"
      );
    }
  }
);

const initialState = {
  invoices: [],
  summary: null,
  pagination: null,
  loading: false,
  summaryLoading: false,
  error: null,
};

const billingSlice = createSlice({
  name: "billing",
  initialState,
  reducers: {
    clearBillingState: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInvoices.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchInvoices.fulfilled, (state, action) => {
        state.loading = false;
        const payload = action.payload;
        state.invoices = Array.isArray(payload)
          ? payload
          : payload?.records || [];
        state.pagination = Array.isArray(payload)
          ? null
          : payload?.pagination || null;
      })
      .addCase(fetchInvoices.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchBillingSummary.pending, (state) => {
        state.summaryLoading = true;
      })
      .addCase(fetchBillingSummary.fulfilled, (state, action) => {
        state.summaryLoading = false;
        state.summary = action.payload || null;
      })
      .addCase(fetchBillingSummary.rejected, (state) => {
        state.summaryLoading = false;
      });
  },
});

export const { clearBillingState } = billingSlice.actions;
export default billingSlice.reducer;

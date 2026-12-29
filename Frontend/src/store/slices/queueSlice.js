import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import api from "../../services/api.js";

export const fetchAvailableSlots = createAsyncThunk(
  "queue/fetchAvailableSlots",
  async ({ doctorId, branchId, date, onlyAvailable }, { rejectWithValue }) => {
    try {
      const response = await api.get("/appointments/slots", {
        params: { doctorId, branchId, date, onlyAvailable },
      });
      return response.data.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch appointment slots"
      );
    }
  }
);

export const fetchLiveQueue = createAsyncThunk(
  "queue/fetchLiveQueue",
  async ({ branchId, doctorId, date }, { rejectWithValue }) => {
    try {
      const response = await api.get("/appointments/queue", {
        params: { branchId, doctorId, date },
      });
      return response.data.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch live queue"
      );
    }
  }
);

const initialState = {
  activeQueue: null,
  availableSlots: [],
  needsOperationalRefresh: false,
  loading: false,
  error: null,
};

const queueSlice = createSlice({
  name: "queue",
  initialState,
  reducers: {
    applyLiveQueueUpdate: (state, action) => {
      const incoming = action.payload;
      if (!incoming) return;

      const current = state.activeQueue;

      // Preserve operational fields (patient PII, appointmentId, version) for Doctor/Staff views
      const isCurrentOperational = Boolean(
        current &&
          !current.myQueueStatus &&
          current.queue?.some((item) => Boolean(item.appointmentId))
      );
      const isIncomingAnonymized = Boolean(
        incoming.queue &&
          !incoming.queue.some((item) => Boolean(item.appointmentId))
      );

      if (isCurrentOperational && isIncomingAnonymized) {
        const currentBySerial = new Map(
          (current.queue || []).map((item) => [item.serialNumber, item])
        );
        let missingOperationalRow = false;

        const mergedQueue = (incoming.queue || []).map((row) => {
          const existing = currentBySerial.get(row.serialNumber);
          if (!existing) {
            missingOperationalRow = true;
            return row;
          }
          return {
            ...existing,
            status: row.status,
            delayMinutes: row.delayMinutes,
          };
        });

        state.activeQueue = {
          ...current,
          currentServingSerial: incoming.currentServingSerial,
          delayMinutes: incoming.delayMinutes,
          counts: incoming.counts,
          queue: mergedQueue,
        };
        state.needsOperationalRefresh =
          missingOperationalRow ||
          (incoming.queue || []).length !== (current.queue || []).length;
        return;
      }

      // Preserve patient-specific status if broadcast payload is anonymized
      if (current?.myQueueStatus && !incoming.myQueueStatus) {
        const myApt = current.myQueueStatus;
        const matched = incoming.queue?.find(
          (item) => item.serialNumber === myApt.serialNumber
        );
        const patientsAhead = incoming.queue
          ? incoming.queue.filter(
              (item) =>
                item.serialNumber < myApt.serialNumber &&
                ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"].includes(
                  item.status
                )
            ).length
          : myApt.patientsAhead;

        const nextStatus = matched ? matched.status : myApt.status;
        const slotDuration = incoming.slotDurationMin || 15;
        const delay = matched?.delayMinutes ?? incoming.delayMinutes ?? 0;

        state.activeQueue = {
          ...incoming,
          myQueueStatus: {
            ...myApt,
            status: nextStatus,
            delayMinutes: delay,
            patientsAhead,
            estimatedWaitMinutes: ["BOOKED", "CHECKED_IN"].includes(nextStatus)
              ? patientsAhead * slotDuration + delay
              : 0,
          },
        };
        return;
      }

      state.activeQueue = incoming;
      state.needsOperationalRefresh = false;
    },
    removeBookedSlotOptimistically: (state, action) => {
      const slotId = action.payload;
      state.availableSlots = state.availableSlots.map((slot) =>
        slot.id === slotId ? { ...slot, status: "BOOKED" } : slot
      );
    },
    clearQueueState: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAvailableSlots.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchAvailableSlots.fulfilled, (state, action) => {
        state.loading = false;
        state.availableSlots = Array.isArray(action.payload)
          ? action.payload
          : [];
      })
      .addCase(fetchAvailableSlots.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchLiveQueue.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchLiveQueue.fulfilled, (state, action) => {
        state.loading = false;
        state.activeQueue = action.payload;
        state.needsOperationalRefresh = false;
      })
      .addCase(fetchLiveQueue.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      });
  },
});

export const {
  applyLiveQueueUpdate,
  removeBookedSlotOptimistically,
  clearQueueState,
} = queueSlice.actions;

export default queueSlice.reducer;

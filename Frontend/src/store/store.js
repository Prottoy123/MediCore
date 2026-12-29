import { combineReducers, configureStore } from "@reduxjs/toolkit";
import {
  FLUSH,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
  REHYDRATE,
  persistReducer,
  persistStore,
} from "redux-persist";
import storage from "redux-persist/lib/storage";
import authReducer from "./slices/authSlice.js";
import billingReducer from "./slices/billingSlice.js";
import branchReducer from "./slices/branchSlice.js";
import diagnosticReducer from "./slices/diagnosticSlice.js";
import notificationReducer from "./slices/notificationSlice.js";
import queueReducer from "./slices/queueSlice.js";

const rootReducer = combineReducers({
  auth: authReducer,
  branch: branchReducer,
  queue: queueReducer,
  diagnostic: diagnosticReducer,
  billing: billingReducer,
  notification: notificationReducer,
});

// Only persist auth state so live queues, lab orders, and invoices are never stale
const persistConfig = {
  key: "medicore-auth",
  storage,
  whitelist: ["auth"],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }),
});

export const persistor = persistStore(store);

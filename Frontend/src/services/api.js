import axios from "axios";
import toast from "react-hot-toast";
import { logoutState, updateTokens } from "../store/slices/authSlice.js";
import { clearBillingState } from "../store/slices/billingSlice.js";
import { clearDiagnosticState } from "../store/slices/diagnosticSlice.js";
import { clearNotificationsState } from "../store/slices/notificationSlice.js";
import { clearQueueState } from "../store/slices/queueSlice.js";

const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL ||
  (import.meta.env?.PROD ? "/api/v1" : "http://localhost:5000/api/v1");

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

// Track intentional logout so expired tokens during sign-out never redirect to /login
let isLoggingOut = false;
api.setLoggingOut = (value) => {
  isLoggingOut = Boolean(value);
};

// Store injection prevents circular ES module imports between api.js and store.js
let storeRef = null;
export const injectStore = (store) => {
  storeRef = store;
};

const clearAllSessionState = () => {
  if (!storeRef) return;
  storeRef.dispatch(logoutState());
  storeRef.dispatch(clearQueueState());
  storeRef.dispatch(clearDiagnosticState());
  storeRef.dispatch(clearBillingState());
  storeRef.dispatch(clearNotificationsState());
};

// Request interceptor attaches current JWT access token
api.interceptors.request.use(
  (config) => {
    const token = storeRef?.getState()?.auth?.accessToken;
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Single-flight refresh queue prevents concurrent 401s from triggering backend token reuse detection
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((promise) => {
    if (error) {
      promise.reject(error);
    } else {
      promise.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const serverMessage = error.response?.data?.message;

    // Handle 401 Unauthorized with silent refresh rotation
    if (
      status === 401 &&
      !isLoggingOut &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes("/auth/login") &&
      !originalRequest.url?.includes("/auth/register") &&
      !originalRequest.url?.includes("/auth/refresh-token") &&
      !originalRequest.url?.includes("/auth/logout")
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = storeRef?.getState()?.auth?.refreshToken;
        const refreshRes = await axios.post(
          `${API_BASE_URL}/auth/refresh-token`,
          refreshToken ? { refreshToken } : {},
          { withCredentials: true }
        );

        const newAccessToken = refreshRes.data?.data?.accessToken;
        const newRefreshToken = refreshRes.data?.data?.refreshToken;

        if (!newAccessToken) {
          throw new Error("Missing accessToken in refresh response");
        }

        storeRef?.dispatch(
          updateTokens({
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
          })
        );

        processQueue(null, newAccessToken);
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearAllSessionState();
        if (!isLoggingOut) {
          toast.error("Session expired. Please sign in again.");
          if (window.location.pathname !== "/login") {
            window.location.replace("/login");
          }
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    // Standard production error notifications for guarded operational states
    if (status === 403) {
      toast.error(serverMessage || "Access denied.");
    } else if (status === 409) {
      toast.error(
        serverMessage || "Record was modified by another user. Refreshing..."
      );
    } else if (status === 429) {
      toast.error(
        serverMessage || "Too many requests. Please wait a moment and retry."
      );
    } else if (status === 503) {
      toast.error(
        serverMessage || "Server is temporarily busy. Please try again."
      );
    }

    return Promise.reject(error);
  }
);

export default api;

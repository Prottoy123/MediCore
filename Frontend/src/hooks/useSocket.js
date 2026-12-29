import { useEffect } from "react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { io } from "socket.io-client";
import { pushLiveNotification } from "../store/slices/notificationSlice.js";
import { applyLiveQueueUpdate } from "../store/slices/queueSlice.js";

const rawSocketUrl = import.meta.env?.VITE_SOCKET_URL;
const SOCKET_URL =
  rawSocketUrl !== undefined
    ? rawSocketUrl.trim()
    : import.meta.env?.PROD
      ? ""
      : "http://localhost:5000";

let socketInstance = null;
let desiredQueueRoom = null;

export const getSocketClient = () => socketInstance;

export const joinQueueRoom = (branchId, doctorId, date) => {
  if (!branchId || !doctorId || !date) return;
  desiredQueueRoom = { branchId, doctorId, date };
  if (socketInstance?.connected) {
    socketInstance.emit("join_queue_room", desiredQueueRoom);
  }
};

export const leaveQueueRoom = (branchId, doctorId, date) => {
  if (
    desiredQueueRoom &&
    desiredQueueRoom.branchId === branchId &&
    desiredQueueRoom.doctorId === doctorId &&
    desiredQueueRoom.date === date
  ) {
    desiredQueueRoom = null;
  }
  if (socketInstance?.connected && branchId && doctorId && date) {
    socketInstance.emit("leave_queue_room", { branchId, doctorId, date });
  }
};

/**
 * Maintains a single authenticated Socket.io connection across the app lifecycle.
 */
export const useSocket = () => {
  const dispatch = useDispatch();
  const { isAuthenticated, accessToken } = useSelector((state) => state.auth);

  useEffect(() => {
    const socketsDisabled =
      !SOCKET_URL || ["none", "false", "off"].includes(SOCKET_URL.toLowerCase());

    if (socketsDisabled || !isAuthenticated || !accessToken) {
      desiredQueueRoom = null;
      if (socketInstance) {
        socketInstance.disconnect();
        socketInstance = null;
      }
      return undefined;
    }

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      withCredentials: true,
      transports: ["websocket", "polling"],
    });

    socketInstance = socket;

    // Re-join active queue room on initial connect or automatic reconnect
    socket.on("connect", () => {
      if (desiredQueueRoom) {
        socket.emit("join_queue_room", desiredQueueRoom);
      }
    });

    socket.on("notification", (payload) => {
      dispatch(pushLiveNotification(payload));
      if (payload?.title) {
        toast(payload.title, { icon: "🔔" });
      }
    });

    socket.on("report_published", (payload) => {
      toast.success(
        payload?.testName
          ? `Lab report ready: ${payload.testName}`
          : "Your lab report is ready!"
      );
    });

    socket.on("schedule_alert", (payload) => {
      const msg =
        payload?.action === "DELAY"
          ? `${payload.doctorName} delayed by ${payload.delayMinutes} min`
          : `${payload?.doctorName || "Doctor"} shift cancelled: ${payload?.reason || ""}`;
      toast.error(msg, { duration: 6000 });
    });

    socket.on("queue_updated", (snapshot) => {
      dispatch(applyLiveQueueUpdate(snapshot));
    });

    return () => {
      socket.disconnect();
      if (socketInstance === socket) {
        socketInstance = null;
      }
    };
  }, [isAuthenticated, accessToken, dispatch]);
};

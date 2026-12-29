import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSocket } from "./hooks/useSocket.js";
import AppRoutes from "./routes/AppRoutes.jsx";
import { fetchPublicBranches } from "./store/slices/branchSlice.js";
import { fetchNotifications } from "./store/slices/notificationSlice.js";

const App = () => {
  const dispatch = useDispatch();
  const { isAuthenticated, accessToken } = useSelector((state) => state.auth);

  // Manage authenticated Socket.io connection & global listeners
  useSocket();

  // Preload active branches for public discovery & booking dropdowns
  useEffect(() => {
    dispatch(fetchPublicBranches());
  }, [dispatch]);

  // Hydrate unread notifications when a user session is active
  useEffect(() => {
    if (isAuthenticated && accessToken) {
      dispatch(fetchNotifications());
    }
  }, [isAuthenticated, accessToken, dispatch]);

  return <AppRoutes />;
};

export default App;

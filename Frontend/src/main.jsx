import React from "react";
import ReactDOM from "react-dom/client";
import { Toaster } from "react-hot-toast";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import { PersistGate } from "redux-persist/integration/react";
import App from "./App.jsx";
import GlobalErrorBoundary from "./components/guards/GlobalErrorBoundary.jsx";
import Loader from "./components/ui/Loader.jsx";
import "./index.css";
import { injectStore } from "./services/api.js";
import { persistor, store } from "./store/store.js";

injectStore(store);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <GlobalErrorBoundary>
      <Provider store={store}>
        <PersistGate
          loading={<Loader fullScreen label="Restoring session..." />}
          persistor={persistor}
        >
          <BrowserRouter>
            <App />
            <Toaster position="bottom-right" />
          </BrowserRouter>
        </PersistGate>
      </Provider>
    </GlobalErrorBoundary>
  </React.StrictMode>
);

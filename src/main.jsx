import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import DatabaseSwitch from "./components/common/DatabaseSwitch";
import "./index.css";

import { BrowserRouter } from "react-router-dom";
import { ApiLoaderProvider } from "./contexts/ApiLoaderContext";

ReactDOM.createRoot(document.getElementById("root")).render(
	<React.StrictMode>
		<BrowserRouter>
			<ApiLoaderProvider>
				<App />
				<DatabaseSwitch />
			</ApiLoaderProvider>
		</BrowserRouter>
	</React.StrictMode>
);

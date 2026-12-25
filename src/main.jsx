import { createRoot } from "react-dom/client";
import { initLogger } from "./utils/logger.js";
import App from "./App.jsx";
import "./index.css";
import "./styles/shell.css";
import "./styles/dashboard.css";
import "./styles/invoice.css";
import "./styles/bills.css";
import "./styles/records.css";
import "./styles/stock.css";
import "./styles/customers.css";
import "./styles/sales.css";
import "./styles/buyers.css";
import "./styles/gst.css";
import "./styles/given.css";
import "./styles/settings.css";

// M-4 FIX: Explicit init call rather than side-effect import
initLogger();

createRoot(document.getElementById("root")).render(<App />);

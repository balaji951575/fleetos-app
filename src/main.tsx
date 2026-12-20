import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import DriverApp from "./DriverApp";
import AdminApp from "./AdminApp";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{(window.location.hostname === "admin.balusolutions.in" || window.location.pathname.startsWith("/admin")) ? <AdminApp /> : (window.location.hostname === "driver.balusolutions.in" || window.location.pathname.startsWith("/driver")) ? <DriverApp /> : <App />}</React.StrictMode>
);
import React from "react";
import { createRoot } from "react-dom/client";
import OperationsApp from "./Operations.jsx";
import "@fontsource/noto-sans-arabic/arabic-400.css";
import "@fontsource/noto-sans-arabic/latin-400.css";
import "@fontsource/noto-sans-arabic/arabic-500.css";
import "@fontsource/noto-sans-arabic/latin-500.css";
import "@fontsource/noto-sans-arabic/arabic-600.css";
import "@fontsource/noto-sans-arabic/latin-600.css";
import "@fontsource/noto-sans-arabic/arabic-700.css";
import "@fontsource/noto-sans-arabic/latin-700.css";
import "./styles.css";
import "./commerce.css";
import "./typography.css";
import "./operations.css";

createRoot(document.getElementById("root")).render(<OperationsApp />);

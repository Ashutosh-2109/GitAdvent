import type { GlobalProvider } from "@ladle/react";
import "../src/styles.css";

/** Wraps every story in an extension-sized frame so designs match reality. */
export const Provider: GlobalProvider = ({ children }) => (
  <div className="ga-root min-h-screen bg-canvas p-4 text-fg">{children}</div>
);

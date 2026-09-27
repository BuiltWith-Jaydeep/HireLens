import { createContext, useContext } from "react";

// Backwards-compatible context to prevent other forms (like Signup) from breaking
export const AuthThemeContext = createContext<{
  theme: "dark" | "light";
  toggleTheme: () => void;
}>({
  theme: "dark",
  toggleTheme: () => {},
});

export const useAuthTheme = () => useContext(AuthThemeContext);

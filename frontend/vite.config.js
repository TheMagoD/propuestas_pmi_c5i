import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
    plugins: [react(), tailwindcss()],
    server: {
        // 5174 para no chocar con monitoreoc5 (5173) si corren a la vez.
        port: 5174,
    },
});

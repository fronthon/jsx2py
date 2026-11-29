import { defineConfig } from 'vitest/config';
import reacthon from 'reacthon';

// The helpers found as the translation imports them, `from utils import cva`.
export default defineConfig({
    plugins: [reacthon({ path: ['src'] })],
    resolve: { dedupe: ['react', 'react-dom'] },
    test: { include: ['tests/*.test.{ts,tsx}'] }
});

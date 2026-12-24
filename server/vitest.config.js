import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['app.js', 'middleware/**/*.js', 'lib/**/*.js', 'controllers/**/*.js', 'routes/**/*.js'],
      thresholds: {
        lines: 68,
        functions: 78,
        'middleware/**/*.js': {
          lines: 75,
          functions: 75,
        },
        'lib/**/*.js': {
          lines: 65,
          functions: 75,
        },
        'controllers/analyzeController.js': {
          lines: 75,
        },
        'controllers/authController.js': {
          lines: 60,
        },
        'controllers/historyController.js': {
          lines: 70,
        },
      },
    },
  },
});

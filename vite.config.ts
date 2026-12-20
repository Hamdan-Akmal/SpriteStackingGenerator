import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const repositoryName = process.env.GITHUB_REPOSITORY?.split('/')[1] || 'SpriteaStackingGenerator'

export default defineConfig({
  base: `/${repositoryName}/`,
  plugins: [react()],
  build: {
    outDir: 'dist',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three',
              test: /node_modules[\\/]three[\\/]/,
              minSize: 0,
            },
          ],
        },
      },
    },
  },
})

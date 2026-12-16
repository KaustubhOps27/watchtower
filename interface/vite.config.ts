import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const webhookUrl =
    process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL ??
    env.NEXT_PUBLIC_N8N_WEBHOOK_URL ??
    '';

  return {
    define: {
      'process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL': JSON.stringify(webhookUrl),
    },
  };
});
import { LandingSurface } from '@/components/landing/LandingSurface';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

interface ViteImportMetaEnv {
  VITE_APP_URL?: string;
}

const metaEnv = (import.meta as unknown as { env?: ViteImportMetaEnv }).env;
const rootElement = document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <LandingSurface mode="static" appUrl={metaEnv?.VITE_APP_URL} />
    </StrictMode>,
  );
}
